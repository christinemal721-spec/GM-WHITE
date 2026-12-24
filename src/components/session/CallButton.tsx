import { requestMicrophone } from '../../services/speech/recorder.js'
import { TTS_SAMPLE_RATE } from '../../services/api/speech.js'
import { prepareCall, saveCall } from '../../services/chat/store.js'
import { CallOutput } from '../../services/speech/callOutput.js'
import { resolveApiProtocol, setCallVolume, useSettings } from '../../services/settings.js'
import { createPortal } from 'react-dom'
import { useEffect } from 'react'
import { ChatPhoto } from '../settings/Appearance.js'
import { IconChevronRightOutline14, IconMicOutline16 } from '../base/icons.js'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { startCall, type Phase } from '../../services/speech/call.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { IconButton } from '../base/IconButton.js'
import styles from './CallButton.module.css'

const phone = (
  <svg
    data-glyph="PhoneOutline20"
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M5 3h3l2 5-2.4 2.2a15 15 0 0 0 6.2 6.2L16 14l5 2v3a2 2 0 0 1-2.2 2A18 18 0 0 1 3 5.2 2 2 0 0 1 5 3Z" />
  </svg>
)

const endIcon = (
  <svg viewBox="0 0 24 24" width="23" height="23" fill="currentColor" aria-hidden="true">
    <path d="M2 12Q12 2 22 12Q23 13 22 15L18 17Q16 17 16 15L15.7 12.8Q12 11.4 8.3 12.8L8 15Q8 17 6 17L2 15Q1 13 2 12Z" />
  </svg>
)

function AsciiFlow({ speaking }: { speaking: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const active = useRef(speaking)
  useLayoutEffect(() => {
    active.current = speaking
  }, [speaking])
  useLayoutEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) {
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let offset = 0
    function draw() {
      if (!el || !ctx || document.hidden) {
        return
      }
      const w = el.clientWidth,
        h = el.clientHeight
      if (!w || !h) return
      const pixel = Math.min(2, window.devicePixelRatio)
      if (el.width !== Math.round(w * pixel) || el.height !== Math.round(h * pixel)) {
        el.width = Math.round(w * pixel)
        el.height = Math.round(h * pixel)
      }
      ctx.setTransform(pixel, 0, 0, pixel, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.font = '11px monospace'
      ctx.fillStyle = getComputedStyle(el).color
      const speaking = active.current
      const chars = '.:;~=+*#'
      for (let x = 0; x < w; x += 10) {
        const a = h * (0.48 + 0.12 * Math.sin(x * 0.013 + offset))
        const b = h * (0.52 + 0.18 * Math.cos(x * 0.009 - offset * 0.7))
        for (let y = 0; y < h; y += 14) {
          const noise = Math.abs((Math.sin(x * 82 + y * 35) * 731.313) % 1)
          if (noise > 0.72) {
            continue
          }
          const strength =
            Math.max(Math.exp(-(((y - a) / 48) ** 2)), 0.7 * Math.exp(-(((y - b) / 38) ** 2))) *
            (0.7 + 0.3 * Math.sin(x * 0.036 + y * 0.08 - offset * 2))
          if (strength < 0.08) {
            continue
          }
          ctx.globalAlpha = strength * (speaking ? 0.82 : 0.55)
          ctx.fillText(chars[Math.floor(strength * 6 + noise * 2)], x, y)
        }
      }
      if (!reduced.matches) {
        offset += speaking ? 0.055 : 0.026
      }
    }
    const observer = new ResizeObserver(draw)
    observer.observe(el)
    draw()
    const timer = window.setInterval(() => {
      if (!reduced.matches) {
        draw()
      }
    }, 80)
    return () => {
      observer.disconnect()
      clearInterval(timer)
    }
  }, [])
  return <canvas ref={canvas} aria-hidden="true" className={styles.flow} />
}

function CallTime({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const elapsed = Math.max(0, Math.floor((now - since) / 1000))
  return (
    <time>
      {[Math.floor(elapsed / 60), elapsed % 60].map((v) => String(v).padStart(2, '0')).join(':')}
    </time>
  )
}
export function CallButton({
  id,
  disabled,
  mobile,
}: {
  id: string
  disabled: boolean
  mobile?: boolean
}) {
  const t = useTranslate()
  const swipe = useRef<{ x: number; y: number }>()
  const dialog = useRef<HTMLDialogElement>(null)
  const call = useRef<ReturnType<typeof startCall>>()
  const [phase, setPhase] = useState<Phase>('connecting')
  const [muted, setMuted] = useState(false)
  const [view, setView] = useState<'off' | 'full' | 'mini'>('off')
  const [peer, setPeer] = useState('')
  const [since, setSince] = useState(0)

  const notice = useRef<HTMLDialogElement>(null)
  const output = useRef<CallOutput>()
  const [route, setRoute] = useState({ active: false, label: '' })
  const volume = useSettings((s) => s.callVolume)
  const [routeError, setRouteError] = useState(false)
  const [checkFailed, setCheckFailed] = useState(false)
  const leaving = useRef<Animation>()
  const microphone = useRef<MediaStream>()
  const ring = useRef<() => void>()
  const [requesting, setRequesting] = useState(false)
  function stopRing() {
    ring.current?.()
    ring.current = undefined
  }
  function release() {
    stopRing()
    microphone.current?.getTracks().forEach((track) => track.stop())
    microphone.current = undefined
    setRequesting(false)
    call.current?.close()
    call.current = undefined
    output.current?.close()
    output.current = undefined
    notice.current?.close()
  }
  function hide(next: 'mini' | 'off') {
    const el = dialog.current
    const finish = () => {
      el?.close()
      setView(next)
      if (next === 'off') {
        setSince(0)
      }
    }
    leaving.current?.cancel()
    if (!el?.open || !el.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish()
      return
    }
    const animation = el.animate(
      [
        { opacity: 1, transform: 'none' },
        {
          opacity: 0,
          transform: next === 'mini' ? 'translateY(-10%) scale(.86)' : 'translateY(5%) scale(.98)',
        },
      ],
      { duration: 190, easing: 'ease-in', fill: 'forwards' }
    )
    leaving.current = animation
    animation.onfinish = () => {
      if (leaving.current !== animation) {
        return
      }
      finish()
      animation.cancel()
      leaving.current = undefined
    }
  }
  function close() {
    release()
    hide('off')
  }
  useLayoutEffect(() => {
    function dispose() {
      leaving.current?.cancel()
      leaving.current = undefined
      release()
      dialog.current?.close()
      setView('off')
      setSince(0)
    }
    window.addEventListener('pagehide', dispose)
    return () => {
      window.removeEventListener('pagehide', dispose)
      dispose()
    }
  }, [id])
  async function begin() {
    if (output.current && !phase.endsWith('Failed')) return
    setPhase('connecting')
    setCheckFailed(false)
    if (resolveApiProtocol() !== 'deepseek') {
      notice.current?.showModal()
      return
    }
    if (!ensureApiKey()) {
      return
    }
    release()
    dialog.current?.close()
    setView('off')
    setMuted(false)
    setSince(0)
    setRoute({ active: false, label: '' })
    setRouteError(false)
    const device = new CallOutput(useSettings.getState().callVolume)
    output.current = device
    setRequesting(true)
    let mic: MediaStream
    try {
      void device
        .playback(TTS_SAMPLE_RATE)
        .resume()
        .catch(() => {})
      mic = await requestMicrophone()
      if (output.current !== device) {
        mic.getTracks().forEach((track) => track.stop())
        return
      }
      microphone.current = mic
      for (const track of mic.getAudioTracks()) track.enabled = false
      if (!mic.getAudioTracks().length) throw new Error('Missing microphone')
    } catch {
      if (output.current !== device) return
      release()
      setPhase('micFailed')
      notice.current?.showModal()
      return
    }
    setRequesting(false)
    let connected = false
    let context: ReturnType<typeof prepareCall>
    try {
      context = prepareCall(id)
      setPeer(context.names.assistant)
    } catch {
      release()
      setCheckFailed(true)
      notice.current?.showModal()
      return
    }
    if (useSettings.getState().soundEffects) {
      try {
        ring.current = device.ring()
      } catch {
        /* Optional feedback */
      }
    }
    expand()
    call.current = startCall(
      id,
      (p) => {
        if (output.current !== device) {
          return
        }
        setPhase(p)
        if (p === 'unsupportedCall' || (!connected && p.endsWith('Failed'))) {
          leaving.current?.cancel()
          leaving.current = undefined
          release()
          dialog.current?.close()
          setView('off')
          setCheckFailed(p !== 'unsupportedCall')
          notice.current?.showModal()
          return
        }
        if (p === 'speaking') {
          connected = true
          setSince((prev) => prev || Date.now())
        }
      },
      (session, seconds, entries) =>
        saveCall(session, seconds, entries, context.names),
      device,
      { mic, identity: context.identity, opening: context.opening, stopRing }
    )
  }
  async function toggleSpeaker() {
    const device = output.current
    try {
      const next = await device?.toggle()
      if (next && output.current === device) {
        setRoute(next)
        setRouteError(false)
      }
    } catch (error) {
      if (
        output.current === device &&
        !(error instanceof DOMException && error.name === 'AbortError')
      ) {
        setRouteError(true)
      }
    }
  }
  function expand() {
    leaving.current?.cancel()
    leaving.current = undefined
    setView('full')
  }
  // Open only after the portal has committed the photo, waveform and controls.
  useLayoutEffect(() => {
    const el = dialog.current
    if (view === 'full' && el && !el.open) el.showModal()
  }, [view])
  function fold() {
    if (call.current) {
      hide('mini')
    }
  }
  function toggleMute() {
    call.current?.mute(!muted)
    setMuted(!muted)
  }

  const failed = phase.endsWith('Failed')
  const label = t(muted ? 'unmuteCall' : 'muteCall')
  const clock =
    since > 0 ? (
      <CallTime since={since} />
    ) : (
      <span className={styles.dialing} role="status">
        {t('checkingCall')}
        <span aria-hidden="true">
          <i>.</i>
          <i>.</i>
          <i>.</i>
        </span>
      </span>
    )
  const mic = (
    <span className={muted ? styles.muted : styles.mic}>
      <IconMicOutline16 />
    </span>
  )
  return (
    <>
      {view === 'mini' ? (
        <div className={styles.mini} data-call-mini="">
          <button
            type="button"
            className={styles.resume}
            aria-label={t('returnCall')}
            onClick={expand}
          >
            {phone} <span className={styles.peer}>{peer}</span> {failed ? t('callRetry') : clock}
          </button>
          {!failed && (
            <IconButton
              size="xl"
              tone="primary"
              icon={mic}
              aria-label={label}
              aria-pressed={muted}
              onClick={toggleMute}
            />
          )}
          <IconButton
            size="xl"
            className={styles.hang}
            icon={endIcon}
            aria-label={t('hangUp')}
            onClick={close}
          />
        </div>
      ) : (
        <IconButton
          size="xl"
          tone="primary"
          className={mobile ? styles.mobile : styles.trigger}
          disabled={disabled || requesting}
          aria-label={t('voiceCall')}
          icon={phone}
          onClick={begin}
        />
      )}
      {createPortal(
        <dialog
          className={styles.notice}
          ref={notice}
          aria-label={t(
            phase === 'micFailed'
              ? 'micFailed'
              : checkFailed
                ? 'callCheckFailed'
                : 'unsupportedCall'
          )}
          onCancel={(e) => {
            e.preventDefault()
            close()
          }}
        >
          <strong role="status">
            {t(
              phase === 'micFailed'
                ? 'micFailed'
                : checkFailed
                  ? 'callCheckFailed'
                  : 'unsupportedCall'
            )}
          </strong>
          {phase !== 'micFailed' && checkFailed && <small>{t('callCheckHint')}</small>}
          <button type="button" onClick={close}>
            {t('confirm')}
          </button>
        </dialog>,
        document.body
      )}
      {createPortal(
        <dialog
          ref={dialog}
          className={styles.screen}
          aria-label={t('voiceCall')}
          onTouchStart={(e) => {
            const touch = e.touches[0]
            swipe.current =
              e.touches.length === 1 && !(e.target as Element).closest('button, input, label')
                ? { x: touch.clientX, y: touch.clientY }
                : undefined
          }}
          onTouchCancel={() => {
            swipe.current = undefined
          }}
          onTouchEnd={(e) => {
            const start = swipe.current
            swipe.current = undefined
            if (!start || e.touches.length) {
              return
            }
            const touch = e.changedTouches[0]
            const dx = touch.clientX - start.x
            if (dx >= 60 && dx > Math.abs(touch.clientY - start.y) * 1.6) {
              fold()
            }
          }}
          onCancel={(e) => {
            e.preventDefault()
            fold()
          }}
        >
          {view === 'full' && (
            <>
              <ChatPhoto />
              <AsciiFlow speaking={phase === 'speaking'} />
              <div className={styles.top}>
                <IconButton
                  size="xl"
                  tone="primary"
                  icon={
                    <span className={styles.back}>
                      <IconChevronRightOutline14 />
                    </span>
                  }
                  aria-label={t('foldCall')}
                  onClick={fold}
                />
                <div className={styles.peerTitle}>
                  <span className={styles.peer}>{peer}</span>
                  {clock}
                </div>
              </div>
              <div className={styles.bottom}>
                <div className={styles.status} role="status">
                  {since > 0 && t(phase)}
                  {routeError && <small>{t('speakerHint')}</small>}
                  {!routeError && route.label && <small>{route.label}</small>}
                </div>
                {!failed && (
                  <label className={styles.volume}>
                    <span className={styles.volumeTitle}>
                      <span>{t('callVolume')}</span>
                      <output>{volume}%</output>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      aria-label={t('callVolume')}
                      value={volume}
                      onChange={(e) => {
                        const next = e.currentTarget.valueAsNumber
                        output.current?.setVolume(next)
                        setCallVolume(next)
                      }}
                    />
                  </label>
                )}
                <div className={styles.actions}>
                  {failed ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (!call.current?.retry()) {
                          begin()
                        }
                      }}
                    >
                      <span>{phone}</span>
                      {t('callRetry')}
                    </button>
                  ) : (
                    <button type="button" aria-pressed={route.active} onClick={toggleSpeaker}>
                      <span>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M3 9h4l5-4v14l-5-4H3Z M16 9q3 3 0 6" />
                          {route.active && <path d="M19 5q7 7 0 14" />}
                        </svg>
                      </span>
                      {t('speakerCall')}
                    </button>
                  )}
                  <button type="button" onClick={close}>
                    <span className={styles.hang}>{endIcon}</span>
                    {t('hangUp')}
                  </button>
                  {!failed && (
                    <button type="button" aria-pressed={muted} onClick={toggleMute}>
                      <span>{mic}</span>
                      {label}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </dialog>,
        document.body
      )}
    </>
  )
}
