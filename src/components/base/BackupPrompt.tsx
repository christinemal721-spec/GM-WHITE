import { useRef } from 'react'
import { useExitGhost } from '../../utils/exitGhost.js'
import { useTranslate } from '../../i18n/index.js'
import { confirmBackupDownload, dismissBackupPrompt, saveLatestBackup, useAutoBackup } from '../../services/autoBackup.js'
import styles from './BackupPrompt.module.css'

/** 自动备份完成、需要用户点一下才能存到文件 / 重新授权时的轻提示，不挡输入，可关闭 */
export const BackupPrompt = () => {
  const t = useTranslate()
  const prompt = useAutoBackup((state) => state.prompt)
  const ref = useRef<HTMLDivElement>(null)
  useExitGhost(ref, Boolean(prompt))
  if (!prompt) {
    return null
  }
  const message = {
    save: 'backupReady', permission: 'backupNeedPermission', sharing: 'backupSharing',
    waiting: 'backupWaiting', cancelled: 'backupCancelled', failed: 'backupSaveFailed',
    download: 'backupCheckDownload', downloadFailed: 'backupDownloadFailed', missing: 'backupNotReady',
  } as const
  const retry = ['waiting', 'cancelled', 'failed', 'downloadFailed'].includes(prompt)
  return (
    <div ref={ref} data-motion="toast" className={styles.prompt} role="status">
      <div>
        <span className={styles.text}>{t(message[prompt])}</span>
        {retry || prompt === 'download' ? (
          <div>
            {prompt === 'download' ? (
              <button type="button" className={styles.action} onClick={confirmBackupDownload}>
                {t('backupConfirmed')}
              </button>
            ) : null}
            <button type="button" className={styles.action} onClick={() => void saveLatestBackup()}>
              {t('retry')}
            </button>
            <button type="button" className={styles.action} onClick={() => void saveLatestBackup(true)}>
              {t('backupDownload')}
            </button>
          </div>
        ) : null}
      </div>
      {prompt === 'save' || prompt === 'permission' ? (
        <button type="button" className={styles.action} onClick={() => void saveLatestBackup()}>
          {t(prompt === 'permission' ? 'backupAuthorize' : 'backupSaveToFiles')}
        </button>
      ) : null}
      <button
        type="button"
        className={styles.close}
        aria-label={t('close')}
        onClick={dismissBackupPrompt}
      >
        ×
      </button>
    </div>
  )
}
