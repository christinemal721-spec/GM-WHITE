import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { deleteCall } from '../../services/chat/store.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { IconChevronDownOutline14, IconTrashOutline16 } from '../base/icons.js'
import { showToast } from '../base/toastState.js'
import type { CallRecord, Message } from '../../services/chat/types.js'
import { useSettings } from '../../services/settings.js'
import styles from './CallCard.module.css'

export function CallCard({
  sessionId,
  call,
  visible,
  open,
  toggle,
}: {
  sessionId: string
  call: CallRecord
  open: boolean
  toggle: () => void
  visible: Map<string, Message>
}) {
  const [confirming, setConfirming] = useState(false)
  const t = useTranslate()
  const en = useSettings((s) => s.locale) === 'en-US'
  const count = call.entries.filter(
    (e) => 'messageId' in e && visible.get(e.messageId)?.role === 'user'
  ).length
  const label = en ? 'Delete call' : '删除通话'
  const duration = [Math.floor(call.seconds / 60), call.seconds % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
  return (
    <div
      id={'call-' + call.id}
      className={styles.record}
      data-call-first={open ? undefined : call.entries.find((e) => 'messageId' in e)?.messageId}
      data-call-last={open ? undefined : (call.anchor ?? undefined)}
    >
      <div className={styles.heading}>
        <button type="button" className={styles.toggle} aria-expanded={open} onClick={toggle}>
          <svg
            className={styles.signal}
            width="32"
            height="32"
            viewBox="0 0 32 32"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {[4, 10, 18, 9, 24, 15, 7, 3].map((h, i) => (
              <path key={i} d={'M' + (2 + i * 4) + ' ' + (16 - h / 2) + 'v' + h} />
            ))}
          </svg>
          <span className={styles.info}>
            <span className={styles.title}>
              {en ? 'Call ended' : '通话已结束'} <time>{duration}</time>
            </span>
            <span className={styles.meta}>
              {call.endedAt
                ? new Date(call.endedAt).toLocaleTimeString(en ? 'en-US' : 'zh-CN', {
                    hour: '2-digit',
                    minute: '2-digit',
                    hourCycle: 'h23',
                  }) + ' · '
                : ''}
              {count
                ? en
                  ? count + ' rounds'
                  : count + ' 轮对话'
                : en
                  ? 'Greeting only'
                  : '仅问候'}
            </span>
          </span>
          <span className={styles.arrow}>
            <IconChevronDownOutline14 />
          </span>
        </button>
        {open && (
          <button
            type="button"
            className={styles.remove}
            aria-label={label}
            onClick={() => setConfirming(true)}
          >
            <IconTrashOutline16 />
          </button>
        )}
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
                ? `The call and ${count} call round(s), including alternate replies and their branches, will be removed from this chat and its context. This cannot be undone.`
                : `将删除这次通话的 ${count} 轮问答，包括其他回答版本及其分支，并同步移出上下文。删除后无法恢复。`
              : en
                ? 'Only this greeting will be removed. This cannot be undone.'
                : '仅删除这次问候，不影响其他消息。删除后无法恢复。'}
          </Modal>
        )}
      </div>
    </div>
  )
}

export function CallEnd({ toggle }: { toggle: () => void }) {
  const en = useSettings((s) => s.locale) === 'en-US'
  return (
    <button type="button" className={styles.end} onClick={toggle}>
      {en ? 'Collapse call' : '收起通话'} <IconChevronDownOutline14 />
    </button>
  )
}
export function CallCue({ text }: { text: string }) {
  return <div className={styles.cue}>{text}</div>
}
