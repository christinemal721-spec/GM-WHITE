import { useEffect, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useModels } from '../../services/models.js'
import { isRecommendedModel, modelDisplayName } from '../../services/modelGroups.js'
import {
  resolveApiBase,
  setApiBaseUrl,
  setApiSource,
  useSettings,
  type ApiSource,
} from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Select } from '../base/Select.js'
import { ModelPicker } from './ModelPicker.js'
import styles from './Settings.module.css'

/** API 来源 + 当前模型；模型列表放在独立的选择面板里。 */
export const ApiEndpointField = () => {
  const t = useTranslate()
  const source = useSettings((state) => state.apiSource)
  const baseUrl = useSettings((state) => state.apiBaseUrl)
  const apiKey = useSettings((state) => state.apiKey)
  const model = useSettings((state) => state.model)
  const [pickerOpen, setPickerOpen] = useState(false)

  useEffect(() => {
    if (source !== 'deepseek' && apiKey && (source !== 'custom' || baseUrl.trim())) {
      void useModels.getState().load()
    }
  }, [apiKey, source])

  const currentBase = resolveApiBase(useSettings.getState())

  return (
    <div className={styles.cell}>
      <div className={styles.apiKey}>
        <div className={styles.label}>{t('settingsApiSource')}</div>
        <Select
          ariaLabel={t('settingsApiSource')}
          value={source}
          options={[
            { value: 'deepseek', label: t('settingsApiSourceDeepseek') },
            { value: 'siliconflow', label: t('settingsApiSourceSiliconflow') },
            { value: 'custom', label: t('settingsApiSourceCustom') },
          ]}
          onChange={(value) => setApiSource(value as ApiSource)}
        />
        {source === 'custom' ? (
          <>
            <div className={styles.label}>{t('settingsApiBaseUrl')}</div>
            <div className={styles.apiKeyInput}>
              <input
                type="url"
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={t('settingsApiBaseUrlPlaceholder')}
                value={baseUrl}
                onChange={(event) => setApiBaseUrl(event.target.value)}
                onBlur={() => {
                  if (apiKey && baseUrl.trim()) {
                    void useModels.getState().load(true)
                  }
                }}
              />
            </div>
          </>
        ) : (
          <div className={styles.description}>
            {t('settingsApiSourceAddress', { url: currentBase })}
          </div>
        )}
        {source === 'deepseek' ? (
          <div className={styles.description}>
            {t('settingsDeepseekFixedModel', { model: modelDisplayName(model) })}
          </div>
        ) : (
          <>
            <div className={styles.modelRow}>
              <div className={styles.label}>{t('settingsModel')}</div>
              <Button variant="outlined" size="m" onClick={() => setPickerOpen(true)}>
                {t('settingsModelChange')}
              </Button>
            </div>
            <div className={styles.currentModel}>
              <span className={styles.currentModelName} title={modelDisplayName(model)}>
                {modelDisplayName(model)}
              </span>
              {isRecommendedModel(model) ? (
                <span className={styles.modelRecommended}>{t('modelRecommended')}</span>
              ) : null}
            </div>
            {pickerOpen ? <ModelPicker onClose={() => setPickerOpen(false)} /> : null}
          </>
        )}
      </div>
    </div>
  )
}
