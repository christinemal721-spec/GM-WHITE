import { callRows } from '../../services/chat/callRecord.js'
import type { CallRecord, Message } from '../../services/chat/types.js'
import { useSettings } from '../../services/settings.js'
import styles from './CallCard.module.css'

export function CallCard({ call, visible }: { call: CallRecord; visible: Map<string, Message> }) {
  const en = useSettings((s) => s.locale) === 'en-US'
  const rows = callRows(call, visible)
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
      </div>
      <div>{call.summary || fallback}</div>
      <details>
        <summary>
          <span>{en ? 'View full conversation' : '查看完整对话'}</span>
          <span>{en ? 'Collapse' : '收起完整对话'}</span>
        </summary>
        {rows.map(
          (row, i) =>
            row && (
              <div key={i} className={styles.row} data-role={row.role}>
                <strong>{row.role === 'user' ? (en ? 'You' : '我') : 'WHITE'}</strong>
                {row.text || (en ? 'No response' : '未收到回复')}
              </div>
            )
        )}
      </details>
    </div>
  )
}
