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
  function close() {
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
    dialog.current?.showModal()
    call.current = startCall(id, setPhase)
  }
  return (
    <>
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
      <dialog ref={dialog} className={styles.dialog} aria-label={t('voiceCall')} onCancel={close}>
        <div className={styles.orb}>{phone}</div>
        <strong>WHITE</strong>
        <p role="status">{t(phase)}</p>
        <div className={styles.actions}>
          {phase.endsWith('Failed') ? (
            <button onClick={begin}>{t('callRetry')}</button>
          ) : (
            <>
              <button
                aria-pressed={muted}
                onClick={() => {
                  call.current?.mute(!muted)
                  setMuted(!muted)
                }}
              >
                {t(muted ? 'unmuteCall' : 'muteCall')}
              </button>
              <button
                disabled={phase !== 'answering' && phase !== 'speaking'}
                onClick={() => call.current?.interrupt()}
              >
                {t('interruptCall')}
              </button>
            </>
          )}
          <button className={styles.end} onClick={close}>
            {t('hangUp')}
          </button>
        </div>
      </dialog>
    </>
  )
}
