import { listModels, type GeminiModel } from './api/client.js'
import { DEFAULT_MODEL, setModel, setModels, useSettings } from './settings.js'

/** 版本号越新、越稳定越靠前：稳定版 Flash 优先作为默认模型 */
const score = (id: string) => {
  const version = Number(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0)
  const flash = /flash/.test(id) && !/lite/.test(id) ? 1 : 0
  const stable = /preview|exp|latest/.test(id) ? 0 : 1
  return version * 10 + flash * 3 + stable * 2
}

export const pickDefaultModel = (models: GeminiModel[]): string | null =>
  [...models].sort((a, b) => score(b.id) - score(a.id))[0]?.id ?? null

/**
 * 拉取可用模型并缓存；当前选的还是默认别名或已不在列表里时，换成列表里最新的稳定 Flash。
 * 失败时静默保持原样（网络不通等由发送时的报错提示）。
 */
export const syncModels = async (apiKey: string): Promise<GeminiModel[] | null> => {
  try {
    const models = await listModels(apiKey)
    if (!models.length) {
      return models
    }
    setModels(models)
    const current = useSettings.getState().model
    if (current === DEFAULT_MODEL || !models.some((item) => item.id === current)) {
      const next = pickDefaultModel(models)
      if (next) {
        setModel(next)
      }
    }
    return models
  } catch {
    return null
  }
}
