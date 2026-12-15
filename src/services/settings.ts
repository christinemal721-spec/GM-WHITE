import { create } from 'zustand'
import type { ChatModel } from './api/types.js'
import type { TtsVoice } from './api/speech.js'
import { normalizeLocation, type UserLocation } from './location.js'

export type Locale = 'zh-CN' | 'en-US'

/** 主题偏好；默认跟随系统 */
export type ThemePreference = 'light' | 'dark' | 'system'

/** 正文字体大小 */
export type FontSize = 'xsmall' | 'small' | 'standard' | 'large' | 'xlarge'

export type ApiProvider = 'deepseek' | 'openai'
export type ModelSlot = 'pro' | 'flash'

const FONT_SIZES: FontSize[] = ['xsmall', 'small', 'standard', 'large', 'xlarge']

const DEFAULT_API_BASE: Record<ApiProvider, string> = {
  deepseek: __API_ORIGIN__,
  openai: 'https://api.openai.com/v1',
}

const DEFAULT_MODELS: Record<ApiProvider, Record<ModelSlot, string>> = {
  deepseek: { pro: 'deepseek-v4-pro', flash: 'deepseek-flash' },
  openai: { pro: 'gpt-4o', flash: 'gpt-4o-mini' },
}

export const defaultApiBase = (provider: ApiProvider) => DEFAULT_API_BASE[provider]
export const defaultModelId = (provider: ApiProvider, slot: ModelSlot) =>
  DEFAULT_MODELS[provider][slot]

/** 本机设置，存 localStorage：API Key、接口类型、语言、主题、位置、朗读音色、深度思考与智能搜索开关、侧边栏收起状态 */
type Settings = {
  apiKey: string | null
  apiProvider: ApiProvider
  /** 自定义 API 地址；留空使用当前接口类型的默认地址 */
  apiBaseUrl: string
  /** 自定义模型名；留空使用当前接口类型的默认模型 */
  modelPro: string
  modelFlash: string
  /** 当前选择的模型档位 */
  modelSlot: ModelSlot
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
}

const KEYS = {
  apiKey: 'gmwhite:api-key',
  apiProvider: 'gmwhite:api-provider',
  apiBaseUrl: 'gmwhite:api-base-url',
  modelPro: 'gmwhite:model-pro',
  modelFlash: 'gmwhite:model-flash',
  modelSlot: 'gmwhite:model-slot',
  locale: 'gmwhite:locale',
  location: 'gmwhite:location',
  themePreference: 'gmwhite:theme-preference',
  ttsVoice: 'gmwhite:tts-voice',
  fontSize: 'gmwhite:font-size',
  soundEffects: 'gmwhite:sound-effects',
  autoCollapseThinking: 'gmwhite:auto-collapse-thinking',
  autoCompact: 'gmwhite:auto-compact',
  autoBackup: 'gmwhite:auto-backup',
  thinking: 'gmwhite:thinking',
  search: 'gmwhite:search',
  siderCollapsed: 'gmwhite:sider-collapsed',
} as const

/** 旧版存的是模型 id；读一次迁移成档位 */
const LEGACY_MODEL_KEY = 'gmwhite:model'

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

const initialProvider = (): ApiProvider => (read(KEYS.apiProvider) === 'openai' ? 'openai' : 'deepseek')

const initialModelSlot = (): ModelSlot => {
  const saved = read(KEYS.modelSlot)
  if (saved === 'pro' || saved === 'flash') {
    return saved
  }
  return read(LEGACY_MODEL_KEY) === 'deepseek-v4-pro' ? 'pro' : 'flash'
}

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

export const useSettings = create<Settings>(() => ({
  apiKey: read(KEYS.apiKey),
  apiProvider: initialProvider(),
  apiBaseUrl: read(KEYS.apiBaseUrl) ?? '',
  modelPro: read(KEYS.modelPro) ?? '',
  modelFlash: read(KEYS.modelFlash) ?? '',
  modelSlot: initialModelSlot(),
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
}))

/** 当前生效的 API 地址（去掉末尾斜杠） */
export const resolveApiBase = (
  state: Pick<Settings, 'apiProvider' | 'apiBaseUrl'> = useSettings.getState()
): string => state.apiBaseUrl.trim().replace(/\/+$/, '') || DEFAULT_API_BASE[state.apiProvider]

/** 某个档位实际使用的模型名 */
export const resolveModelId = (
  slot: ModelSlot,
  state: Pick<Settings, 'apiProvider' | 'modelPro' | 'modelFlash'> = useSettings.getState()
): ChatModel =>
  (slot === 'pro' ? state.modelPro : state.modelFlash).trim() || DEFAULT_MODELS[state.apiProvider][slot]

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

export const setApiProvider = (apiProvider: ApiProvider) => {
  write(KEYS.apiProvider, apiProvider)
  useSettings.setState({ apiProvider })
}

export const setApiBaseUrl = (apiBaseUrl: string) => {
  write(KEYS.apiBaseUrl, apiBaseUrl)
  useSettings.setState({ apiBaseUrl })
}

export const setModelPro = (modelPro: string) => {
  write(KEYS.modelPro, modelPro)
  useSettings.setState({ modelPro })
}

export const setModelFlash = (modelFlash: string) => {
  write(KEYS.modelFlash, modelFlash)
  useSettings.setState({ modelFlash })
}

export const setModelSlot = (modelSlot: ModelSlot) => {
  write(KEYS.modelSlot, modelSlot)
  useSettings.setState({ modelSlot })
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
