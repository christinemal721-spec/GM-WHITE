export type ModelEntry = { id: string; name: string }
export type ModelGroup = { key: string; label: string; models: ModelEntry[] }

const GROUP_LABELS: Record<string, string> = {
  'deepseek-ai': 'DeepSeek',
  deepseek: 'DeepSeek',
  qwen: 'Qwen',
  'meta-llama': 'Meta',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  moonshotai: 'Moonshot',
  mistralai: 'Mistral',
  microsoft: 'Microsoft',
  nvidia: 'NVIDIA',
  thudm: 'THUDM',
  'zai-org': 'Z.ai',
  internlm: 'InternLM',
  baichuan: 'Baichuan',
  '01-ai': 'Yi',
  tencent: 'Tencent',
  'stepfun-ai': 'StepFun',
}

/** 模型名里 `提供商/模型` 的展示名；没有前缀时原样返回 */
export const modelDisplayName = (id: string): string => {
  const slash = id.indexOf('/')
  return slash > 0 ? id.slice(slash + 1) : id
}

const prefixOf = (id: string): string => {
  const slash = id.indexOf('/')
  return slash > 0 ? id.slice(0, slash) : ''
}

const groupKey = (id: string): string => {
  const prefix = prefixOf(id)
  if (prefix) {
    return prefix
  }
  return /^deepseek/i.test(id) ? 'deepseek-ai' : ''
}

/** 把模型列表按提供商分组；DeepSeek 排在最前，其余按名称排 */
export const groupModels = (ids: readonly string[]): ModelGroup[] => {
  const map = new Map<string, ModelEntry[]>()
  for (const id of ids) {
    const key = groupKey(id)
    const list = map.get(key) ?? []
    list.push({ id, name: modelDisplayName(id) })
    map.set(key, list)
  }
  const groups = [...map.entries()].map(([key, models]) => ({
    key: key || 'other',
    label: key ? (GROUP_LABELS[key.toLowerCase()] ?? key) : '其他',
    models,
  }))
  const rank = (group: ModelGroup) =>
    group.key === 'deepseek-ai' || group.key === 'deepseek' ? 0 : 1
  return groups.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label))
}
