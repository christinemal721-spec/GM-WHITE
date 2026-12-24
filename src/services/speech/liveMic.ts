import type { MicVAD } from '@ricky0123/vad-web'
import { encodeWav } from './recorder.js'
import { enterRecordingSession, leaveRecordingSession } from './audioSession.js'

const base = () => new URL('./voice-v1/', document.baseURI).href
let scripts: Promise<void> | undefined
function script(file: string) {
  return new Promise<void>((resolve, reject) => {
    const el = document.createElement('script')
    el.src = base() + file
    el.onload = () => resolve()
    el.onerror = () => reject(new Error('VAD unavailable'))
    document.head.append(el)
  })
}
function load() {
  return (scripts ??= script('ort.wasm.min.js')
    .then(() => script('bundle.min.js'))
    .catch((error) => {
      scripts = undefined
      throw error
    }))
}

export function liveMic(
  stream: MediaStream,
  context: AudioContext,
  interrupt: () => void,
  activity: () => void
) {
  const track = stream.getAudioTracks()[0]
  let detector: MicVAD | undefined
  let stopped = false,
    enabled = false,
    talking = false,
    discard = false
  let pending: Blob | undefined
  let wake: ((data?: Blob) => void) | undefined
  let lastVoice = 0,
    endpoint = 448,
    paused = false
  let lastFrame = 0,
    frames = 0
  let longTurn: Float32Array[] = []
  let watchdog: ReturnType<typeof setInterval> | undefined
  const stop = () => {
    if (stopped) {
      return
    }
    stopped = true
    clearInterval(watchdog)
    if (enabled) {
      track.enabled = false
      leaveRecordingSession()
    }
    longTurn = []
    pending = undefined
    wake?.()
    if (detector) {
      void detector.destroy().catch(() => {})
    }
  }
  const ready = (async () => {
    await load()
    if (stopped) {
      return false
    }
    const lib = (window as unknown as { vad: { MicVAD: typeof MicVAD } }).vad
    const mic = await lib.MicVAD.new({
      model: 'v5',
      processorType: 'AudioWorklet',
      baseAssetPath: base(),
      onnxWASMBasePath: base(),
      startOnLoad: false,
      ortConfig: (ort) => {
        ort.env.wasm.numThreads = 1
      },
      audioContext: context,
      getStream: async () => stream,
      pauseStream: async () => {},
      positiveSpeechThreshold: 0.7,
      negativeSpeechThreshold: 0.42,
      minSpeechMs: 256,
      preSpeechPadMs: 320,
      redemptionMs: 448,
      onFrameProcessed: ({ isSpeech }, frame) => {
        lastFrame = Date.now()
        frames++
        if (!enabled || stopped || !track.enabled) {
          return
        }
        // Keep references only (the detector already holds these 32 ms frames).
        // End before ASR's 120 s cap even when no silence ever arrives.
        if (talking) {
          if (isSpeech > 0.42) {
            const now = Math.round(performance.now())
            if (now - lastVoice > 220) paused = true
            lastVoice = now
            const wait = paused ? 640 : longTurn.length < 32 ? 352 : 448
            if (detector && endpoint !== wait) {
              detector.setOptions({ redemptionMs: wait })
              endpoint = wait
            }
            activity()
          }
          longTurn.push(frame)
          if (longTurn.length >= 3700) {
            const audio = encodeWav(longTurn, longTurn.length * 512)
            wake?.(audio)
            stop()
          }
        } else {
          longTurn.push(frame)
          if (longTurn.length > 22) {
            longTurn.shift()
          }
        }
      },
      onSpeechStart: () => {
        discard = !enabled || !track.enabled
      },
      onVADMisfire: () => {
        talking = false
        discard = false
      },
      onSpeechRealStart: () => {
        if (stopped || discard || !track.enabled || !enabled) {
          return
        }
        paused = false
        lastVoice = Math.round(performance.now())
        talking = true
        activity()
        interrupt()
      },
      onSpeechEnd: (audio) => {
        longTurn = []
        const ok = talking && !discard && !stopped && enabled && track.enabled
        talking = false
        discard = false
        if (!ok) {
          return
        }
        const blob = encodeWav([audio], audio.length)
        if (wake) {
          wake(blob)
        } else {
          pending = blob
        }
      },
    })
    if (stopped) {
      void mic.destroy().catch(() => {})
      return false
    }
    try {
      await mic.start()
    } catch {
      void mic.destroy().catch(() => {})
      return false
    }
    if (stopped || mic.errored || !mic.listening) {
      void mic.destroy().catch(() => {})
      return false
    }
    detector = mic
    // Verify the actual Web Audio graph before switching away from the legacy recorder.
    for (let i = 0; i < 20 && !frames && !stopped; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    return !stopped && frames > 0
  })().catch(() => false)
  return {
    stop,
    async enable(muted: boolean) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const ok = await Promise.race([
        ready,
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), 1800)
        }),
      ])
      clearTimeout(timer)
      if (!ok || stopped) {
        stop()
        return false
      }
      enabled = true
      enterRecordingSession()
      track.enabled = !muted
      watchdog = setInterval(() => {
        if (track.readyState === 'ended' || (!document.hidden && Date.now() - lastFrame > 3500)) {
          stop()
        }
      }, 1000)
      return true
    },
    playback(playing: boolean) {
      // Raise the confidence threshold while the speaker is active. Changing
      // the frame count mid-utterance would lose the original onset.
      if (enabled && !stopped) {
        detector?.setOptions({ positiveSpeechThreshold: playing ? 0.88 : 0.7 })
      }
    },
    mute(value: boolean) {
      if (!enabled || stopped) {
        return
      }
      track.enabled = !value
      if (value) {
        longTurn = []
        discard = true
        talking = false
        pending = undefined
        wake?.()
      }
    },
    get lastVoice() {
      return lastVoice
    },
    get available() {
      return enabled && !stopped
    },
    take(signal: AbortSignal) {
      return new Promise<Blob | undefined>((resolve) => {
        if (signal.aborted || stopped) {
          return resolve(undefined)
        }
        if (pending) {
          const data = pending
          pending = undefined
          return resolve(data)
        }
        const cancel = () => done()
        const done = (data?: Blob) => {
          signal.removeEventListener('abort', cancel)
          wake = undefined
          resolve(data)
        }
        wake = done
        signal.addEventListener('abort', cancel, { once: true })
      })
    },
  }
}
