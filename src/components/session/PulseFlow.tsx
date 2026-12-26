import { useLayoutEffect, useRef, type RefObject } from 'react'
import { TTS_SAMPLE_RATE } from '../../services/api/speech.js'
import type { CallOutput } from '../../services/speech/callOutput.js'
import { spectrum, cells, mixAt } from './pulseLine.js'
import styles from './CallButton.module.css'

function meter(source: AudioNode) {
  const tap = source.context.createAnalyser()
  tap.fftSize = 2048
  tap.smoothingTimeConstant = 0
  source.connect(tap)
  const data = new Float32Array(tap.frequencyBinCount)
  return {
    sample() {
      tap.getFloatFrequencyData(data)
      return data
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
    const levels = spectrum(TTS_SAMPLE_RATE, 2048)
    let frame = 0,
      last = -Infinity,
      lastColor = -Infinity,
      w = 0,
      h = 0,
      ratio = 1
    let previous = '',
      decoded: string[] = [],
      changed = -Infinity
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
      const dt = now - last
      if (document.hidden || !w || !h || dt < (reduce.matches ? 500 : 30)) return
      last = now
      const { phase, muted } = state.current
      const source =
        phase === 'speaking' ? speaker : !muted && phase === 'listening' ? input : undefined
      const bars = levels(reduce.matches ? null : (source?.sample() ?? null), Math.min(80, dt))
      if (now - lastColor > 450) {
        ctx.fillStyle = getComputedStyle(el).color
        lastColor = now
      }
      const value = words.current ?? ''
      if (value !== previous && now - changed > 520) {
        previous = value
        changed = now
        decoded = Array.from(value.replace(/[^\p{L}\p{N}]/gu, '')).slice(-16)
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const dx = Math.min(17, w / 62)
      const dy = Math.min(h * 0.0305, Math.max(8, dx * 0.94))
      const size = Math.min(dx * 1.02, dy * 1.1, 14)
      const draw = (glyph: string, x: number, y: number, alpha: number) => {
        ctx.globalAlpha = alpha
        ctx.fillText(glyph, x, y)
      }
      for (let row = -14; row <= 14; row++) {
        const fontSize = size * (row === 0 ? 0.89 : 1)
        const normal = fontSize + 'px monospace'
        const readable = fontSize * 0.9 + 'px system-ui'
        ctx.font = normal
        for (let col = -30; col <= 30; col++) {
          const alpha = row === 0 ? 0.65 : Math.min(1, bars[Math.abs(col)] - Math.abs(row) + 1)
          if (alpha <= 0.01) continue
          const cell = cells[(col + 30) * 29 + row + 14]
          const x = w / 2 + dx * col,
            y = h / 2 + dy * row
          const clock = now / 1450 + cell.phase
          const mix =
            cell.decode && decoded.length && !reduce.matches ? mixAt(clock, now - changed) : 0
          if (mix < 1) draw(cell.glyph, x, y, alpha * (1 - mix))
          if (mix > 0) {
            ctx.font = readable
            draw(decoded[(cell.offset + Math.floor(clock)) % decoded.length], x, y, alpha * mix)
            ctx.font = normal
          }
        }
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
