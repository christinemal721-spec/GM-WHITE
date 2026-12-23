import { setCallMode } from './audioSession.js'

type Devices = MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> }
type OutputContext = AudioContext & { setSinkId?: (id: string) => Promise<void> }

// Output selection is scoped to one call, including newly created playback contexts.
export class CallOutput {
  private context?: OutputContext
  private sink = ''
  private mode = false
  private closed = false
  private busy = false
  // Create on the original tap, retain through microphone and model turns.
  playback(sampleRate: number): AudioContext {
    if (this.closed) {
      throw new Error('Call ended')
    }
    if (!this.context || this.context.state === 'closed') {
      this.context = new AudioContext({ sampleRate })
    }
    return this.context
  }
  // Schedule only one soft double pulse at a time on the call's actual output.
  ring() {
    const context = this.context
    if (!context || context.state === 'closed') return () => {}
    const bus = context.createGain()
    bus.connect(context.destination)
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
      if (!setCallMode(this.mode ? 'play-and-record' : 'playback')) {
        throw new Error('Output not selectable')
      }
      this.mode = !this.mode
      return { active: this.mode, label: '' }
    } finally {
      this.busy = false
    }
  }
  close() {
    this.closed = true
    if (this.context && this.context.state !== 'closed') {
      void this.context.close?.().catch(() => {})
    }
    this.context = undefined
    setCallMode(undefined)
  }
}
