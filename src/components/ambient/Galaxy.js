import { stars, cons } from './catalog.js'
const { sin, cos } = Math
const R = Math.PI / 180,
  clamp = (x) => Math.min(1, Math.max(0, x)),
  mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)),
  rgb = (x) => 'rgb(' + x.join(',') + ')'
function sun(d, lat, lst) {
  let m = (357.529 + 0.98560028 * d) * R,
    L = (280.459 + 0.98564736 * d + 1.915 * sin(m) + 0.02 * sin(2 * m)) * R,
    ep = 0.40909,
    ra = Math.atan2(cos(ep) * sin(L), cos(L)),
    dec = Math.asin(sin(ep) * sin(L))
  return Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(lst - ra)) / R
}

function galaxy() {
  const c = document.createElement('canvas'),
    W = (c.width = 600),
    H = (c.height = 1146),
    d = c.getContext('2d'),
    im = d.createImageData(W, H)
  let seed = 141,
    r = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
    map = Float32Array.from({ length: 65536 }, () => r() * 2 - 1)
  function n(x, y) {
    x += 4096
    y += 4096
    let i = x | 0,
      j = y | 0,
      a = (i + 256 * j) & 65535
    x -= i
    y -= j
    x *= x * (3 - 2 * x)
    y *= y * (3 - 2 * y)
    return (
      (1 - y) * ((1 - x) * map[a] + x * map[(a + 1) & 65535]) +
      y * ((1 - x) * map[(a + 256) & 65535] + x * map[(a + 257) & 65535])
    )
  }
  function f(x, y) {
    let v = 0,
      s = 0.71
    for (let i = 0; i < 7; i++) {
      v += s * n(x, y)
      s *= 0.64
      let a = x
      x = 1.73 * x - 1.15 * y
      y = 1.15 * a + 1.73 * y
    }
    return v
  }
  const bell = (x) => Math.exp(-x * x)
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      let x = i / W - 0.54,
        y = (j / H - 0.505) * 1.85 + 0.77 * x,
        k = (j * W + i) * 4
      if (Math.abs(y) > 0.85) {
        continue
      }
      let v = f(9 * x + 23, 9 * y),
        b = f(34 * x, 34 * y + 11),
        z = y - 0.022 * v - 0.012 * b,
        l = bell(x / 0.47),
        grain = r() ** 6
      let fog =
        bell((z + 0.034) / 0.24) *
        (0.35 + 0.65 * l) *
        Math.max(0, 0.92 + 0.68 * v + 0.45 * b + grain * 0.7)
      let dust = 1 - (0.7 + 0.26 * v) * bell((z + 0.055 + 0.091 * v + 0.052 * b) / 0.063)
      let star =
        bell(z / 0.098) *
        (0.18 + 0.82 * bell(x / 0.245)) *
        Math.max(0, 0.96 + 0.74 * v + 0.63 * b + grain * 1.55) *
        dust
      let core = bell(x / 0.085) * bell(z / 0.046) * (0.75 + v * 0.48 + b * 0.55 + grain * 1.7)
      im.data[k] = fog * 16 * dust + star * 49 + core * 85
      im.data[k + 1] = fog * 23 * dust + star * 38 + core * 62
      im.data[k + 2] = fog * 55 * (dust * 0.8 + 0.2) + star * 43 + core * 47
      im.data[k + 3] = 255
    }
  }
  d.putImageData(im, 0, 0)
  d.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 46000; i++) {
    let x = r(),
      y = i < 16500 ? r() : 0.505 - 0.416 * (x - 0.54) + (r() + r() + r() - 1.5) * 0.175
    let s = r() ** 6,
      alpha = (0.09 + 0.46 * s) * r() ** 0.55
    if (i >= 16500) {
      alpha *= 0.24 + im.data[4 * (Math.floor(y * H) * W + Math.floor(x * W)) + 2] / 105
    }
    d.globalAlpha = Math.min(1, alpha)
    d.fillStyle = r() < 0.65 ? '#d8e3ff' : '#fff4f1'
    d.beginPath()
    d.arc(x * W, y * H, 0.34 + 0.75 * s, 0, 7)
    d.fill()
  }
  return c
}
const nebula = galaxy()
const silver = document.createElement('canvas')
silver.width = nebula.width
silver.height = nebula.height
{
  const ctx = silver.getContext('2d')
  ctx.drawImage(nebula, 0, 0)
  const pic = ctx.getImageData(0, 0, silver.width, silver.height),
    px = pic.data
  for (let i = 0; i < px.length; i += 4) {
    let opacity = px[i + 3] / 255,
      a = px[i] * opacity,
      b = px[i + 2] * opacity,
      v = Math.min(1, (a * 0.68 + b * 0.32) / 154)
    px[i] = 226 + 29 * v
    px[i + 1] = 219 + 36 * v
    px[i + 2] = 255
    px[i + 3] = 255 * (1 - (1 - v) ** 1.65)
  }
  ctx.putImageData(pic, 0, 0)
}

export function create(g) {
  let pts = [],
    paths = [],
    phase,
    light,
    minute
  function update(la, lo, hour, w, h) {
    let lat = la * R,
      d = Date.now() / 86400000 - 10957.5,
      lst = ((280.46061837 + 360.98564736629 * d + lo) % 360) * R
    phase = hour < 0 ? sun(d, lat, lst) : [2, 32, -3, -22][hour]
    minute =
      hour < 0
        ? ((lst / R + 180 - ((280.46 + 0.98564736 * d) % 360) + 720) % 360) * 4
        : hour === 0
          ? 360
          : 1080
    light = phase > -5
    function project(ra, dc) {
      let a = lst - ra * R,
        b = dc * R,
        z = sin(lat) * sin(b) + cos(lat) * cos(b) * cos(a)
      if (z < 0) {
        return null
      }
      let r = (0.48 * h) / (1 + z)
      return [
        w * 0.5 + r * cos(b) * sin(a),
        h * 0.44 - r * (cos(lat) * sin(b) - sin(lat) * cos(b) * cos(a)),
        z,
      ]
    }
    pts = []
    for (let [ra, dc, mag, bv] of stars) {
      let p = project(ra, dc)
      if (p && p[0] > 0 && p[0] < w && p[1] > 0 && p[1] < h) {
        pts.push([...p, mag, bv])
      }
    }
    paths = cons
      .map(([key, lines]) => {
        let chains = lines.map((line) => line.map((pt) => project(...pt))),
          all = chains
            .flat()
            .filter((p) => p && p[0] > 5 && p[0] < w - 5 && p[1] > 0.12 * h && p[1] < 0.78 * h)
        if (all.length < 3) {
          return null
        }
        let score = all.reduce((r, p) => r + p[2], 0) / all.length
        return { key, chains, score }
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 4)
  }
  function glow(x, y, r, color, opacity) {
    let b = g.createRadialGradient(x, y, 0, x, y, r)
    b.addColorStop(0, color)
    b.addColorStop(1, color + '00')
    g.globalAlpha = clamp(opacity)
    g.fillStyle = b
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }

  function draw(w, h, t, energy, nowSoft, sky) {
    let day = clamp((phase + 3) / 13),
      night = clamp((-phase - 3) / 11),
      dusk = 1 - night - day
    g.globalAlpha = 1
    g.clearRect(0, 0, w, h)
    let morning = clamp((720 - minute) / 90)
    let gradient = g.createLinearGradient(0, 0, 0, h)
    ;[
      [[76, 140, 210], mix([99, 105, 176], [137, 139, 201], morning), [0, 0, 2]],
      [[151, 195, 234], mix([228, 157, 183], [222, 207, 238], morning), [3, 6, 17]],
      [[237, 246, 253], mix([255, 216, 166], [255, 231, 197], morning), [17, 35, 68]],
    ].forEach(([a, b, c], i) => gradient.addColorStop(i * 0.5, rgb(mix(mix(b, a, day), c, night))))
    g.fillStyle = gradient
    g.fillRect(0, 0, w, h)
    if (night > 0 && night < 1) {
      g.globalAlpha = 0.7 * (1 - night) * clamp(night * 3)
      g.fillStyle = '#071326'
      g.fillRect(0, 0, w, h)
    }
    let boost = sky ? 1.36 : 1,
      soft = nowSoft
    const starOpacity = light ? (sky ? 1.4 : 1.16) : 1
    {
      if (night < 1) {
        g.globalAlpha = (1 - night) * (sky ? 1 : 0.83)
        g.drawImage(silver, -4 + 3 * sin(t * 0.05), -4 + 2 * cos(t * 0.05), w + 8, h + 8)
        if (!sky) {
          g.globalAlpha = 0.22 * (1 - night)
          g.fillStyle = '#f6faff'
          g.fillRect(0, 0, w, h)
        }
      }
      if (night) {
        g.globalAlpha = night * (sky ? 1 : 0.53 + 0.08 * energy) * (0.7 + 0.3 * soft)
        g.globalCompositeOperation = 'lighter'
        g.drawImage(nebula, -4 + 3 * sin(t * 0.05), -4 + 2 * cos(t * 0.05), w + 8, h + 8)
        g.globalCompositeOperation = 'source-over'
      }
      g.lineWidth = 0.72
      paths.forEach(({ chains }, idx) => {
        let strength =
          starOpacity *
          soft *
          (idx === 0 ? 0.44 + 0.25 * energy : 0.11 + 0.04 * sin(t * 0.29 + idx))
        g.globalAlpha = Math.min(0.9, strength * boost * (1 - night * (sky ? 0.74 : 0.84)))
        g.strokeStyle = light ? '#eff9ff' : '#a9cffb'
        g.beginPath()
        for (let chain of chains) {
          let prev = null
          for (let p of chain) {
            if (p && prev) {
              g.moveTo(...prev.slice(0, 2))
              g.lineTo(...p.slice(0, 2))
            }
            prev = p
          }
        }
        g.stroke()
      })
      for (let i = 0; i < pts.length; i++) {
        let [x, y, , m, bv] = pts[i],
          bright = clamp((6.7 - m) / 5),
          color = light
            ? rgb(mix([255, 255, 255], [255, 240, 201], morning * dusk))
            : bv > 1
              ? '#ffe0bd'
              : bv < 0.15
                ? '#b1d6ff'
                : '#ecf6ff',
          k =
            starOpacity *
            soft *
            boost *
            (0.09 + bright * 0.7) *
            (0.88 + 0.12 * sin(t * 1.5 + i * 31) + 0.22 * energy)
        if (m < 2.35) {
          glow(x, y, 7 - m * 1.4, light ? '#ffffff' : color, k * (light ? 0.16 : 0.15))
        }
        g.globalAlpha = clamp(k)
        g.fillStyle = color
        g.beginPath()
        g.arc(x, y, (light ? 0.45 : 0.29) + bright ** 2 * 1.03, 0, Math.PI * 2)
        g.fill()
      }
    }
  }
  return { update, draw, isDay: () => light }
}
