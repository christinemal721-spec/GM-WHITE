import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { useTranslate } from '../../i18n/index.js'
import {
  IconCheckOutline16,
  IconChevronDownOutline14,
  IconChevronRightOutline14,
} from '../base/icons.js'
import { useModels } from '../../services/models.js'
import { groupModels, modelDisplayName } from '../../services/modelGroups.js'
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
import { showToast } from '../base/toastState.js'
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
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set())
  // 先选中候选模型，按「确定」后才真正保存
  const [draftModel, setDraftModel] = useState(model)

  useEffect(() => {
    if (apiKey && (source !== 'custom' || baseUrl.trim())) {
      void useModels.getState().load()
    }
  }, [apiKey, source])

  useEffect(() => {
    setDraftModel(model)
  }, [model])

  useEffect(() => {
    if (!model) {
      return
    }
    const group = groupModels([model])[0]
    if (group) {
      setOpenGroups((prev) => (prev.has(group.key) ? prev : new Set(prev).add(group.key)))
    }
  }, [model])

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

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
        <div className={styles.modelRow}>
          <div className={styles.label}>{t('settingsModel')}</div>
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
            {groups.map((group) => {
              const open = openGroups.has(group.key)
              return (
                <div key={group.key} className={styles.modelGroup}>
                  <button
                    type="button"
                    className={styles.modelGroupHead}
                    aria-expanded={open}
                    onClick={() => toggleGroup(group.key)}
                  >
                    <span className={styles.modelGroupName}>{group.label}</span>
                    <span className={styles.modelGroupMeta}>
                      <span className={styles.modelGroupCount}>{group.models.length}</span>
                      {open ? (
                        <IconChevronDownOutline14 />
                      ) : (
                        <IconChevronRightOutline14 />
                      )}
                    </span>
                  </button>
                  {open ? (
                    <div className={styles.modelGroupList}>
                      {group.models.map((entry) => (
                        <button
                          key={entry.id}
                          type="button"
                          className={clsx(
                            styles.modelChoice,
                            draftModel === entry.id && styles.modelChoiceActive
                          )}
                          onClick={() => setDraftModel(entry.id)}
                        >
                          <span className={styles.modelChoiceName}>{entry.name}</span>
                          {entry.pro ? <span className={styles.modelPro}>Pro</span> : null}
                          {draftModel === entry.id ? <IconCheckOutline16 /> : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        ) : (
          <div className={styles.description}>
            {loading ? t('settingsModelRefreshLoading') : t('settingsModelPlaceholder')}
          </div>
        )}
        {groups.length > 0 ? (
          <div className={styles.modelActions}>
            <span className={styles.modelSelected} title={draftModel}>
              {modelDisplayName(draftModel)}
            </span>
            <Button
              disabled={!draftModel || draftModel === model}
              onClick={() => {
                setModel(draftModel)
                showToast(t('modelSaved'))
              }}
            >
              {t('confirm')}
            </Button>
          </div>
        ) : null}
        <div className={styles.description}>
          {error ? error : t('settingsModelNote', { url: `${currentBase}/models` })}
        </div>
      </div>
    </div>
  )
}
