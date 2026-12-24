import { setCallMode } from './audioSession.js'
import { DEFAULT_CALL_VOLUME, normalizeCallVolume } from './callVolume.js'

type Devices = MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> }
type OutputContext = AudioContext & { setSinkId?: (id: string) => Promise<void> }

// Output selection is scoped to one call, including newly created playback contexts.
export class CallOutput {
  private context?: OutputContext
  private sink = ''
  private master?: GainNode
  private volume: number
  private closed = false
  private busy = false

  constructor(volume = DEFAULT_CALL_VOLUME) {
    this.volume = normalizeCallVolume(volume)
  }

  /** Only the call's actual sound sources use this bus, never the microphone or ordinary read-aloud. */
  destination(context: AudioContext): AudioNode {
    if (this.closed || context !== this.context || context.state === 'closed') {
      throw new Error('Call output unavailable')
    }
    if (!this.master) {
      const master = context.createGain()
      master.gain.value = this.volume / 100
      master.connect(context.destination)
      this.master = master
    }
    return this.master
  }

  setVolume(volume: number) {
    this.volume = normalizeCallVolume(volume)
    const context = this.context
    if (!this.master || !context || context.state === 'closed') return
    const gain = this.master.gain
    gain.cancelScheduledValues(context.currentTime)
    // A short smoothing ramp avoids clicks, even while PCM chunks are already scheduled.
    gain.setTargetAtTime(this.volume / 100, context.currentTime, 0.015)
  }

  private disconnectMaster() {
    this.master?.disconnect()
    this.master = undefined
  }
  // Create on the original tap, retain through microphone and model turns.
  playback(sampleRate: number): AudioContext {
    if (this.closed) {
      throw new Error('Call ended')
    }
    if (!this.context || this.context.state === 'closed') {
      this.disconnectMaster()
      this.context = new AudioContext({ sampleRate })
    }
    return this.context
  }
  // Schedule only one soft double pulse at a time on the call's actual output.
  ring() {
    const context = this.context
    if (!context || context.state === 'closed') return () => {}
    const bus = context.createGain()
    bus.connect(this.destination(context))
    const pulse = () => {
      for (const [delay, hz] of [
        [0, 392],
        [0.24, 493.88],
      ]) {
        const at = context.currentTime + delay
        const osc = context.createOscillator()
        const gain = context.createGain()
        osc.frequency.value = hz
        gain.gain.setValueAtTime(0, at)
        gain.gain.linearRampToValueAtTime(0.035, at + 0.035)
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.38)
        osc.connect(gain).connect(bus)
        osc.start(at)
        osc.stop(at + 0.4)
      }
    }
    pulse()
    const timer = setInterval(pulse, 3100)
    return () => {
      clearInterval(timer)
      bus.disconnect()
    }
  }
  async attach(context: OutputContext) {
    if (this.closed) throw new Error('Call ended')
    if (this.context !== context) this.disconnectMaster()
    this.context = context
    if (this.sink) {
      await context.setSinkId?.(this.sink)
    }
  }
  async toggle() {
    if (this.closed || this.busy) {
      return
    }
    this.busy = true
    try {
      const devices = navigator.mediaDevices as Devices | undefined
      if (
        devices?.selectAudioOutput &&
        typeof (AudioContext.prototype as OutputContext).setSinkId === 'function'
      ) {
        const selected = this.sink ? null : await devices.selectAudioOutput()
        if (this.closed) {
          return
        }
        const next = selected?.deviceId ?? ''
        const ctx = this.context
        if (ctx && ctx.state !== 'closed') {
          await ctx.setSinkId?.(next)
        }
        if (this.closed) {
          return
        }
        this.sink = next
        return { active: !!next, label: selected?.label ?? '' }
      }
      // The AudioSession playback hint is not an output-device selector, especially
      // with a live microphone. Do not report a successful route change on iOS.
      throw new Error('Output not selectable')
    } finally {
      this.busy = false
    }
  }
  close() {
    this.closed = true
    this.disconnectMaster()
    if (this.context && this.context.state !== 'closed') {
      void this.context.close?.().catch(() => {})
    }
    this.context = undefined
    setCallMode(undefined)
  }
}
