import { useEffect, useRef, useState } from 'react'
import { create } from 'zustand'
import { useSettings } from '../../services/settings.js'
import { cityNames, provinceNames } from '../../services/locationData.js'
import { Modal } from '../base/Modal.js'
import './ambient.css'

const cities: [string, number, number][] = [
  ['上海', 31.23, 121.47],
  ['北京', 39.9, 116.4],
  ['广州', 23.13, 113.27],
  ['深圳', 22.54, 114.06],
  ['成都', 30.57, 104.07],
  ['杭州', 30.27, 120.15],
  ['乌鲁木齐', 43.82, 87.62],
  ['东京', 35.68, 139.69],
  ['新加坡', 1.29, 103.85],
  ['雷克雅未克', 64.15, -21.94],
  ['开普敦', -33.92, 18.42],
  ['重庆', 29.56, 106.55],
  ['武汉', 30.59, 114.3],
  ['南京', 32.06, 118.8],
  ['西安', 34.26, 108.94],
  ['香港', 22.3, 114.17],
  ['台北', 25.03, 121.56],
  ['伦敦', 51.51, -0.13],
  ['纽约', 40.71, -74],
]
const defaults = { mode: 0, strength: 40, time: 0, weather: 0, city: 0 }
const key = 'gmwhite:ambient-v1'
function read() {
  const data = { ...defaults }
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '{}')
    for (const k of Object.keys(data) as (keyof typeof defaults)[]) {
      if (
        Number.isInteger(raw[k]) &&
        raw[k] >= 0 &&
        raw[k] <= { mode: 2, strength: 100, time: 4, weather: 4, city: cities.length }[k]
      ) {
        data[k] = raw[k]
      }
    }
  } catch {
    /* Private browsing may disable persistence. */
  }
  return data
}
const useScene = create(() => ({ ...read(), live: -1 }))
function set(patch: Partial<typeof defaults>) {
  useScene.setState(patch)
  try {
    const { mode, strength, time, weather, city } = useScene.getState()
    localStorage.setItem(key, JSON.stringify({ mode, strength, time, weather, city }))
  } catch {
    /* Private browsing may disable persistence. */
  }
}
function usePlace() {
  const location = useSettings((s) => s.location)
  const index = useScene((s) => s.city)
  const saved = location?.city
    ? cityNames[location.city]
    : location?.province
      ? provinceNames[location.province]
      : ''
  const match = cities.find((c) => saved.startsWith(c[0]))
  const point = index ? cities[index - 1] : match || cities[0]
  return { point, query: index ? point[0] : saved || point[0], saved, match }
}
function useWeather(enabled: boolean, query: string) {
  useEffect(() => {
    if (!enabled) {
      return
    }
    let controller: AbortController | undefined,
      last = 0,
      busy = false
    async function refresh() {
      if (document.hidden || busy || Date.now() - last < 900000) {
        return
      }
      busy = true
      const abort = (controller = new AbortController())
      const timer = setTimeout(() => abort.abort(), 12000)
      async function get(url: string) {
        const res = await fetch(url, { signal: abort.signal, referrerPolicy: 'no-referrer' })
        if (!res.ok) {
          throw Error()
        }
        return res.json()
      }
      try {
        const known = cities.find((c) => query === c[0] || query === c[0] + '市')
        const place = known
          ? { latitude: known[1], longitude: known[2] }
          : (
              await get(
                'https://geocoding-api.open-meteo.com/v1/search?language=zh&countryCode=CN&count=1&name=' +
                  encodeURIComponent(query.replace(/市$/, ''))
              )
            ).results?.[0]
        if (!place) {
          throw Error()
        }
        const code = (
          await get(
            'https://api.open-meteo.com/v1/forecast?latitude=' +
              place.latitude +
              '&longitude=' +
              place.longitude +
              '&current=weather_code'
          )
        ).current?.weather_code
        if (!Number.isInteger(code)) {
          throw Error()
        }
        if (controller === abort) {
          useScene.setState({
            live:
              code <= 1
                ? 0
                : code <= 48
                  ? 1
                  : (code >= 71 && code <= 77) || code === 85 || code === 86
                    ? 3
                    : 2,
          })
        }
        last = Date.now()
      } catch {
        if (controller === abort) {
          useScene.setState({ live: -2 })
        }
      } finally {
        clearTimeout(timer)
        busy = false
      }
    }
    useScene.setState({ live: -1 })
    void refresh()
    const timer = setInterval(refresh, 300000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller?.abort()
      controller = undefined
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [enabled, query])
}

export function Ambient({ home, streaming }: { home: boolean; streaming: boolean }) {
  const scene = useScene()
  const { mode, time, strength, weather } = scene
  const { point, query } = usePlace()
  useWeather(mode === 2 && weather === 4 && strength > 0, query)
  const canvas = useRef<HTMLCanvasElement>(null)
  const current = useRef({ scene, home, streaming })
  current.current = { scene, home, streaming }
  const active = mode !== 0 && strength > 0
  useEffect(() => {
    const node = canvas.current,
      context = node?.getContext('2d')
    if (!active || !node || !context) {
      return
    }
    const v = node,
      g = context
    let ended = false,
      stop = () => {}
    const load = mode === 1 ? import('./Galaxy.js') : import('./Weather.js')
    load
      .then((module) => {
        if (ended) {
          return
        }
        const engine = module.create(g)
        const reduce = matchMedia('(prefers-reduced-motion: reduce)')
        let last = 0,
          scroll = -1000,
          t = 0,
          energy = 0,
          soft = 1,
          w = 0,
          h = 0,
          frame = 0,
          minute = -1
        function tick(force = false) {
          cancelAnimationFrame(frame)
          if (document.hidden || ended) {
            return
          }
          if (!reduce.matches) {
            frame = requestAnimationFrame(() => tick())
          }
          const now = performance.now()
          if (!force && now - last < 49) {
            return
          }
          const dt = Math.min(0.09, (now - last) / 1000)
          last = now
          t += dt
          const { scene: s, home, streaming } = current.current
          const next = Math.floor(Date.now() / 60000)
          if (minute !== next) {
            minute = next
            engine.update?.(point[1], point[2], time - 1, w, h)
          }
          soft += ((now - scroll < 350 ? 0.48 : 1) - soft) * dt * 6
          energy += ((streaming ? 1 : 0) - energy) * dt * 2
          const hour = new Date().getHours()
          const light = time ? time !== 4 : hour >= 6 && hour < 19
          const kind = s.weather === 4 ? Math.max(0, s.live) : s.weather
          engine.draw(
            w,
            h,
            t,
            energy,
            soft,
            home,
            kind,
            light,
            time || (hour === 6 ? 1 : hour === 18 ? 3 : 0)
          )
          const dark = document.body.classList.contains('dark')
          const mismatch = dark === (engine.isDay?.() ?? light)
          v.style.opacity = String(
            Math.min(
              mismatch ? 0.32 : home ? 0.92 : 0.73,
              (s.strength / 100) * (home ? 1.85 : 1.15) * soft
            )
          )
        }
        function resize() {
          w = v.clientWidth
          h = v.clientHeight
          const scale = Math.min(devicePixelRatio, 2, 1600 / Math.max(w, h, 1))
          v.width = Math.round(w * scale)
          v.height = Math.round(h * scale)
          g.setTransform(scale, 0, 0, scale, 0, 0)
          minute = -1
          tick(true)
        }
        const resume = () => tick(true),
          moving = () => {
            scroll = performance.now()
          }
        const observer = new ResizeObserver(resize)
        observer.observe(v)
        const parent = v.parentElement ?? v
        parent.addEventListener('scroll', moving, true)
        document.addEventListener('visibilitychange', resume)
        reduce.addEventListener('change', resume)
        const timer = setInterval(() => {
          if (reduce.matches) {
            resume()
          }
        }, 30000)
        stop = () => {
          clearInterval(timer)
          cancelAnimationFrame(frame)
          observer.disconnect()
          parent.removeEventListener('scroll', moving, true)
          document.removeEventListener('visibilitychange', resume)
          reduce.removeEventListener('change', resume)
        }
      })
      .catch(() => {
        if (!ended) {
          v.style.opacity = '0'
        }
      })
    return () => {
      ended = true
      stop()
    }
  }, [active, mode, time, point, home, strength, scene.live, weather])
  return active ? <canvas ref={canvas} aria-hidden="true" className="gm-scene" /> : null
}

export function AmbientSetting() {
  const [open, show] = useState(false)
  const en = useSettings((s) => s.locale) === 'en-US'
  const s = useScene(),
    { point, query, saved, match } = usePlace()
  const label = en ? 'Ambient motion' : '环境动效'
  const modes = en ? ['Still', 'Star explorer', 'Weather'] : ['静谧', '星空探索', '窗外天气']
  const skies = en
    ? ['Clear', 'Clouds', 'Rain', 'Snow', 'Live']
    : ['晴空', '阴云', '雨窗', '落雪', '实时天气']
  const live = s.mode === 2 && s.weather === 4
  return (
    <>
      <button type="button" className="gm-entry" onClick={() => show(true)}>
        {label}
        <span>{modes[s.mode]}　›</span>
      </button>
      {open && (
        <Modal title={label} motion="ocean" closable onClose={() => show(false)}>
          <div className="gm-options">
            {modes.map((m, i) => (
              <button key={m} aria-pressed={s.mode === i} onClick={() => set({ mode: i })}>
                <i data-look={i} />
                {m}
                <span>{s.mode === i ? '✓' : ''}</span>
              </button>
            ))}
            {s.mode !== 0 && (
              <>
                <label>
                  {en ? 'Time' : '昼夜'}
                  <select value={s.time} onChange={(e) => set({ time: +e.target.value })}>
                    {(en
                      ? ['Automatic', 'Dawn', 'Day', 'Dusk', 'Night']
                      : ['跟随时间', '清晨', '白昼', '晚霞', '星夜']
                    ).map((m, i) => (
                      <option value={i} key={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                {s.mode === 2 && (
                  <label>
                    {en ? 'Weather' : '天气'}
                    <select value={s.weather} onChange={(e) => set({ weather: +e.target.value })}>
                      {skies.map((m, i) => (
                        <option value={i} key={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {(s.mode === 1 || live) && (
                  <label>
                    {en ? 'City' : '观测城市'}
                    <select value={s.city} onChange={(e) => set({ city: +e.target.value })}>
                      <option value={0}>
                        {(live ? saved : match)
                          ? en
                            ? 'Settings · '
                            : '设置 · '
                          : en
                            ? 'Default · '
                            : '默认 · '}
                        {live && !s.city ? query : match?.[0] || cities[0][0]}
                      </option>
                      {cities.map(([name], i) => (
                        <option key={name} value={i + 1}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  {en ? 'Intensity' : '动效浓度'}
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={s.strength}
                    onChange={(e) => set({ strength: +e.target.value })}
                  />
                  {s.strength}%
                </label>
                <small>
                  {en ? 'Applies to home and all chats.' : '欢迎页和所有对话同步生效。'}
                  {s.mode === 1 && (en ? ' Approximate sky · ' : ' 近似星位 · ')}
                  {s.mode === 1 && point[0]}
                </small>
                {s.mode === 2 && (
                  <small>
                    {live && s.strength > 0
                      ? query +
                        ' · ' +
                        (s.live === -2
                          ? en
                            ? 'Unavailable, showing clear sky'
                            : '获取失败，暂用晴空'
                          : s.live < 0
                            ? en
                              ? 'Loading'
                              : '查询中'
                            : skies[s.live]) +
                        ' · '
                      : ''}
                    {en
                      ? 'Live weather sends the selected city or coordinates to '
                      : '仅实时天气会将城市名或城市坐标发送给 '}
                    <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
                      Open-Meteo
                    </a>
                  </small>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
