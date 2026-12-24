import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
const hooks = registerHooks({
  resolve(spec, ctx, next) {
    if (spec === './audioSession.js') return next('./audioSession.ts', ctx)
    if (spec === './callVolume.js') return next('./callVolume.ts', ctx)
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
test('AudioSession does not falsely report a speaker route switch while recording', async (t) => {
  const route = new CallOutput()
  await assert.rejects(route.toggle())
  Object.defineProperty(navigator, 'audioSession', { configurable: true, value: { type: 'auto' } })
  t.after(() => {
    delete navigator.audioSession
  })
  await assert.rejects(route.toggle(), /Output not selectable/)
  assert.equal(navigator.audioSession.type, 'auto')
  audio.enterRecordingSession()
  assert.equal(navigator.audioSession.type, 'play-and-record')
  await assert.rejects(route.toggle(), /Output not selectable/)
  assert.equal(navigator.audioSession.type, 'play-and-record')
  audio.leaveRecordingSession()
  assert.equal(navigator.audioSession.type, 'auto')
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

test('call volume initializes quietly, updates active audio and is shared by ring and turns', (t) => {
  const nodes = []
  globalThis.AudioContext = class {
    destination = { systemAudio: true }
    state = 'running'
    currentTime = 15
    createGain() {
      const node = {
        connected: undefined,
        gain: {
          value: 1,
          cancelScheduledValues() {},
          setValueAtTime() {},
          linearRampToValueAtTime() {},
          exponentialRampToValueAtTime() {},
          setTargetAtTime(value, at) {
            assert.equal(at, 15)
            this.value = value
          },
        },
        connect(dst) {
          this.connected = dst
          return dst
        },
        disconnect() {
          this.connected = undefined
        },
      }
      nodes.push(node)
      return node
    }
    createOscillator() {
      return { frequency: {}, connect: (node) => node, start() {}, stop() {} }
    }
    async close() { this.state = 'closed' }
  }
  t.after(() => { delete globalThis.AudioContext })
  const route = new CallOutput()
  const ctx = route.playback(24000)
  const master = route.destination(ctx)
  assert.equal(master.gain.value, .35)
  assert.equal(master.connected, ctx.destination)
  const stopRing = route.ring()
  t.after(stopRing)
  assert.equal(nodes[1].connected, master)
  const firstTurn = ctx.createGain()
  firstTurn.connect(route.destination(ctx))
  route.setVolume(25)
  assert.equal(master.gain.value, .25)
  assert.equal(firstTurn.connected.gain.value, .25)
  stopRing()
  const laterTurn = ctx.createGain()
  laterTurn.connect(route.destination(route.playback(24000)))
  assert.equal(laterTurn.connected, master)
  route.setVolume(-1)
  assert.equal(laterTurn.connected.gain.value, 0)
  route.setVolume(120)
  assert.equal(master.gain.value, 1)
  route.close()
  assert.equal(master.connected, undefined)
  assert.throws(() => route.destination(ctx), /Call output unavailable/)
})

test('changing volume before audio starts initializes the next call bus at the chosen level', (t) => {
  globalThis.AudioContext = class {
    state = 'running'
    destination = {}
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} }
    }
    async close() { this.state = 'closed' }
  }
  t.after(() => { delete globalThis.AudioContext })
  const call = new CallOutput(20)
  call.setVolume(10)
  const ctx = call.playback(24000)
  assert.equal(call.destination(ctx).gain.value, .1)
  call.close()
})
