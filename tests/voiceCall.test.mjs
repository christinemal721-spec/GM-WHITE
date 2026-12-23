import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import { createEndpoint } from '../src/services/speech/endpoint.ts'

test('silence and isolated clicks do not submit, speech ends after a pause', () => {
  const detector = createEndpoint()
  const quiet = new Float32Array(4096)
  const voice = quiet.slice().fill(0.1)
  detector.push(voice)
  for (let i = 0; i < 500; i++) assert.equal(detector.push(quiet), false)
  assert.equal(detector.started, false)
  detector.push(voice)
  detector.push(voice)
  assert.equal(detector.heard, true)
  for (let i = 0; i < 3; i++) assert.equal(detector.push(quiet), false)
  assert.equal(detector.push(quiet), true)
})

// Exercise the call controller with deterministic microphone, network and playback events.
const tick = () => new Promise((resolve) => setImmediate(resolve))
const state = { streaming: {}, sessionCache: { chat: [] } }
const listeners = new Set()
let playing
let holdOpening = false
let failTTS = false
let protocol = 'deepseek'
let finishRecord,
  spoken,
  endSpeech,
  released = 0,
  sent = [],
  transcript = 'hello'
const endReply = () => {
  Object.assign(state.sessionCache.chat.at(-1), {
    role: 'assistant',
    status: 'done',
    blocks: [
      { type: 'thinking', text: 'private' },
      { type: 'text', text: 'welcome' },
    ],
  })
  delete state.streaming.chat
  for (const fn of listeners) fn(state)
}
const subscribe = (fn) => {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
globalThis.voiceMocks = {
  liveMic: undefined,
  resolveApiBase: () => 'https://api.deepseek.com',
  TTS_SAMPLE_RATE: 24000,
  streamTts: undefined,
  isPlaybackEcho: () => false,
  getVisibleMessages: (s) => s,
  useChatStore: { getState: () => state, subscribe },
  sendMessage(id, edit, text) {
    sent.push([id, edit, text])
    state.sessionCache.chat.push(
      { role: 'user', id: 'u' + sent.length, content: text },
      { id: 'a' + sent.length, role: 'assistant', blocks: [] }
    )
    const controller = new AbortController()
    state.streaming.chat = controller
    controller.signal.onabort = endReply
    return true
  },
  resolveApiProtocol: () => protocol,
  UnsupportedSpeech: class extends Error {},
  useSettings: { getState: () => ({}) },
  transcribe: () => transcript,
  startRecording: async (finish, endpoint) => {
    finishRecord = () => {
      endpoint.push([1])
      endpoint.push([1])
      finish()
    }
    return {
      cancel() {
        released++
      },
      stop() {
        released++
        return new Blob()
      },
    }
  },
  stopReadAloud: () => endSpeech?.(),
  toggleReadAloud: (_, text, error) => {
    if (failTTS) {
      endSpeech()
      error(Object.assign(new Error('No TTS'), { status: failTTS === true ? 404 : failTTS }))
      return
    }
    spoken = text
    if (!holdOpening) playing(_)
  },
  useReadAloud: {
    subscribe(fn) {
      playing = (messageId) => fn({ messageId, status: 'playing' })
      endSpeech = () => fn({ messageId: null })
      return () => {
        endSpeech = null
      }
    },
  },
}
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (ctx.parentURL?.endsWith('/speech/call.ts')) {
      if (spec === './endpoint.js') return next('./endpoint.ts', ctx)
      const code =
        'export const {' + Object.keys(globalThis.voiceMocks).join(',') + '}=globalThis.voiceMocks'
      return { url: 'data:text/javascript,' + encodeURIComponent(code), shortCircuit: true }
    }
    return next(spec, ctx)
  },
})
const { startCall } = await import('../src/services/speech/call.ts')
hooks.deregister()

test('mute, interrupt during generation and playback, repeat and hang up', async () => {
  let phase
  const call = startCall('chat', (p) => (phase = p))
  assert.equal(phase, 'speaking')
  assert.match(spoken, /我在/)
  assert.equal(sent.length, 0)
  endSpeech()
  spoken = undefined
  await tick()
  assert.equal(phase, 'listening')
  call.mute(true)
  assert.equal(released, 1)
  await tick()
  assert.equal(phase, 'mutedCall')
  call.mute(false)
  await tick()
  finishRecord()
  await tick()
  assert.equal(phase, 'answering')
  call.interrupt()
  await tick()
  assert.equal(phase, 'listening')
  assert.equal(spoken, undefined)
  for (const interrupt of [true, false]) {
    finishRecord()
    await tick()
    endReply()
    await tick()
    assert.equal(phase, 'speaking')
    assert.equal(spoken, 'welcome')
    if (interrupt) call.interrupt()
    else endSpeech()
    await tick()
    assert.equal(phase, 'listening')
  }
  assert.deepEqual(sent, Array(3).fill(['chat', null, 'hello']))
  const before = released
  call.close()
  assert.equal(released, before + 1)
  assert.equal(listeners.size, 0)
})
test('hangup ignores late transcription and late permission', async () => {
  let resolveText
  transcript = new Promise((resolve) => {
    resolveText = resolve
  })
  const before = sent.length
  const call = startCall('chat', () => {})
  endSpeech()
  await tick()
  finishRecord()
  await tick()
  call.close()
  resolveText('late')
  await tick()
  assert.equal(sent.length, before)
  const count = released
  const late = startCall('chat', (p) => {
    if (p === 'connecting') late.close()
  })
  endSpeech()
  await tick()
  assert.equal(released, count + 1)
})

test('quiet cue once, muted time ignored, no synthetic chat turns', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'] })
  const before = sent.length
  let phase
  const call = startCall('chat', (p) => (phase = p))
  call.interrupt()
  await tick()
  assert.equal(phase, 'listening')
  call.mute(true)
  await tick()
  t.mock.timers.tick(30000)
  assert.equal(phase, 'mutedCall')
  call.mute(false)
  await tick()
  t.mock.timers.tick(25000)
  await tick()
  assert.equal(phase, 'speaking')
  assert.match(spoken, /慢慢来/)
  endSpeech()
  await tick()
  t.mock.timers.tick(60000)
  await tick()
  assert.equal(phase, 'listening')
  assert.equal(sent.length, before)
  call.close()
})
test('unsupported API never opens the microphone or falls back to device speech', async (t) => {
  t.after(() => {
    protocol = 'deepseek'
    failTTS = false
  })
  for (const provider of ['openai', 'deepseek']) {
    protocol = provider
    failTTS = true
    const states = []
    const call = startCall('chat', (p) => states.push(p))
    await tick()
    assert.equal(states.at(-1), 'unsupportedCall')
    assert.ok(!states.includes('speaking') && !states.includes('listening'))
    call.close()
  }
})

test('one hangup record includes greeting and both complete rounds in order', async () => {
  transcript = 'hello'
  const records = []
  const base = sent.length
  const call = startCall(
    'chat',
    () => {},
    (...args) => records.push(args)
  )
  endSpeech()
  await tick()
  for (let i = 0; i < 2; i++) {
    finishRecord()
    await tick()
    endReply()
    await tick()
    endSpeech()
    await tick()
  }
  call.close()
  call.close()
  assert.equal(records.length, 1)
  const [id, seconds, entries] = records[0]
  assert.equal(id, 'chat')
  assert.ok(seconds >= 0)
  assert.match(entries[0].cue, /我在/)
  assert.deepEqual(
    entries.slice(1).map((e) => e.messageId),
    ['u' + (base + 1), 'a' + (base + 1), 'u' + (base + 2), 'a' + (base + 2)]
  )
})

test('cancel during audio check never opens microphone or records a greeting', async (t) => {
  holdOpening = true
  t.after(() => {
    holdOpening = false
  })
  const states = [],
    logs = []
  const call = startCall(
    'chat',
    (p) => states.push(p),
    (...args) => logs.push(args)
  )
  call.close()
  await tick()
  assert.deepEqual(states, ['preparingSpeech'])
  assert.deepEqual(logs, [])
})

test('failed silence prompt goes back to listening without dropping the call', async (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'] })
  t.after(() => {
    failTTS = false
  })
  let phase
  const call = startCall('chat', (p) => (phase = p))
  endSpeech()
  await tick()
  failTTS = 503
  t.mock.timers.tick(25000)
  await tick()
  assert.equal(phase, 'listening')
  call.close()
})
test('rate limit retries the same reply without sending twice or restarting', async (t) => {
  t.after(() => {
    failTTS = false
  })
  let phase
  const count = sent.length
  const call = startCall('chat', (p) => (phase = p))
  endSpeech()
  await tick()
  finishRecord()
  await tick()
  failTTS = 429
  endReply()
  await tick()
  assert.equal(phase, 'audioRateFailed')
  failTTS = false
  assert.equal(call.retry(), true)
  assert.equal(spoken, 'welcome')
  endSpeech()
  await tick()
  assert.equal(phase, 'listening')
  assert.equal(sent.length, count + 1)
  call.close()
})

test('prepared greeting rings until playback and does not submit a fake turn', async () => {
  const count = sent.length
  const events = []
  let resolve
  const call = startCall('chat', (p) => events.push(p), undefined, undefined, {
    identity: 'test',
    mic: {},
    opening: () =>
      new Promise((done) => {
        resolve = done
      }),
    stopRing: () => events.push('silent'),
  })
  assert.deepEqual(events, [])
  resolve('你好，小舟。')
  await tick()
  assert.equal(spoken, '你好，小舟。')
  assert.deepEqual(events, ['preparingSpeech', 'silent', 'speaking'])
  assert.equal(sent.length, count)
  endSpeech()
  await tick()
  assert.equal(events.at(-1), 'listening')
  call.close()
  await tick()
})

test('closing while preparing ignores a late greeting', async () => {
  let resolve, signal
  const events = []
  const call = startCall('chat', (p) => events.push(p), undefined, undefined, {
    identity: '',
    mic: {},
    stopRing: () => {},
    opening: (s) => {
      signal = s
      return new Promise((done) => {
        resolve = done
      })
    },
  })
  call.close()
  assert.ok(signal.aborted)
  resolve('late')
  await tick()
  assert.deepEqual(events, [])
})
