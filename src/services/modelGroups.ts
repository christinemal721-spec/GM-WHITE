export type ModelEntry = { id: string; name: string; pro: boolean }
export type ModelGroup = { key: string; label: string; models: ModelEntry[] }

/** 厂商内部 key → 展示名 */
const GROUP_LABELS: Record<string, string> = {
  deepseek: 'DeepSeek',
  kimi: 'Kimi',
  qwen: 'Qwen',
  baai: 'BAAI',
  meta: 'Meta',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  google: 'Google',
  mistral: 'Mistral',
  microsoft: 'Microsoft',
  nvidia: 'NVIDIA',
  thudm: 'THUDM',
  zai: 'Z.ai',
  internlm: 'InternLM',
  baichuan: 'Baichuan',
  yi: 'Yi',
  tencent: 'Tencent',
  stepfun: 'StepFun',
}

/** 模型 ID 里的厂商前缀 → 规范厂商 key */
const VENDOR_ALIASES: Record<string, string> = {
  'deepseek-ai': 'deepseek',
  deepseek: 'deepseek',
  moonshotai: 'kimi',
  moonshot: 'kimi',
  kimi: 'kimi',
  qwen: 'qwen',
  baai: 'baai',
  'meta-llama': 'meta',
  meta: 'meta',
  openai: 'openai',
  anthropic: 'anthropic',
  google: 'google',
  mistralai: 'mistral',
  mistral: 'mistral',
  microsoft: 'microsoft',
  nvidia: 'nvidia',
  thudm: 'thudm',
  'zai-org': 'zai',
  zai: 'zai',
  internlm: 'internlm',
  baichuan: 'baichuan',
  '01-ai': 'yi',
  tencent: 'tencent',
  'stepfun-ai': 'stepfun',
  stepfun: 'stepfun',
}

/** 厂商展示顺序：DeepSeek、Kimi、Qwen 放最前 */
const GROUP_ORDER = ['deepseek', 'kimi', 'qwen']

type ParsedModel = { vendor: string; name: string; pro: boolean }

/** 解析模型 ID：去掉 Pro/ 这种档位前缀，再拆出厂商和模型名 */
const parseModelId = (id: string): ParsedModel => {
  let rest = id
  let pro = false
  const firstSlash = rest.indexOf('/')
  if (firstSlash > 0 && /^pro$/i.test(rest.slice(0, firstSlash))) {
    pro = true
    rest = rest.slice(firstSlash + 1)
  }
  const slash = rest.indexOf('/')
  if (slash > 0) {
    return { vendor: rest.slice(0, slash), name: rest.slice(slash + 1), pro }
  }
  return { vendor: '', name: rest, pro }
}

const inferVendor = (name: string): string => {
  if (/^deepseek/i.test(name)) {
    return 'deepseek'
  }
  if (/^kimi/i.test(name)) {
    return 'kimi'
  }
  if (/^qwen/i.test(name)) {
    return 'qwen'
  }
  return ''
}

const infoFor = (id: string) => {
  const parsed = parseModelId(id)
  let key = parsed.vendor ? VENDOR_ALIASES[parsed.vendor.toLowerCase()] : undefined
  if (!key && parsed.vendor) {
    key = parsed.vendor.toLowerCase()
  }
  if (!key) {
    key = inferVendor(parsed.name) || '__other__'
  }
  const label = key === '__other__' ? '其他' : (GROUP_LABELS[key] ?? (parsed.vendor || key))
  return { key, label, name: parsed.name, pro: parsed.pro }
}

/** 模型名里 `提供商/模型` 的展示名；带 Pro/ 前缀时附上 Pro 标记 */
export const modelDisplayName = (id: string): string => {
  const parsed = parseModelId(id)
  return parsed.pro ? `${parsed.name} · Pro` : parsed.name
}

/** 把模型列表按真实厂商分组，并去掉 Pro/ 档位前缀；DeepSeek、Kimi、Qwen 排最前 */
export const groupModels = (ids: readonly string[]): ModelGroup[] => {
  const map = new Map<string, { label: string; models: ModelEntry[] }>()
  for (const id of ids) {
    const info = infoFor(id)
    const group = map.get(info.key) ?? { label: info.label, models: [] }
    group.models.push({ id, name: info.name, pro: info.pro })
    map.set(info.key, group)
  }
  const priority = (key: string) => {
    const index = GROUP_ORDER.indexOf(key)
    if (index !== -1) {
      return index
    }
    return key === '__other__' ? 1000 : GROUP_ORDER.length
  }
  return [...map.entries()]
    .map(([key, group]) => ({ key, label: group.label, models: group.models }))
    .sort((a, b) => priority(a.key) - priority(b.key) || a.label.localeCompare(b.label))
}
