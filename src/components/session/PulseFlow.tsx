import { useLayoutEffect, useRef, type RefObject } from 'react'
import { TTS_SAMPLE_RATE } from '../../services/api/speech.js'
import type { CallOutput } from '../../services/speech/callOutput.js'
import { beatDetector, pulseLine, type Beat } from './pulseLine.js'
import styles from './CallButton.module.css'

const alphabet = '01X79+<>/{}%#$&=VABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
function meter(source: AudioNode) {
  const tap = source.context.createAnalyser()
  tap.fftSize = 1024
  source.connect(tap)
  const data = new Float32Array(tap.fftSize)
  return {
    sample() {
      tap.getFloatTimeDomainData(data)
      let total = 0
      for (const x of data) total += x * x
      return Math.sqrt(total / data.length)
    },
    stop() {
      try {
        source.disconnect(tap)
      } catch {
        /* call already closed */
      }
    },
  }
}
type Props = {
  output?: CallOutput
  mic?: MediaStream
  phase: string
  muted: boolean
  words: RefObject<string>
}
export function PulseFlow({ output, mic, phase, muted, words }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const state = useRef({ phase, muted })
  useLayoutEffect(() => {
    state.current = { phase, muted }
  }, [phase, muted])
  useLayoutEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx || !output || !mic) return
    let input: ReturnType<typeof meter> | undefined, speaker: typeof input
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    if (!reduce.matches) {
      try {
        const audio = output.playback(TTS_SAMPLE_RATE)
        speaker = meter(output.destination(audio))
        input = meter(audio.createMediaStreamSource(mic))
      } catch {
        /* Visual feedback is optional. Leave the call graph intact. */
      }
    }
    const detect = beatDetector()
    let beats: Beat[] = []
    let frame = 0,
      last = -Infinity,
      lastColor = -Infinity,
      w = 0,
      h = 0,
      ratio = 1
    let previous = '',
      decoded: string[] = [],
      changed = 0
    const line = new Float32Array(761)
    const resize = () => {
      w = el.clientWidth
      h = el.clientHeight
      ratio = Math.min(3, window.devicePixelRatio || 1)
      el.width = Math.round(w * ratio)
      el.height = Math.round(h * ratio)
      lastColor = -Infinity
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint)
      if (document.hidden || !w || !h || now - last < (reduce.matches ? 500 : 31)) return
      last = now
      const { phase, muted } = state.current
      const ai = phase === 'speaking'
      const listening = !muted && phase === 'listening'
      if (!reduce.matches && (ai || listening)) {
        const sample = ai ? speaker?.sample() : input?.sample()
        const beat = detect(now, (sample ?? 0) * (ai ? 23 : 9), ai)
        if (beat) beats.push(beat)
      }
      beats = beats.filter((b) => now - b.at < 700)
      pulseLine(line, beats, now)
      if (now - lastColor > 450) {
        ctx.fillStyle = getComputedStyle(el).color
        lastColor = now
      }
      const value = words.current ?? ''
      if (value !== previous) {
        previous = value
        changed = now
        decoded = Array.from(value.replace(/\s+/g, '')).slice(-12)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const size = Math.min(12, Math.max(8, w / 61))
      const step = size * 0.79
      const amplitude = Math.min(h * 0.39, w * 0.186)
      const point = (i: number) =>
        h * 0.5 +
        amplitude * Math.tanh(line[i] * 1.22) +
        (reduce.matches ? 0 : Math.sin(i * 0.04 + now * 0.002) * 0.65)
      let prev = point(0),
        dist = 0,
        ordinal = 0
      const age = now - changed
      const start = Math.floor((w * 0.08) / step)
      for (let i = 1; i < line.length; i++) {
        const y = point(i),
          x = (i * w) / 760
        dist += Math.hypot(w / 760, y - prev)
        prev = y
        if (dist < step) continue
        dist %= step
        const k = ++ordinal
        const idx = k - start
        const readable =
          !reduce.matches &&
          idx >= 0 &&
          idx < decoded.length * 2 &&
          age > idx * 21 &&
          age < 1500 &&
          i < 675
        if (readable && idx % 2) continue
        const char = readable
          ? decoded[idx / 2]
          : alphabet[
              (k * 17 +
                (k % 9 === 0 && !reduce.matches ? Math.floor(now / 200) : 0) +
                Math.floor(Math.abs(y - h * 0.5) / 6)) %
                alphabet.length
            ]
        const left = Math.max(0, i - 4),
          right = Math.min(760, i + 4)
        const angle = Math.atan2(point(right) - point(left), ((right - left) * w) / 760)
        const c = Math.cos(angle) * ratio,
          s = Math.sin(angle) * ratio
        ctx.setTransform(c, s, -s, c, x * ratio, y * ratio)
        ctx.font = readable ? size + 'px system-ui' : size + 'px monospace'
        ctx.globalAlpha = readable ? 1 : 0.74 + Math.min(0.26, Math.abs(line[i]))
        ctx.fillText(char, 0, 0)
      }
    }
    frame = requestAnimationFrame(paint)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      input?.stop()
      speaker?.stop()
    }
  }, [output, mic, words])
  return <canvas className={styles.flow} ref={canvas} aria-hidden="true" />
}
