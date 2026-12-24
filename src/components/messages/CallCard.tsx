import { useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { deleteCall } from '../../services/chat/store.js'
import { Button } from '../base/Button.js'
import { Modal } from '../base/Modal.js'
import { IconTrashOutline16 } from '../base/icons.js'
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
                ? `The call and ${count} call round(s), including alternate replies and their branches, will be removed from this chat and its context. This cannot be undone.`
                : `将删除这次通话的 ${count} 轮问答，包括其他回答版本及其分支，并同步移出上下文。删除后无法恢复。`
              : en
                ? 'Only this greeting will be removed. This cannot be undone.'
                : '仅删除这次问候，不影响其他消息。删除后无法恢复。'}
          </Modal>
        )}
      </div>
      <button type="button" aria-expanded={open} className={styles.toggle} onClick={toggle}>
        {count ? (en ? count + ' rounds' : count + ' 轮对话') : en ? 'Greeting' : '仅问候'}
        <span>{open ? (en ? 'Collapse' : '收起') : en ? 'Expand' : '展开'}</span>
      </button>
    </div>
  )
}

export function CallEnd({ toggle }: { toggle: () => void }) {
  const en = useSettings((s) => s.locale) === 'en-US'
  return (
    <button type="button" className={styles.end} onClick={toggle}>
      {en ? 'Collapse call' : '收起通话'} ⌃
    </button>
  )
}
export function CallCue({ text }: { text: string }) {
  return <div className={styles.cue}>{text}</div>
}
