import clsx from 'clsx'
import { useEffect } from 'react'
import { useTranslate } from '../../i18n/index.js'
import { useModels } from '../../services/models.js'
import { groupModels } from '../../services/modelGroups.js'
import {
  resolveApiBase,
  setApiBaseUrl,
  setApiSource,
  setModel,
  useSettings,
  type ApiSource,
} from '../../services/settings.js'
import { Button } from '../base/Button.js'
import { Select } from '../base/Select.js'
import styles from './Settings.module.css'

/** API 来源 + 模型列表；DeepSeek / 硅基流动预设地址，其他可自行填写。 */
export const ApiEndpointField = () => {
  const t = useTranslate()
  const source = useSettings((state) => state.apiSource)
  const baseUrl = useSettings((state) => state.apiBaseUrl)
  const apiKey = useSettings((state) => state.apiKey)
  const model = useSettings((state) => state.model)
  const ids = useModels((state) => state.ids)
  const loading = useModels((state) => state.loading)
  const error = useModels((state) => state.error)

  useEffect(() => {
    if (apiKey && (source !== 'custom' || baseUrl.trim())) {
      void useModels.getState().load()
    }
  }, [apiKey, source])

  const groups = groupModels(ids)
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
        <div className={styles.label}>{t('settingsModel')}</div>
        <div className={styles.modelRow}>
          <Button
            variant="outlined"
            size="m"
            disabled={loading || !apiKey}
            onClick={() => void useModels.getState().load(true)}
          >
            {loading ? t('settingsModelRefreshLoading') : t('settingsModelRefresh')}
          </Button>
        </div>
        {groups.length > 0 ? (
          <div className={styles.modelGroups}>
            {groups.map((group) => (
              <div key={group.key} className={styles.modelGroup}>
                <div className={styles.modelGroupHead}>
                  <span>{group.label}</span>
                  <span className={styles.modelGroupCount}>{group.models.length}</span>
                </div>
                <div className={styles.modelGroupList}>
                  {group.models.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      className={clsx(
                        styles.modelChoice,
                        model === entry.id && styles.modelChoiceActive
                      )}
                      onClick={() => setModel(entry.id)}
                    >
                      {entry.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.description}>
            {loading ? t('settingsModelRefreshLoading') : t('settingsModelPlaceholder')}
          </div>
        )}
        <div className={styles.description}>
          {error ? error : t('settingsModelNote', { url: `${currentBase}/models` })}
        </div>
      </div>
    </div>
  )
}
