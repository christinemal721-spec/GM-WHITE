import { create } from 'zustand'
import { translate } from '../i18n/index.js'
import { request } from './api/client.js'
import { resolveApiBase, setModel, useSettings } from './settings.js'

type ModelListState = {
  ids: string[]
  loading: boolean
  error: string | null
  loadedKey: string
  load: (force?: boolean) => Promise<void>
}

const currentKey = () => {
  const settings = useSettings.getState()
  return `${resolveApiBase(settings)}|${settings.apiKey ?? ''}`
}

const asIds = (body: unknown): string[] => {
  const list: unknown[] = Array.isArray(body)
    ? body
    : body && typeof body === 'object'
      ? Array.isArray((body as { data?: unknown }).data)
        ? (body as { data: unknown[] }).data
        : Array.isArray((body as { models?: unknown }).models)
          ? (body as { models: unknown[] }).models
          : []
      : []
  const ids = list.flatMap((item) => {
    if (typeof item === 'string') {
      return item ? [item] : []
    }
    if (item && typeof item === 'object') {
      const entry = item as { id?: unknown; name?: unknown }
      if (typeof entry.id === 'string' && entry.id) {
        return [entry.id]
      }
      if (typeof entry.name === 'string' && entry.name) {
        return [entry.name]
      }
    }
    return []
  })
  return [...new Set(ids)]
}

/** 从当前 API 地址的 /models 获取模型列表；接口地址和 Key 变化后会按新配置重新获取 */
export const useModels = create<ModelListState>((set, get) => ({
  ids: [],
  loading: false,
  error: null,
  loadedKey: '',
  load: async (force = false) => {
    const settings = useSettings.getState()
    const apiKey = settings.apiKey
    if (!apiKey) {
      set({ ids: [], loading: false, error: null, loadedKey: '' })
      return
    }
    const key = currentKey()
    if (get().loading) {
      return
    }
    if (!force && get().loadedKey === key && get().ids.length > 0) {
      return
    }
    set({ loading: true, error: null })
    try {
      const response = await request(`${resolveApiBase(settings)}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
      })
      const ids = asIds(await response.json())
      if (ids.length === 0) {
        set({ ids, loading: false, error: translate('modelListEmpty'), loadedKey: key })
        return
      }
      set({ ids, loading: false, error: null, loadedKey: key })
      // 当前模型已不在这个接口的列表里时，先选第一个，至少能直接开始对话
      if (!ids.includes(useSettings.getState().model)) {
        setModel(ids[0])
      }
    } catch (error) {
      set({
        ids: [],
        loading: false,
        loadedKey: '',
        error: error instanceof Error ? error.message : translate('modelListLoadFailed'),
      })
    }
  },
}))
