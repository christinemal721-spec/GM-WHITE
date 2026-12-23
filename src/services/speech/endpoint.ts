// Each recorder block is 256 ms. Require two voiced blocks and a pause.
export function createEndpoint() {
  let voiced = 0
  let quiet = 0
  return {
    get started() {
      return voiced > 0
    },
    get heard() {
      return voiced >= 2
    },
    push(samples: Float32Array) {
      let energy = 0
      for (const sample of samples) {
        energy += sample * sample
      }
      if (energy / samples.length > 0.012 ** 2) {
        voiced++
        quiet = 0
      } else if (++quiet >= 4) {
        if (voiced >= 2) {
          return true
        }
        voiced = 0
      }
      return false
    },
  }
}
