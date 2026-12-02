import { create } from 'zustand'
import type { TtsVoice } from './api/speech.js'
import { normalizeLocation, type UserLocation } from './location.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 正文字体大小 */
export type FontSize = 'xsmall' | 'small' | 'standard' | 'large' | 'xlarge'

const FONT_SIZES: FontSize[] = ['xsmall', 'small', 'standard', 'large', 'xlarge']

/** 本机设置，存 localStorage：API Key、语言、主题、位置、朗读音色、深度思考与智能搜索开关、侧边栏收起状态 */
type Settings = {
  apiKey: string | null
  locale: Locale
  themePreference: ThemePreference
  location: UserLocation | null
  ttsVoice: TtsVoice
  fontSize: FontSize
  soundEffects: boolean
  autoCollapseThinking: boolean
  autoCompact: boolean
  autoBackup: boolean
  thinking: boolean
  search: boolean
  siderCollapsed: boolean
  /** 对话所用的 Gemini 模型 id */
  model: string
  /** 上次从接口拉到的可用模型，供设置页离线展示 */
  models: { id: string; label: string }[]
}

const KEYS = {
  apiKey: 'gm-white:api-key',
  locale: 'gm-white:locale',
  location: 'gm-white:location',
  themePreference: 'gm-white:theme-preference',
  ttsVoice: 'gm-white:tts-voice',
  fontSize: 'gm-white:font-size',
  soundEffects: 'gm-white:sound-effects',
  autoCollapseThinking: 'gm-white:auto-collapse-thinking',
  autoCompact: 'gm-white:auto-compact',
  autoBackup: 'gm-white:auto-backup',
  thinking: 'gm-white:thinking',
  search: 'gm-white:search',
  siderCollapsed: 'gm-white:sider-collapsed',
  model: 'gm-white:model',
  models: 'gm-white:models',
} as const

const read = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

const write = (key: string, value: string | null) => {
  try {
    if (value === null) {
      localStorage.removeItem(key)
    } else {
      localStorage.setItem(key, value)
    }
  } catch {
    // 存储不可用时只在内存中生效
  }
}

/** 位置选择模式跟随浏览器语言，与应用内选择的界面语言无关。 */
export const isChineseBrowser = (): boolean =>
  (typeof navigator === 'undefined' ? 'zh' : navigator.language).toLowerCase().startsWith('zh')

const initialLocale = (): Locale => {
  const saved = read(KEYS.locale)
  if (saved === 'zh-CN' || saved === 'en-US') {
    return saved
  }
  return isChineseBrowser() ? 'zh-CN' : 'en-US'
}

const initialLocation = (): UserLocation | null => {
  try {
    const location = normalizeLocation(JSON.parse(read(KEYS.location) ?? 'null'))
    if (!location) {
      return null
    }
    return isChineseBrowser()
      ? location.region === 'CN' && location.province
        ? location
        : null
      : { region: location.region }
  } catch {
    return null
  }
}

/** 未保存过时跟随系统 */
const initialThemePreference = (): ThemePreference => {
  const saved = read(KEYS.themePreference)
  return saved === 'light' || saved === 'dark' ? saved : 'system'
}

/** 未保存过时默认用 tide（暗潮）；手动选过海星的保持不变 */
const initialTtsVoice = (): TtsVoice => (read(KEYS.ttsVoice) === 'stella' ? 'stella' : 'tide')

const initialFontSize = (): FontSize => {
  const saved = read(KEYS.fontSize)
  return FONT_SIZES.includes(saved as FontSize) ? (saved as FontSize) : 'standard'
}

/** 还没拉到模型列表时的默认模型：Google 维护的「最新 Flash」别名 */
export const DEFAULT_MODEL = 'gemini-flash-latest'
const readModels = (): { id: string; label: string }[] => {
  try {
    const list = JSON.parse(read(KEYS.models) ?? '[]') as unknown
    return Array.isArray(list) ? (list as { id: string; label: string }[]) : []
  } catch {
    return []
  }
}
export const useSettings = create<Settings>(() => ({
  apiKey: read(KEYS.apiKey),
  locale: initialLocale(),
  location: initialLocation(),
  themePreference: initialThemePreference(),
  ttsVoice: initialTtsVoice(),
  fontSize: initialFontSize(),
  // 未设置过时默认开启
  soundEffects: read(KEYS.soundEffects) !== 'false',
  // 未设置过时默认关闭
  autoCollapseThinking: read(KEYS.autoCollapseThinking) === 'true',
  autoCompact: read(KEYS.autoCompact) === 'true',
  autoBackup: read(KEYS.autoBackup) === 'true',
  thinking: read(KEYS.thinking) === 'true',
  search: read(KEYS.search) === 'true',
  siderCollapsed: read(KEYS.siderCollapsed) === 'true',
  model: read(KEYS.model) || DEFAULT_MODEL,
  models: readModels(),
}))

export const setModel = (model: string) => {
  write(KEYS.model, model)
  useSettings.setState({ model })
}
export const setModels = (models: { id: string; label: string }[]) => {
  write(KEYS.models, JSON.stringify(models))
  useSettings.setState({ models })
}

export const setLocale = (locale: Locale) => {
  write(KEYS.locale, locale)
  useSettings.setState({ locale })
}

export const setLocation = (value: UserLocation | null) => {
  const location = normalizeLocation(value)
  write(KEYS.location, location ? JSON.stringify(location) : null)
  useSettings.setState({ location })
}

export const setThemePreference = (themePreference: ThemePreference) => {
  write(KEYS.themePreference, themePreference)
  useSettings.setState({ themePreference })
}

export const setTtsVoice = (ttsVoice: TtsVoice) => {
  write(KEYS.ttsVoice, ttsVoice)
  useSettings.setState({ ttsVoice })
}

export const setFontSize = (fontSize: FontSize) => {
  write(KEYS.fontSize, fontSize)
  useSettings.setState({ fontSize })
}

export const setSoundEffects = (soundEffects: boolean) => {
  write(KEYS.soundEffects, String(soundEffects))
  useSettings.setState({ soundEffects })
}

export const setAutoCompact = (autoCompact: boolean) => {
  write(KEYS.autoCompact, String(autoCompact))
  useSettings.setState({ autoCompact })
}

export const setAutoBackup = (autoBackup: boolean) => {
  write(KEYS.autoBackup, String(autoBackup))
  useSettings.setState({ autoBackup })
}

export const setAutoCollapseThinking = (autoCollapseThinking: boolean) => {
  write(KEYS.autoCollapseThinking, String(autoCollapseThinking))
  useSettings.setState({ autoCollapseThinking })
}

export const setApiKey = (apiKey: string | null) => {
  write(KEYS.apiKey, apiKey)
  useSettings.setState({ apiKey })
}

export const setThinking = (thinking: boolean) => {
  write(KEYS.thinking, String(thinking))
  useSettings.setState({ thinking })
}

export const setSearch = (search: boolean) => {
  write(KEYS.search, String(search))
  useSettings.setState({ search })
}

export const setSiderCollapsed = (siderCollapsed: boolean) => {
  write(KEYS.siderCollapsed, String(siderCollapsed))
  useSettings.setState({ siderCollapsed })
}
