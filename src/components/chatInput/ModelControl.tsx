import { memo, useRef, useState } from 'react'
import { setModel, useSettings } from '../../services/settings.js'
import { groupModels, modelDisplayName } from '../../services/modelGroups.js'
import { useTranslate } from '../../i18n/index.js'
import { haptic } from '../../utils/haptic.js'
import { showToast } from '../base/toastState.js'
import { ModelPicker } from '../settings/ModelPicker.js'
import { ModelMark } from '../settings/ModelMark.js'
import { IconChevronDownOutline14 } from '../base/icons.js'

export const ModelControl = memo(function ModelControl() {
  const t = useTranslate()
  const model = useSettings((s) => s.model)
  const source = useSettings((s) => s.apiSource)
  const [anchor, open] = useState<HTMLElement>()
  const gesture = useRef<{
    x: number
    width: number
    pointer: number
    origin: number
    moving: boolean
  }>()
  const [drag, move] = useState<number>()
  const suppress = useRef(false)
  if (source !== 'deepseek') {
    const label = modelDisplayName(model, source === 'siliconflow')
    return (
      <>
        <button
          type="button"
          className="wm-trigger"
          aria-haspopup="dialog"
          aria-expanded={!!anchor}
          aria-label={t('modelSwitch') + ' ' + label}
          title={model}
          onClick={(e) => open(e.currentTarget)}
        >
          <ModelMark vendor={groupModels([model])[0].key} />
          <span key={model}>{label || t('settingsModel')}</span>
          <IconChevronDownOutline14 />
        </button>
        {anchor && (
          <ModelPicker
            anchor={anchor}
            onClose={() => {
              open(undefined)
              anchor.focus({ preventScroll: true })
            }}
          />
        )}
      </>
    )
  }
  const index = model === 'deepseek-v4-pro' ? 0 : 1
  const select = (next: number) => {
    if (next === index) {
      return
    }
    setModel(next === 0 ? 'deepseek-v4-pro' : 'deepseek-flash')
    if (next === 0 && useSettings.getState().search) {
      showToast(t('proNoSearchTip'))
    }
    haptic()
  }
  const slide = (x: number) => {
    const g = gesture.current
    return g ? Math.max(0, Math.min(1, g.origin + ((x - g.x) * 2) / g.width)) : index
  }
  return (
    <div
      data-no-sheet-drag
      className="wm-switch"
      role="group"
      aria-label={t('modelSwitch')}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) {
          return
        }
        suppress.current = false
        gesture.current = {
          pointer: e.pointerId,
          x: e.clientX,
          width: e.currentTarget.clientWidth,
          origin: index,
          moving: false,
        }
        if (e.target instanceof Element) {
          e.target.setPointerCapture(e.pointerId)
        }
      }}
      onPointerMove={(e) => {
        const g = gesture.current
        if (!g || g.pointer !== e.pointerId) {
          return
        }
        if (Math.abs(e.clientX - g.x) > 4) {
          g.moving = true
        }
        if (g.moving) {
          move(slide(e.clientX))
        }
      }}
      onPointerCancel={() => {
        gesture.current = undefined
        move(undefined)
      }}
      onPointerUp={(e) => {
        const g = gesture.current
        if (!g || g.pointer !== e.pointerId) {
          return
        }
        if (g.moving) {
          suppress.current = true
          select(Math.round(slide(e.clientX)))
        }
        gesture.current = undefined
        move(undefined)
      }}
    >
      <i
        style={{
          transform:
            'translateX(' +
            (drag ?? index) * 100 +
            '%) scaleX(' +
            (drag === undefined ? 1 : 1.06) +
            ')',
          transition: drag === undefined ? undefined : 'none',
        }}
      />
      {['Pro', 'Flash'].map((text, i) => (
        <button
          type="button"
          key={text}
          aria-pressed={i === index}
          data-lit={Math.round(drag ?? index) === i}
          onClick={(e) => {
            if (!suppress.current || !e.detail) {
              select(i)
            }
            suppress.current = false
          }}
        >
          {text}
        </button>
      ))}
    </div>
  )
})
