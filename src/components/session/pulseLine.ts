// Mirrored log-frequency bands. Positions are stable as levels rise and fall.
export const HALF = 30
export function spectrum(sampleRate: number, fftSize: number) {
  const edges = Array.from({ length: HALF + 2 }, (_, i) =>
    Math.round((85 * (5600 / 85) ** (i / (HALF + 1)) * fftSize) / sampleRate)
  )
  const energy = new Float32Array(HALF + 1)
  const smooth = new Float32Array(HALF + 1)
  const heights = new Float32Array(HALF + 1)
  const weights = energy.map((_, i) => Math.exp(-((i / 19) ** 2.5)))
  const peaks = energy.map((_, i) => -36 - i * 0.48)
  return (bins: Float32Array | null, dt: number) => {
    for (let i = 0; i <= HALF; i++) {
      let power = 0
      const start = edges[i],
        end = Math.max(start + 1, edges[i + 1])
      if (bins) for (let j = start; j < end; j++) power += 10 ** ((bins[j] ?? -Infinity) / 10)
      const db = 10 * Math.log10(power / (end - start))
      peaks[i] = Math.max(db, peaks[i] - dt * 0.002, -42 - i * 0.48)
      energy[i] =
        Math.min(1.08, Math.max(0, (db - peaks[i] + 32) / 35)) *
        Math.min(1, Math.max(0, (db + 83) / 16))
    }
    for (let i = 0; i <= HALF; i++) {
      const target =
        energy[i] * 0.64 + ((energy[i - 1] ?? energy[i]) + (energy[i + 1] ?? energy[i])) * 0.18
      smooth[i] += (target - smooth[i]) * (1 - Math.exp(-dt / (target > smooth[i] ? 30 : 158)))
      heights[i] = Math.min(13.6, 14.6 * smooth[i] ** 1.65) * weights[i]
    }
    return heights
  }
}

const alphabet = '01X79+<>/{}%#$&=VABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
function hash(key: number) {
  let n = Math.imul(key ^ 0x45d9f3b, 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
export const cells = Array.from({ length: 61 * 29 }, (_, key) => ({
  glyph: alphabet[Math.floor(hash(key) * alphabet.length)],
  decode: hash(key + 2000) < 0.245,
  phase: hash(key + 4000),
  offset: Math.floor(hash(key + 6000) * 100),
}))
export function mixAt(time: number, elapsed: number) {
  const u = time - Math.floor(time)
  return Math.max(0, Math.min(1, u * 7, (1 - u) * 5, elapsed / 150, (2300 - elapsed) / 450))
}
