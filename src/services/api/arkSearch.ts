import type { TextCitation } from './types.js'

// 方舟模型能力表（豆包搜索 Custom 版、Chat API，2026-12-26）。
// https://docs.volcengine.com/docs/ark/model-list?lang=zh
const SEARCH_MODELS = new Set([
  'doubao-seed-evolving',
  'doubao-seed-2-2-turbo-261215',
  'coze-2-2-turbo-261215',
  'doubao-seed-2-1-pro-260915',
  'doubao-seed-2-1-lite-260915',
  'doubao-seed-2-1-pro-260628',
  'doubao-seed-2-1-turbo-260628',
  'doubao-seed-2-0-lite-260428',
  'doubao-seed-2-0-mini-260428',
  'doubao-seed-2-0-pro-260215',
  'doubao-seed-character-260628',
  'doubao-seed-character-251128',
  'glm-5-4-261123',
  'glm-5-3-flash-260828',
  'glm-5-2-260617',
  'kimi-k3-1-pro-261024',
  'deepseek-v4-1-flash-261214',
  'deepseek-v4-1-flash-economy-261214',
  'deepseek-v4-1-flash-261017',
  'deepseek-v4-1-flash-260910',
  'deepseek-v4-1-flash-economy-261017',
  'deepseek-v4-pro-ga-260813',
  'deepseek-v4-flash-ga-260731',
])

const normalizedModel = (model: string) => model.trim().toLowerCase()
export const isArkSearchEndpoint = (model: string) => /^ep-[a-z0-9-]+$/.test(normalizedModel(model))

// 接入点 ID 无法在客户端推断其底层模型；显式启用时由方舟校验能力与开通状态。
export const canArkSearch = (model: string) =>
  SEARCH_MODELS.has(normalizedModel(model)) || isArkSearchEndpoint(model)

// 这些模型在 finish_reason chunk 中默认返回用量，不用 stream_options 控制。
// 对不透明接入点也不主动传额外的流式选项。
const DEFAULT_USAGE_MODELS = new Set([
  'doubao-seed-2-2-turbo-261215',
  'coze-2-2-turbo-261215',
  'deepseek-v4-1-flash-261017',
  'deepseek-v4-1-flash-261214',
  'deepseek-v4-1-flash-economy-261017',
  'deepseek-v4-1-flash-economy-261214',
])
export const arkSearchFields = (model: string, enabled: boolean): Record<string, unknown> =>
  enabled && canArkSearch(model)
    ? {
        web_search_options: {},
        ...(!isArkSearchEndpoint(model) && !DEFAULT_USAGE_MODELS.has(normalizedModel(model))
          ? { stream_options: { include_usage: true } }
          : {}),
      }
    : {}

// Chat API 返回的是整轮回答的来源，没有逐句位置。不伪造搜索词、摘要或引用位置。
export const collectArkCitations = (annotations: unknown, into: Map<string, TextCitation>) => {
  if (!Array.isArray(annotations)) return
  for (const entry of annotations) {
    if (!entry || typeof entry !== 'object' || entry.type !== 'url_citation') continue
    const data = entry.url_citation
    if (!data || typeof data !== 'object' || typeof data.url !== 'string') continue
    const url = data.url.trim()
    try {
      if (!['https:', 'http:'].includes(new URL(url).protocol)) continue
    } catch {
      continue
    }
    const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null
    const existing = into.get(url)
    if (!existing || (!existing.title && title)) {
      into.set(url, {
        type: 'web_search_result_location',
        url,
        title,
        cited_text: '',
        encrypted_index: '',
      })
    }
  }
}

export const arkSearchCount = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined
