const { sin } = Math,
  rand = (i) => {
    let r = sin(i * 19.57) * 4756
    return r - Math.floor(r)
  }
const clamp = (v) => Math.max(0, Math.min(1, v)),
  mix = (a, b, k) => a + (b - a) * k,
  wrap = (x, n) => ((x % n) + n) % n
function noise(x, y) {
  let i = Math.floor(x),
    j = Math.floor(y),
    u = x - i,
    v = y - j
  u = u * u * (3 - 2 * u)
  v = v * v * (3 - 2 * v)
  let n = i + j * 701
  return mix(mix(rand(n), rand(n + 1), u), mix(rand(n + 701), rand(n + 702), u), v)
}
let cloud = document.createElement('canvas')
cloud.width = 640
cloud.height = 240
let cc = cloud.getContext('2d'),
  pixels = cc.createImageData(640, 240)
for (let y = 0; y < 240; y++) {
  for (let x = 0; x < 640; x++) {
    let value = 0
    for (let i = 0; i < 6; i++) {
      let f = 2 ** i
      value += (noise((x * f) / 65, (y * f) / 50) * 0.5) / f
    }
    let k = (x + y * 640) * 4
    pixels.data[k] = pixels.data[k + 1] = pixels.data[k + 2] = 255
    pixels.data[k + 3] = 255 * clamp((value - 0.29) * 2.1) * sin((Math.PI * y) / 240) ** 2
  }
}
cc.putImageData(pixels, 0, 0)

export function create(g) {
  function halo(x, y, r, color, alpha) {
    let grad = g.createRadialGradient(x, y, 0, x, y, r)
    grad.addColorStop(0, color)
    grad.addColorStop(1, color + '00')
    g.fillStyle = grad
    g.globalAlpha = clamp(alpha)
    g.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  function dot(x, y, r, c, alpha) {
    g.fillStyle = c
    g.globalAlpha = clamp(alpha)
    g.beginPath()
    g.arc(x, y, r, 0, 7)
    g.fill()
  }

  function draw(w, h, t, energy, soft, sky, mode, light, time) {
    g.clearRect(0, 0, w, h)
    let colors = (
      light
        ? [
            ['#70bdef', '#b6e0ff', '#ffe8bc'],
            ['#8196ad', '#c4d0d9', '#e5e6eb'],
            ['#7c97af', '#bed1df', '#dee8ed'],
            ['#adc6e1', '#c7d7e8', '#eef5fa'],
          ]
        : [
            ['#07122e', '#153465', '#664974'],
            ['#0e1725', '#354058', '#756c79'],
            ['#051225', '#1a344e', '#345573'],
            ['#142338', '#35496b', '#6b85a0'],
          ]
    )[mode]
    let q = g.createLinearGradient(0, h * 0.1, 0, h * 0.78)
    colors.forEach((c, i) => q.addColorStop(i / 2, c))
    g.fillStyle = q
    g.globalAlpha = 1
    g.fillRect(0, 0, w, h)
    if (mode === 0 && !light) {
      let x = w * 0.76,
        y = h * 0.34
      halo(x, y, 150, '#92caff', 0.45 + 0.12 * sin(t * 0.6))
      dot(x, y, 17, '#fffcdf', 0.85)
      dot(x - 6, y - 5, 16, '#264372', 1)
      for (let i = 0; i < 110; i++) {
        dot(
          w * rand(i),
          h * 0.57 * rand(i + 400),
          0.5 + rand(i + 5) * 0.75,
          '#cfe7ff',
          0.32 + 0.28 * sin(t + i)
        )
      }
    }
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = (light ? 0.94 : 0.36) * (mode === 1 ? 1 : mode === 0 ? 0.64 : 0.32)
      let u = (0.5 + 0.49 * sin(0.058 * t + i * 2.1)) * w * 1.7
      g.drawImage(cloud, -u, h * (0.03 + 0.155 * i), w * 2.8, h * (mode === 1 ? 0.49 : 0.35))
    }
    if (light && (time === 1 || time === 3)) {
      g.globalAlpha = 0.34
      g.fillStyle = time === 1 ? '#dfc8f5' : '#fc9b88'
      g.fillRect(0, 0, w, h)
    }
    let horizon = h * 0.68
    for (let j = 0; j < 3; j++) {
      g.beginPath()
      g.moveTo(0, h)
      for (let i = 0; i <= w; i += 2) {
        let y =
          horizon +
          j * h * 0.042 -
          h *
            (0.13 * noise(i / 120, 12 + j) + 0.031 * noise(i / 22, 3 + j) + 0.008 * noise(i / 3, j))
        g.lineTo(i, y)
      }
      g.lineTo(w, h)
      g.closePath()
      g.fillStyle = light ? '#65859e' : '#061425'
      g.globalAlpha = light ? 0.085 + j * 0.04 : 0.32 + j * 0.14
      g.fill()
    }
    for (let i = 1; i < 56; i++) {
      let x = w * rand(i + 8),
        y = horizon + (rand(i) * 0.055 - 0.04) * h + 9 * sin(x * 0.024),
        k = rand(i + 94),
        c = i % 3 ? '#ffce94' : '#a8e5ff'
      if (light) {
        c = '#fff9ec'
      }
      halo(x, y, 4 + k * 13, c, (0.16 + energy * 0.24) * k)
      dot(x, y, 0.5 + k, c, k * (0.54 + energy * 0.22))
    }
    if (mode === 2) {
      g.lineWidth = 0.72
      for (let i = 0; i < 205; i++) {
        let d = rand(i + 25),
          y = wrap(rand(i) * h + t * (162 + d * 225), h),
          x = wrap(w * rand(i + 90) - y * 0.16, w)
        g.globalAlpha = (0.09 + 0.32 * d) * soft
        g.strokeStyle = light ? '#274869' : '#c1e5fe'
        g.beginPath()
        g.moveTo(x, y)
        g.lineTo(x + 1.8 * d, y - 12 * d - 3)
        g.stroke()
      }
      for (let i = 0; i < 62; i++) {
        let k = rand(i + 800),
          x = w * rand(i * 7 + 1),
          y = wrap(h * rand(i + 30) + k ** 5 * (t * 17 + 12 * sin(t + i)), h),
          r = 1.25 + k ** 3 * 4
        g.save()
        g.translate(x, y)
        g.scale(1, 1 + 0.65 * k)
        dot(0, 0, r, '#081725', 0.23)
        g.beginPath()
        g.arc(0, 0, r * 0.83, 0.45, 2.18)
        g.strokeStyle = '#e4f4ff'
        g.globalAlpha = 0.45
        g.stroke()
        dot(-0.25 * r, -0.42 * r, 0.24 * r, '#fff', 0.59)
        g.restore()
      }
    }
    if (mode === 3) {
      for (let i = 0; i < 176; i++) {
        let k = rand(i + 20),
          x = wrap(rand(i) * w + 14 * sin(t * 0.68 + i) + t * 5, w),
          y = wrap(rand(i + 81) * h + t * (10 + k * 22), h)
        if (k > 0.91) {
          halo(x, y, 7, '#ffffff', 0.46)
        }
        dot(x, y, 0.56 + k * k * 1.84, '#fff', (0.26 + k * 0.62) * soft)
      }
    }
  }
  return { draw }
}
