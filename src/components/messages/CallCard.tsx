import { useRef, useLayoutEffect, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { deleteCall } from '../../services/chat/store.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { IconTrashOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import { callRows } from '../../services/chat/callRecord.js'
import type { CallRecord, Message } from '../../services/chat/types.js'
import { useSettings } from '../../services/settings.js'
import styles from './CallCard.module.css'

export function CallCard({
  sessionId,
  call,
  visible,
}: {
  sessionId: string
  call: CallRecord
  visible: Map<string, Message>
}) {
  const transcript = useRef<HTMLDivElement>(null)
  const [long, setLong] = useState(false)
  useLayoutEffect(() => {
    const el = transcript.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      setLong(entry.contentRect.height > Math.min(320, window.innerHeight * 0.45))
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const [confirming, setConfirming] = useState(false)
  const t = useTranslate()
  const en = useSettings((s) => s.locale) === 'en-US'
  const rows = callRows(call, visible)
  const count = rows.filter((r) => r?.role === 'user').length
  const label = en ? 'Delete call' : '删除通话'
  const questions = rows
    .filter((row) => row?.role === 'user')
    .map((row) => row?.text)
    .join(' · ')
  const fallback = questions
    ? (en ? 'Excerpt · ' : '摘录 · ') + questions.slice(0, 76) + (questions.length > 76 ? '…' : '')
    : en
      ? 'Greeting only'
      : '仅接通问候，未开始交谈'
  const duration = [Math.floor(call.seconds / 60), call.seconds % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
  return (
    <div className={styles.record}>
      <div className={styles.heading}>
        <svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true">
          <path d="M2 12Q12 2 22 12Q23 13 22 15L18 17Q16 17 16 15L15.7 12.8Q12 11.4 8.3 12.8L8 15Q8 17 6 17L2 15Z" />
        </svg>
        {en ? 'Call ended' : '通话已结束'} · {duration}
        <button
          type="button"
          className={styles.remove}
          aria-label={label}
          onClick={() => setConfirming(true)}
        >
          <IconTrashOutline16 />
        </button>
        {confirming && (
          <Modal
            title={en ? 'Delete this call?' : '删除这次通话？'}
            onClose={() => setConfirming(false)}
            footer={
              <>
                <Button variant="outlined" size="m" autoFocus onClick={() => setConfirming(false)}>
                  {t('cancel')}
                </Button>
                <Button
                  variant="dangerOutlined"
                  size="m"
                  onClick={() => {
                    setConfirming(false)
                    if (!deleteCall(sessionId, call.id))
                      showToast({ type: 'error', key: 'deleteRoundsFailed' })
                    else showToast(en ? 'Call deleted' : '已删除通话')
                  }}
                >
                  {t('delete')}
                </Button>
              </>
            }
          >
            {count
              ? en
                ? `The summary and ${count} call round(s), including alternate replies and their branches, will be removed from this chat and its context. This cannot be undone.`
                : `将删除通话摘要和这次通话的 ${count} 轮问答，包括其他回答版本及其分支，并同步移出上下文。删除后无法恢复。`
              : en
                ? 'Only this greeting will be removed. This cannot be undone.'
                : '仅删除这次问候，不影响其他消息。删除后无法恢复。'}
          </Modal>
        )}
      </div>
      <div>{call.summary || fallback}</div>
      <details>
        <summary>
          <span>{en ? 'View full conversation' : '查看完整对话'}</span>
          <span>{en ? 'Collapse' : '收起完整对话'}</span>
        </summary>
        <div ref={transcript}>
          {rows.map(
            (row, i) =>
              row && (
                <div key={i} className={styles.row} data-role={row.role}>
                  <strong>
                    {row.role === 'user'
                      ? en
                        ? 'You'
                        : '我'
                      : call.names?.assistant || (en ? 'Other party' : '对方')}
                  </strong>
                  {row.text.trim().replace(/\n\s*\n/g, '\n') || (en ? 'No response' : '未收到回复')}
                </div>
              )
          )}
        </div>
        {long && (
          <button
            type="button"
            className={styles.collapse}
            onClick={(event) => {
              const details = event.currentTarget.closest('details')
              if (!details) return
              const scroll = details.closest<HTMLElement>('[data-ocean-scroll]')
              const bottom = details.getBoundingClientRect().bottom
              details.open = false
              details.querySelector('summary')?.focus({ preventScroll: true })
              if (scroll) {
                scroll.scrollTop += details.getBoundingClientRect().bottom - bottom
              }
            }}
          >
            {en ? 'Collapse' : '收起完整对话'}
          </button>
        )}
      </details>
    </div>
  )
}
