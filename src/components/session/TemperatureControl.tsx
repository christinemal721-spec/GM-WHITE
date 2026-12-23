import { type CSSProperties, useEffect, useId, useRef, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { setSessionTemperature, useChatStore } from '../../services/chat/store.js'
import {
  MAX_TEMPERATURE,
  MIN_TEMPERATURE,
  normalizeTemperature,
} from '../../services/chat/temperature.js'
import type { Session } from '../../services/chat/types.js'
import { arkAlwaysThinks } from '../../services/api/arkThinking.js'
import { useSettings } from '../../services/settings.js'
import { IconRefreshOutline16 } from '../base/icons.js'
import styles from './TemperatureControl.module.css'

export const TemperatureControl = ({ session }: { session: Session }) => {
  const t = useTranslate()
  const thinking = useSettings(
    (state) => state.thinking || (state.apiSource === 'ark' && arkAlwaysThinks(state.model))
  )
  const importing = useChatStore((state) => state.importingHistory)
  const disabled = thinking || importing
  const [draft, setDraft] = useState<number>()
  const [editing, setEditing] = useState<string>()
  const apply = (next?: number) => {
    setEditing(undefined)
    setDraft(undefined)
    setSessionTemperature(session.id, next)
  }
  const slider = useRef<HTMLInputElement>(null)
  const id = useId()
  const noteId = `${id}-note`
  const stored = normalizeTemperature(session.temperature)
  const value = draft ?? stored
  const sliderValue = value ?? 1

  // Native range change commits one storage write after dragging, not one per frame.
  useEffect(() => {
    const input = slider.current
    if (!input || disabled) {
      return
    }
    const commit = () => {
      setSessionTemperature(session.id, input.valueAsNumber)
      setDraft(undefined)
    }
    input.addEventListener('change', commit)
    return () => input.removeEventListener('change', commit)
  }, [disabled, session.id])

  useEffect(() => {
    if (disabled) {
      setDraft(undefined)
      setEditing(undefined)
    }
  }, [disabled])

  return (
    <div className={styles.panel} data-inactive={thinking || undefined}>
      <div className={styles.heading}>
        <strong>{t('temperatureButton')}</strong>
        <small id={noteId}>{t(thinking ? 'temperatureHint' : 'temperatureScope')}</small>
        <button
          type="button"
          title={t('temperatureReset')}
          aria-label={t('temperatureReset')}
          disabled={disabled || stored === undefined}
          onClick={() => apply(undefined)}
        >
          <IconRefreshOutline16 />
        </button>
      </div>
      <label className={styles.row}>
        {t('temperatureTitle')}
        <input
          type="text"
          inputMode="decimal"
          enterKeyHint="done"
          autoComplete="off"
          aria-label={t('temperatureTitle')}
          aria-describedby={noteId}
          disabled={disabled}
          placeholder={t('temperatureDefault')}
          value={editing ?? value?.toFixed(1) ?? ''}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setEditing(e.target.value)}
          onBlur={() => {
            if (editing === undefined) {
              return
            }
            const raw = editing.trim().replace(',', '.')
            const next = normalizeTemperature(Number(raw))
            if (!disabled && /^(?:\d+\.?\d*|\.\d+)$/.test(raw) && next !== undefined) {
              apply(next)
            } else {
              setEditing(undefined)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              setEditing(undefined)
              e.currentTarget.select()
            }
          }}
        />
      </label>
      <input
        ref={slider}
        className={styles.range}
        type="range"
        min={MIN_TEMPERATURE}
        max={MAX_TEMPERATURE}
        step={0.1}
        value={sliderValue}
        onChange={(event) => setDraft(event.currentTarget.valueAsNumber)}
        disabled={disabled}
        aria-label={t('temperatureTitle')}
        aria-describedby={noteId}
        aria-valuetext={value === undefined ? t('temperatureDefault') : value.toFixed(1)}
        style={{ '--temperature-fill': sliderValue * 50 + '%' } as CSSProperties}
      />
      <div className={styles.scale}>
        {(['temperatureLow', 'temperatureMid', 'temperatureHigh'] as const).map((label, i) => (
          <button key={label} type="button" disabled={disabled} onClick={() => apply(i)}>
            {t(label)}
          </button>
        ))}
      </div>
    </div>
  )
}
