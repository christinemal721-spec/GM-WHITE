// Pulse amplitudes are relative to the canvas, not the device pixel ratio.
export type Beat = { at: number; power: number; ai: boolean; step: number }
const weights = [0.055, 0.23, 0.71, 1, 1, 0.71, 0.23, 0.055]
const centers = [112, 192, 267, 342, 418, 493, 568, 648]
const rhythm = [0.32, 1, 0.52, 0.69, 0.28, 0.51, 0.94, 0.37]
const lobes = [
  [-35, 0.12, 5, 10],
  [-15, -0.18, 4, 50],
  [0, 1, 6.8, 83],
  [17, -0.69, 6, 122],
  [36, 0.19, 7, 190],
]
export function pulseLine(line: Float32Array, beats: Beat[], now: number) {
  line.fill(0)
  const scale = (line.length - 1) / 760
  for (const beat of beats) {
    for (let i = 0; i < 8; i++) {
      const lag = beat.power > 0.65 ? (beat.step % 3 ? i : 7 - i) * 12 : Math.abs(i - 3) * 14
      const age = (now - beat.at - lag) / (beat.ai ? 1.11 : 0.9)
      if (age < 0 || age > 550) continue
      const amp = weights[i] * beat.power * (0.24 + 0.76 * rhythm[(i + beat.step * 3) % 8])
      for (const [shift, height, sigma, delay] of lobes) {
        const t = age - delay
        if (t < -45) continue
        const strength =
          amp *
          height *
          Math.exp(-Math.max(0, t - 57) / (shift === 36 ? 74 : 60)) *
          Math.min(1, (t + 45) / 45) ** 2
        const x = (centers[i] + shift) * scale,
          width = sigma * scale
        for (let j = Math.ceil(x - 3 * width); j <= x + 3 * width; j++) {
          line[j] -= strength * Math.exp(-0.5 * ((j - x) / width) ** 2)
        }
      }
    }
  }
}
export function beatDetector() {
  let last = -Infinity,
    floor = 0,
    step = 0
  return (now: number, level: number, ai: boolean): Beat | undefined => {
    const onset = level > floor * 1.28 + 0.04
    floor += 0.19 * (level - floor)
    const gap = now - last
    if (level < 0.095 || gap < (ai ? 230 : 170) || (!onset && gap < (ai ? 490 : 375))) return
    last = now
    return { at: now, power: Math.min(1, 0.25 + level * 0.88), ai, step: step++ }
  }
}
