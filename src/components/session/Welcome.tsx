import { useEffect, useState } from 'react'
import { useIsMobile, useNoPageBounce } from '../../app/viewport.js'
import { useTranslate } from '../../i18n/index.js'

import { Signature } from '../base/Signature.js'
import { ChatInput } from '../chatInput/ChatInput.js'
import { MobileHeader } from './MobileHeader.js'
import styles from './Welcome.module.css'

const greetingKey = 'gmwhite:last-greeting'
let lastWasTide = false

/** 新对话：签名 + 问候 + 输入框。桌面端居中；移动端输入框吸底 */
export const Welcome = () => {
  const t = useTranslate()
  const isMobile = useIsMobile()
  const isNarrow = typeof window !== 'undefined' && window.innerWidth < 440
  const ref = useNoPageBounce<HTMLDivElement>(isMobile)
  const [tide] = useState(() => {
    try { return localStorage.getItem(greetingKey) !== 'tide' }
    catch { return !lastWasTide }
  })
  useEffect(() => {
    lastWasTide = tide
    try { localStorage.setItem(greetingKey, tide ? 'tide' : 'back') } catch { /* memory only */ }
  }, [tide])
  const greeting = t(tide ? 'whiteFirstMeet' : 'whiteReturned')

  return (
    <div ref={ref} data-ocean-home="" className={styles.container}>
      {isMobile ? <MobileHeader /> : null}
      <div className={styles.welcome}>
        <div className={styles.hero}>
          <Signature
            className={styles.signature}
            width={isNarrow ? 140 : 168}
            motion="still"
            glow={false}
            splashTarget
            alt={t('whiteSignatureAlt')}
          />
          <div className={styles.greeting}>{greeting}</div>
        </div>
        <ChatInput sessionId={null} />
        {isMobile ? <div className={styles.caveat}>{t('contentCaveat')}</div> : null}
      </div>
    </div>
  )
}
