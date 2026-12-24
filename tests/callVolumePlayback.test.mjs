import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'

const mocks = {
  ApiError: class extends Error {},
  classifyApiError: () => undefined,
  TTS_SAMPLE_RATE: 24000,
  UnsupportedSpeech: class extends Error {},
  useSettings: { getState: () => ({ apiKey: 'mock', ttsVoice: 'mock' }) },
  synthesize: async () => {
    mocks.httpRequests++
    return mockStream()
  },
  httpRequests: 0,
}
function mockStream() {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(16))
      controller.close()
    },
  })
}
globalThis.callVolumePlaybackMocks = mocks
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (spec === './audioSession.js') return next('./audioSession.ts', ctx)
    if (spec === './callVolume.js') return next('./callVolume.ts', ctx)
    if (ctx.parentURL?.endsWith('/speech/readAloud.ts') && spec !== 'zustand') {
      return {
        url: 'data:text/javascript,' + encodeURIComponent(
          'export const {ApiError, classifyApiError, TTS_SAMPLE_RATE, UnsupportedSpeech, useSettings, synthesize} = globalThis.callVolumePlaybackMocks'
        ),
        shortCircuit: true,
      }
    }
    return next(spec, ctx)
  },
})
const { CallOutput } = await import('../src/services/speech/callOutput.ts')
const { toggleReadAloud, stopReadAloud, useReadAloud } = await import('../src/services/speech/readAloud.ts')
hooks.deregister()

const tick = () => new Promise((resolve) => setImmediate(resolve))

test('real playback entry point routes greeting, live PCM and HTTP fallback through the same adjustable call-only bus', async (t) => {
  const contexts = []
  globalThis.AudioContext = class {
    state = 'running'
    currentTime = 1
    destination = {}
    sources = []
    constructor() { contexts.push(this) }
    createGain() {
      return {
        target: null,
        gain: {
          value: 1,
          cancelScheduledValues() {},
          setTargetAtTime(value) { this.value = value },
        },
        connect(dst) { this.target = dst },
        disconnect() { this.target = null },
      }
    }
    createBuffer() { return { duration: .1, copyToChannel() {} } }
    createBufferSource() {
      const source = {
        connect(dst) { this.channel = dst },
        start() {},
        channel: null,
      }
      this.sources.push(source)
      return source
    }
    async close() { this.state = 'closed' }
  }
  t.after(() => {
    stopReadAloud()
    delete globalThis.AudioContext
    delete globalThis.callVolumePlaybackMocks
  })
  const output = new CallOutput()
  const ctx = output.playback(24000)
  const master = output.destination(ctx)
  const errors = []
  const onError = (err) => errors.push(err)
  toggleReadAloud('greeting', 'hello', onError, output)
  await tick()
  assert.equal(ctx.sources[0].channel.target, master)
  assert.equal(master.gain.value, .35)
  assert.equal(useReadAloud.getState().status, 'playing')
  output.setVolume(15)
  assert.equal(ctx.sources[0].channel.target.gain.value, .15)
  ctx.sources[0].onended()
  assert.equal(ctx.sources[0].channel.target, null)
  toggleReadAloud('reply-live', 'live', onError, output, mockStream())
  await tick()
  assert.equal(ctx.sources[1].channel.target, master)
  assert.equal(master.gain.value, .15)
  assert.equal(mocks.httpRequests, 1) // greeting only; live audio doesn't fetch HTTP.
  stopReadAloud()
  toggleReadAloud('reply-fallback', 'fallback', onError, output)
  await tick()
  assert.equal(ctx.sources[2].channel.target, master)
  assert.equal(mocks.httpRequests, 2)
  stopReadAloud()
  output.close()
  toggleReadAloud('ordinary-read', 'ordinary', onError)
  await tick()
  const ordinary = contexts.at(-1)
  assert.notEqual(ordinary, ctx)
  assert.equal(ordinary.sources[0].channel.target, ordinary.destination)
  assert.equal(ordinary.sources[0].channel.gain.value, 1)
  assert.deepEqual(errors, [])
})
