import { createPortal } from 'react-dom'
import { useEffect } from 'react'
import { ChatPhoto } from '../settings/Appearance.js'
import { IconChevronDownOutline14, IconMicOutline16, IconStopFill16 } from '../base/icons.js'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { startCall, type Phase } from '../../services/speech/call.js'
import { ensureApiKey } from '../settings/settingsDialogState.js'
import { IconButton } from '../base/IconButton.js'
import styles from './CallButton.module.css'

const phone = (
  <svg
    data-glyph=""
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.65"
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
  useEffect(() => {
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
      const pixel = Math.min(2, window.devicePixelRatio)
      if (el.width !== Math.round(w * pixel) || el.height !== Math.round(h * pixel)) {
        el.width = Math.round(w * pixel)
        el.height = Math.round(h * pixel)
      }
      ctx.setTransform(pixel, 0, 0, pixel, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.font = '11px monospace'
      ctx.fillStyle = getComputedStyle(el).color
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
  }, [speaking])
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
  const dialog = useRef<HTMLDialogElement>(null)
  const call = useRef<ReturnType<typeof startCall>>()
  const [phase, setPhase] = useState<Phase>('connecting')
  const [muted, setMuted] = useState(false)
  const [view, setView] = useState<'off' | 'full' | 'mini'>('off')
  const [since, setSince] = useState(0)
  function close() {
    setView('off')
    setSince(0)
    call.current?.close()
    call.current = undefined
    dialog.current?.close()
  }
  useLayoutEffect(() => {
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      close()
    }
  }, [])
  function begin() {
    if (!ensureApiKey()) {
      return
    }
    call.current?.close()
    setMuted(false)
    setSince(0)
    setPhase('connecting')
    expand()
    call.current = startCall(id, (p) => {
      if (p === 'listening') {
        setSince((prev) => prev || Date.now())
      }
      setPhase(p)
    })
  }
  function expand() {
    setView('full')
    dialog.current?.showModal()
  }
  function fold() {
    dialog.current?.close()
    setView('mini')
  }
  function toggleMute() {
    call.current?.mute(!muted)
    setMuted(!muted)
  }

  const failed = phase.endsWith('Failed')
  const label = t(muted ? 'unmuteCall' : 'muteCall')
  const clock = since > 0 ? <CallTime since={since} /> : null
  const mic = (
    <span className={muted ? styles.muted : styles.mic}>
      <IconMicOutline16 />
    </span>
  )
  return (
    <>
      {view === 'mini' ? (
        <div className={styles.mini}>
          <button
            type="button"
            className={styles.resume}
            aria-label={t('returnCall')}
            onClick={expand}
          >
            {phone} WHITE {failed ? t('callRetry') : (clock ?? t(phase))}
          </button>
          {!failed && (
            <IconButton
              size="xl"
              tone="primary"
              icon={mic}
              aria-label={label}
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
          disabled={disabled}
          aria-label={t('voiceCall')}
          tooltip={t('voiceCall')}
          icon={phone}
          onClick={begin}
        />
      )}
      {createPortal(
        <dialog
          ref={dialog}
          className={styles.screen}
          aria-label={t('voiceCall')}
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
                  icon={<IconChevronDownOutline14 />}
                  aria-label={t('foldCall')}
                  onClick={fold}
                />
                <div>WHITE{clock}</div>
              </div>
              <div className={styles.bottom}>
                <div className={styles.status} role="status">
                  {t(phase)}
                </div>
                <div className={styles.actions}>
                  {failed ? (
                    <button type="button" onClick={begin}>
                      <span>{phone}</span>
                      {t('callRetry')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={phase !== 'answering' && phase !== 'speaking'}
                      onClick={() => call.current?.interrupt()}
                    >
                      <span>
                        <IconStopFill16 />
                      </span>
                      {t('interruptCall')}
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
