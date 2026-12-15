import { useEffect } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useModels } from '../../services/models.js'
import {
  defaultApiBase,
  resolveApiBase,
  setApiBaseUrl,
  setModel,
  useSettings,
} from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Select } from '../base/Select.js'
import styles from './Settings.module.css'

/** API 地址 + 模型选择；模型列表从当前 API 地址的 /models 获取。 */
export const ApiEndpointField = () => {
  const t = useTranslate()
  const baseUrl = useSettings((state) => state.apiBaseUrl)
  const model = useSettings((state) => state.model)
  const apiKey = useSettings((state) => state.apiKey)
  const ids = useModels((state) => state.ids)
  const loading = useModels((state) => state.loading)
  const error = useModels((state) => state.error)

  useEffect(() => {
    if (apiKey) {
      void useModels.getState().load()
    }
  }, [apiKey])

  const options = (ids.includes(model) || !model ? ids : [model, ...ids]).map((id) => ({
    value: id,
    label: id,
  }))
  const currentBase = resolveApiBase(useSettings.getState())

  return (
    <div className={styles.cell}>
      <div className={styles.apiKey}>
        <div className={styles.label}>{t('settingsApiBaseUrl')}</div>
        <div className={styles.apiKeyInput}>
          <input
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t('settingsApiBaseUrlPlaceholder', { url: defaultApiBase() })}
            value={baseUrl}
            onChange={(event) => setApiBaseUrl(event.target.value)}
            onBlur={() => {
              if (apiKey) {
                void useModels.getState().load(true)
              }
            }}
          />
        </div>
        <div className={styles.label}>{t('settingsModel')}</div>
        <div className={styles.modelRow}>
          <Select
            ariaLabel={t('settingsModel')}
            className={styles.modelSelect}
            value={model}
            options={options}
            placeholder={t('settingsModelPlaceholder')}
            onChange={setModel}
            onOpen={() => void useModels.getState().load()}
          />
          <Button
            variant="outlined"
            size="m"
            disabled={loading || !apiKey}
            onClick={() => void useModels.getState().load(true)}
          >
            {loading ? t('settingsModelRefreshLoading') : t('settingsModelRefresh')}
          </Button>
        </div>
        <div className={styles.description}>
          {error ? error : t('settingsModelNote', { url: `${currentBase}/models` })}
        </div>
      </div>
    </div>
  )
}
