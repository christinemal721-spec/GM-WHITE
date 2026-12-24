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
        <span className={styles.callIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.5 13a13 13 0 0 1 15 0l.5 2.5a1.4 1.4 0 0 1-1.4 1.7h-2.4a1.5 1.5 0 0 1-1.5-1.3l-.2-1.7a8.5 8.5 0 0 0-5 0l-.2 1.7a1.5 1.5 0 0 1-1.5 1.3H5.4A1.4 1.4 0 0 1 4 15.5Z" />
          </svg>
        </span>
        <span className={styles.summary}>
          <span className={styles.title}>{en ? 'Call ended' : '通话已结束'}</span>
          <span className={styles.duration}>{duration}</span>
        </span>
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
                ? `The call and ${count} call round(s), including alternate replies and their branches, will be removed from this chat and its context. This cannot be undone.`
                : `将删除这次通话的 ${count} 轮问答，包括其他回答版本及其分支，并同步移出上下文。删除后无法恢复。`
              : en
                ? 'Only this greeting will be removed. This cannot be undone.'
                : '仅删除这次问候，不影响其他消息。删除后无法恢复。'}
          </Modal>
        )}
      </div>
      <button type="button" aria-expanded={open} className={styles.toggle} onClick={toggle}>
        <span>{count ? (en ? count + ' rounds' : count + ' 轮对话') : en ? 'Greeting' : '仅问候'}</span>
        <span className={styles.toggleAction}>
          {open ? (en ? 'Collapse' : '收起') : en ? 'Expand' : '展开'}
          <span className={styles.chevron}><IconChevronDownOutline14 /></span>
        </span>
      </button>
    </div>
  )
}

export function CallEnd({ toggle }: { toggle: () => void }) {
  const en = useSettings((s) => s.locale) === 'en-US'
  return (
    <button type="button" className={styles.end} onClick={toggle}>
      <span className={styles.chevron}><IconChevronDownOutline14 /></span>
      {en ? 'Collapse call' : '收起通话'}
    </button>
  )
}
export function CallCue({ text }: { text: string }) {
  return <div className={styles.cue}>{text}</div>
}
