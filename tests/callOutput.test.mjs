import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (spec === './audioSession.js') return next('./audioSession.ts', ctx)
    return next(spec, ctx)
  },
})
const { CallOutput } = await import('../src/services/speech/callOutput.ts')
const audio = await import('../src/services/speech/audioSession.ts')
hooks.deregister()
test('output choice follows subsequent responses and can return to default', async (t) => {
  const outputs = []
  globalThis.AudioContext = class {
    async setSinkId(id) {
      outputs.push(id)
    }
  }
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { selectAudioOutput: async () => ({ deviceId: 'speaker', label: 'Speaker' }) },
  })
  t.after(() => {
    delete navigator.mediaDevices
    delete globalThis.AudioContext
  })
  const route = new CallOutput()
  await route.attach(new AudioContext())
  assert.equal((await route.toggle()).active, true)
  await route.attach(new AudioContext())
  assert.equal((await route.toggle()).active, false)
  route.close()
  assert.deepEqual(outputs, ['speaker', 'speaker', ''])
})
test('playback preference survives microphone capture and is reset at hangup', async (t) => {
  const route = new CallOutput()
  await assert.rejects(route.toggle())
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } })
  t.after(() => {
    delete navigator.audioSession
  })
  await route.toggle()
  assert.equal(navigator.audioSession.type, 'playback')
  audio.enterRecordingSession()
  assert.equal(navigator.audioSession.type, 'play-and-record')
  audio.leaveRecordingSession()
  assert.equal(navigator.audioSession.type, 'playback')
  route.close()
  assert.equal(navigator.audioSession.type, 'auto')
})

test('keep one playback context for the whole call and release once', (t) => {
  let closes = 0
  globalThis.AudioContext = class {
    state = 'running'
    async close() {
      closes++
      this.state = 'closed'
    }
  }
  t.after(() => {
    delete globalThis.AudioContext
  })
  const route = new CallOutput()
  const first = route.playback(24000)
  assert.equal(route.playback(24000), first)
  assert.equal(closes, 0)
  route.close()
  route.close()
  assert.equal(closes, 1)
})
