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
let finishRecord,
  spoken,
  endSpeech,
  released = 0,
  sent = [],
  transcript = 'hello'
const endReply = () => {
  state.sessionCache.chat.push({
    role: 'assistant',
    id: 'a',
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
  getVisibleMessages: (s) => s,
  useChatStore: { getState: () => state, subscribe },
  sendMessage(id, edit, text) {
    sent.push([id, edit, text])
    const controller = new AbortController()
    state.streaming.chat = controller
    controller.signal.onabort = endReply
    return true
  },
  resolveApiProtocol: () => 'deepseek',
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
  toggleReadAloud: (_, text) => {
    spoken = text
  },
  useReadAloud: {
    subscribe(fn) {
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
  await tick()
  finishRecord()
  await tick()
  call.close()
  resolveText('late')
  await tick()
  assert.equal(sent.length, before)
  const count = released
  startCall('chat', () => {}).close()
  await tick()
  assert.equal(released, count + 1)
})
