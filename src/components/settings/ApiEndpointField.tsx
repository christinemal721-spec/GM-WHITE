import { useTranslate } from '../../i18n/index.js'
import {
  defaultApiBase,
  defaultModelId,
  setApiBaseUrl,
  setApiProvider,
  setModelFlash,
  setModelPro,
  useSettings,
  type ApiProvider,
} from '../../services/settings.js'
import { Select } from '../base/Select.js'
import styles from './Settings.module.css'

/** 接口类型、API 地址与 Pro / Flash 模型名；只保存在本机。 */
export const ApiEndpointField = () => {
  const t = useTranslate()
  const provider = useSettings((state) => state.apiProvider)
  const baseUrl = useSettings((state) => state.apiBaseUrl)
  const modelPro = useSettings((state) => state.modelPro)
  const modelFlash = useSettings((state) => state.modelFlash)

  return (
    <div className={styles.cell}>
      <div className={styles.apiKey}>
        <div className={styles.label}>{t('settingsApiProvider')}</div>
        <Select
          ariaLabel={t('settingsApiProvider')}
          value={provider}
          options={[
            { value: 'deepseek', label: t('settingsApiProviderDeepseek') },
            { value: 'openai', label: t('settingsApiProviderOpenai') },
          ]}
          onChange={(value) => setApiProvider(value as ApiProvider)}
        />
        <div className={styles.label}>{t('settingsApiBaseUrl')}</div>
        <div className={styles.apiKeyInput}>
          <input
            type="url"
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t('settingsApiBaseUrlPlaceholder', { url: defaultApiBase(provider) })}
            value={baseUrl}
            onChange={(event) => setApiBaseUrl(event.target.value)}
          />
        </div>
        <div className={styles.label}>{t('settingsModelPro')}</div>
        <div className={styles.apiKeyInput}>
          <input
            type="text"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t('settingsModelPlaceholder', { model: defaultModelId(provider, 'pro') })}
            value={modelPro}
            onChange={(event) => setModelPro(event.target.value)}
          />
        </div>
        <div className={styles.label}>{t('settingsModelFlash')}</div>
        <div className={styles.apiKeyInput}>
          <input
            type="text"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder={t('settingsModelPlaceholder', { model: defaultModelId(provider, 'flash') })}
            value={modelFlash}
            onChange={(event) => setModelFlash(event.target.value)}
          />
        </div>
        <div className={styles.description}>{t('settingsApiConfigNote')}</div>
      </div>
    </div>
  )
}
