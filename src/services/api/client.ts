import { openDB } from 'idb'
import { translate, type TranslationMessage } from '../../i18n/index.js'
import { readServerSentEvents } from './sse.js'
import type {
  ApiErrorBody,
  CreateMessageRequest,
  FileObject,
  FilePurpose,
  MessageParam,
  MessageStreamEvent,
  MessageUsage,
  StopReason,
} from './types.js'

/**
 * GM WHITE：界面和会话逻辑沿用 DS WHITE（Anthropic 兼容格式），
 * 这里把请求翻译成 Gemini 原生接口 streamGenerateContent，再把返回翻译回同一套流式事件，
 * 其余代码不需要知道背后是 Gemini。
 * 文档：https://ai.google.dev/api/generate-content
 */
export const API_ORIGIN = __API_ORIGIN__
const BASE = `${API_ORIGIN}/v1beta`

export type ApiErrorKind = 'http' | 'stream' | 'network' | 'interrupted' | 'protocol'

export class ApiError extends Error {
  readonly localMessage?: TranslationMessage

  constructor(
    readonly kind: ApiErrorKind,
    message: string | TranslationMessage,
    readonly status?: number
  ) {
    super(typeof message === 'string' ? message : translate(message.key, message.params))
    this.name = 'ApiError'
    this.localMessage = typeof message === 'string' ? undefined : message
  }
}

const isErrorBody = (value: unknown): value is ApiErrorBody =>
  typeof value === 'object' &&
  value !== null &&
  'error' in value &&
  typeof (value as ApiErrorBody).error?.message === 'string'

const readErrorResponse = async (
  response: Response,
  kind: 'http' | 'protocol' = 'http',
  fallback = response.statusText
): Promise<ApiError> => {
  const text = await response.text().catch(() => '')
  let message = text || fallback
  try {
    const body: unknown = JSON.parse(text)
    const first = Array.isArray(body) ? body[0] : body
    if (isErrorBody(first)) {
      message = first.error.message
    }
  } catch {
    // 非 JSON 响应体直接展示原文
  }
  // Gemini 用 400 / 403 表示 Key 无效，统一成 401，沿用原有的「Key 无效」提示
  const status =
    (response.status === 400 || response.status === 403) && /api key not valid|API_KEY_INVALID|api key expired/i.test(message)
      ? 401
      : response.status
  return new ApiError(kind, message, status)
}

export const request = async (url: string, init: RequestInit): Promise<Response> => {
  let response: Response
  try {
    response = await fetch(url, init)
  } catch (error) {
    if (init.signal?.aborted) {
      throw error
    }
    throw new ApiError('network', error instanceof Error ? error.message : String(error))
  }
  if (!response.ok) {
    throw await readErrorResponse(response)
  }
  return response
}

const keyHeader = (apiKey: string): Record<string, string> => ({ 'x-goog-api-key': apiKey })

// ---------- 模型列表 ----------

export type GeminiModel = { id: string; label: string }

type RawModel = { name: string; displayName?: string; supportedGenerationMethods?: string[] }

/** 只保留能文字对话的 Gemini 模型（排除语音、生图、实时、向量等） */
const EXCLUDE =
  /(tts|image|live|embedding|robotics|transcribe|audio|veo|imagen|lyria|aqa|omni|computer-use|learnlm|gemma|translate|deep-research)/i

export const listModels = async (apiKey: string, signal?: AbortSignal): Promise<GeminiModel[]> => {
  const models: RawModel[] = []
  let pageToken = ''
  for (let page = 0; page < 5; page++) {
    const query = `pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`
    const response = await request(`${BASE}/models?${query}`, {
      method: 'GET',
      headers: keyHeader(apiKey),
      signal,
    })
    const body = (await response.json()) as { models?: RawModel[]; nextPageToken?: string }
    models.push(...(body.models ?? []))
    if (!body.nextPageToken) {
      break
    }
    pageToken = body.nextPageToken
  }
  return models
    .filter(
      (model) =>
        model.name.startsWith('models/gemini') &&
        (model.supportedGenerationMethods ?? []).includes('generateContent') &&
        !EXCLUDE.test(model.name)
    )
    .map((model) => {
      const id = model.name.replace(/^models\//, '')
      return { id, label: model.displayName || id }
    })
}

/** 用模型列表校验 API Key（不产生费用） */
export const verifyApiKey = async (apiKey: string, signal?: AbortSignal): Promise<void> => {
  await request(`${BASE}/models?pageSize=1`, { method: 'GET', headers: keyHeader(apiKey), signal })
}

/** Gemini 没有余额查询接口；保留签名，设置页不再展示余额 */
export type BalanceItem = {
  currency: string
  total_balance: string
  granted_balance: string
  topped_up_balance: string
}
export type BalanceInfo = { is_available: boolean; balance_infos?: BalanceItem[] }
export const fetchBalance = async (): Promise<BalanceInfo> => ({ is_available: true })

// ---------- 附件：本机保存原件，请求时内联（inlineData） ----------
// Gemini Files API 的文件 48 小时后过期，长期会话里会频繁失效；
// 这里把附件存在本机，发送时以 base64 内联。文件 id 沿用 file-api- 前缀，
// 本机找不到时按「file data not found」报错，交给原有的补传逻辑重新读取原件。

type StoredFile = { id: string; mime: string; name: string; data: string; createdAt: number }

let filesDBPromise: ReturnType<typeof openFilesDB> | null = null
const openFilesDB = () =>
  openDB('gm-white-files', 1, {
    upgrade(db) {
      db.createObjectStore('files', { keyPath: 'id' })
    },
  })
const filesDB = () => (filesDBPromise ??= openFilesDB())

const toBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^,]*,/, ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/** 文本 / 代码类附件按纯文本发送 */
const TEXT_EXT =
  /\.(txt|md|markdown|csv|tsv|json|ya?ml|xml|html?|css|js|jsx|ts|tsx|py|java|c|cc|cpp|h|hpp|cs|go|rs|rb|php|swift|kt|sql|sh|bat|ps1|ini|toml|log|tex|srt|vtt)$/i

const guessMime = (file: File, isImage: boolean) => {
  if (isImage) {
    return file.type || 'image/jpeg'
  }
  if (TEXT_EXT.test(file.name)) {
    return 'text/plain'
  }
  if (/\.pdf$/i.test(file.name)) {
    return 'application/pdf'
  }
  return file.type || 'text/plain'
}

export const uploadFile = async (
  _apiKey: string,
  file: File,
  purpose: FilePurpose | null,
  signal?: AbortSignal
): Promise<FileObject> => {
  const data = await toBase64(file)
  signal?.throwIfAborted()
  const id = `file-api-gm${crypto.randomUUID().replace(/-/g, '')}`
  const stored: StoredFile = {
    id,
    mime: guessMime(file, purpose === null),
    name: file.name,
    data,
    createdAt: Date.now(),
  }
  await (await filesDB()).put('files', stored)
  return { id } as FileObject
}

export const deleteFile = async (_apiKey: string, fileId: string): Promise<void> => {
  await (await filesDB()).delete('files', fileId)
}

// ---------- 请求翻译：Anthropic 兼容格式 → Gemini ----------

type Part = { text: string; thought?: boolean } | { inlineData: { mimeType: string; data: string } }
type Content = { role: 'user' | 'model'; parts: Part[] }

const decodeText = (base64: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))

const describeReminder = (raw: string) => {
  const [date, weekday, place, , lang] = raw.split(',')
  const items = [
    date && `今天是 ${date}${weekday ? `（${weekday}）` : ''}`,
    place && `用户所在地：${place}`,
    lang && `界面语言：${lang}`,
  ].filter(Boolean)
  return items.length ? `[本轮信息] ${items.join('；')}` : ''
}

const toContents = async (messages: MessageParam[]): Promise<Content[]> => {
  const db = await filesDB()
  const contents: Content[] = []
  let reminder = ''
  const push = (role: Content['role'], parts: Part[]) => {
    if (!parts.length) {
      return
    }
    const last = contents[contents.length - 1]
    if (last && last.role === role) {
      last.parts.push(...parts)
    } else {
      contents.push({ role, parts })
    }
  }
  for (const message of messages) {
    if (message.role === 'latest_reminder') {
      // DeepSeek 的「本轮信息」角色（日期,星期,位置,平台,语言）：改写成一句说明，并到下一条用户消息开头
      reminder = describeReminder(message.content)
      continue
    }
    if (message.role === 'user') {
      const parts: Part[] = reminder ? [{ text: reminder }] : []
      reminder = ''
      if (typeof message.content === 'string') {
        parts.push({ text: message.content })
      } else {
        for (const block of message.content) {
          if (block.type === 'text') {
            parts.push({ text: block.text })
            continue
          }
          const fileId = block.source.file_id
          const stored = (await db.get('files', fileId)) as StoredFile | undefined
          if (!stored) {
            throw new ApiError('http', `file data not found for file_id ${fileId}`, 400)
          }
          parts.push(
            stored.mime.startsWith('text/')
              ? { text: `【附件：${stored.name}】\n${decodeText(stored.data)}` }
              : { inlineData: { mimeType: stored.mime, data: stored.data } }
          )
        }
      }
      push('user', parts)
      continue
    }
    const parts: Part[] = []
    for (const block of message.content) {
      if (block.type === 'text' && block.text) {
        parts.push({ text: block.text })
      }
    }
    push('model', parts)
  }
  // 最后一条是模型的半截回答（继续生成）：Gemini 不支持预填，改为请它接着写
  if (contents[contents.length - 1]?.role === 'model') {
    push('user', [{ text: '（请从上一条回答中断的地方直接接着写，不要重复已经写过的内容。）' }])
  }
  return contents
}

/** 不同代模型关闭 / 降低思考的方式不同：2.5 用 thinkingBudget，3 代起用 thinkingLevel */
const thinkingConfig = (model: string, enabled: boolean) => {
  const isPro = /pro/i.test(model)
  if (/2\.5/.test(model)) {
    return enabled
      ? { includeThoughts: true, thinkingBudget: -1 }
      : { thinkingBudget: isPro ? 128 : 0 }
  }
  return enabled
    ? { includeThoughts: true, thinkingLevel: 'high' }
    : { thinkingLevel: isPro ? 'low' : 'minimal' }
}

type GeminiRequest = {
  systemInstruction?: { parts: { text: string }[] }
  contents: Content[]
  tools?: Record<string, object>[]
  generationConfig?: { thinkingConfig?: object; maxOutputTokens?: number }
}

const buildRequest = async (body: CreateMessageRequest): Promise<GeminiRequest> => {
  const tools: Record<string, object>[] = []
  if (body.tools.some((tool) => tool.type === 'deepseek_web_search')) {
    tools.push({ google_search: {} })
  }
  if (body.tools.some((tool) => tool.type === 'deepseek_read_url')) {
    tools.push({ url_context: {} })
  }
  return {
    ...(body.system ? { systemInstruction: { parts: [{ text: body.system }] } } : {}),
    contents: await toContents(body.messages),
    ...(tools.length ? { tools } : {}),
    generationConfig: {
      thinkingConfig: thinkingConfig(body.model, body.thinking.type === 'enabled'),
    },
  }
}

/** 400 里提到思考或工具配置时，去掉对应配置重试（不同模型支持的参数不一样） */
const relax = (req: GeminiRequest, error: unknown): GeminiRequest | null => {
  if (!(error instanceof ApiError) || error.status !== 400) {
    return null
  }
  if (/think/i.test(error.message) && req.generationConfig?.thinkingConfig) {
    const config = { ...req.generationConfig }
    delete config.thinkingConfig
    return { ...req, generationConfig: config }
  }
  if (/tool|search|url_context|grounding/i.test(error.message) && req.tools) {
    const rest = { ...req }
    delete rest.tools
    return rest
  }
  return null
}

const post = async (
  apiKey: string,
  model: string,
  req: GeminiRequest,
  signal: AbortSignal,
  stream: boolean
): Promise<Response> => {
  const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent'
  let current = req
  for (let attempt = 0; ; attempt++) {
    try {
      return await request(`${BASE}/models/${encodeURIComponent(model)}:${method}`, {
        method: 'POST',
        headers: { ...keyHeader(apiKey), 'Content-Type': 'application/json' },
        body: JSON.stringify(current),
        signal,
      })
    } catch (error) {
      const next = attempt < 2 ? relax(current, error) : null
      if (!next) {
        throw error
      }
      current = next
    }
  }
}

// ---------- 返回翻译：Gemini → 流式事件 ----------

type GeminiChunk = {
  modelVersion?: string
  candidates?: {
    content?: { parts?: { text?: string; thought?: boolean }[] }
    finishReason?: string
    groundingMetadata?: { groundingChunks?: { web?: { uri?: string; title?: string } }[] }
  }[]
  promptFeedback?: { blockReason?: string }
  usageMetadata?: {
    promptTokenCount?: number
    cachedContentTokenCount?: number
    candidatesTokenCount?: number
    thoughtsTokenCount?: number
    toolUsePromptTokenCount?: number
  }
}

const toUsage = (usage: GeminiChunk['usageMetadata']): MessageUsage => {
  const prompt = (usage?.promptTokenCount ?? 0) + (usage?.toolUsePromptTokenCount ?? 0)
  const cached = usage?.cachedContentTokenCount ?? 0
  return {
    input_tokens: Math.max(0, prompt - cached),
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: cached,
    output_tokens: (usage?.candidatesTokenCount ?? 0) + (usage?.thoughtsTokenCount ?? 0),
  }
}

const REFUSAL = new Set([
  'SAFETY',
  'PROHIBITED_CONTENT',
  'BLOCKLIST',
  'SPII',
  'RECITATION',
  'IMAGE_SAFETY',
])

const toStopReason = (finish: string | undefined, blocked: boolean): StopReason => {
  if (blocked || (finish && REFUSAL.has(finish))) {
    return 'refusal'
  }
  return finish === 'MAX_TOKENS' ? 'max_tokens' : 'end_turn'
}

const TITLE_PROMPT =
  '根据下面这段对话，起一个不超过 12 个字的中文标题，概括主题。只输出标题本身，不加引号和标点。'

/** 同一个模型、关掉思考，生成会话标题；失败时返回空串 */
const generateTitle = async (
  apiKey: string,
  model: string,
  question: string,
  answer: string,
  signal: AbortSignal
): Promise<string> => {
  try {
    const response = await post(
      apiKey,
      model,
      {
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `${TITLE_PROMPT}\n\n用户：${question.slice(0, 800)}\n\n助手：${answer.slice(0, 800)}`,
              },
            ],
          },
        ],
        generationConfig: { thinkingConfig: thinkingConfig(model, false) },
      },
      signal,
      false
    )
    const body = (await response.json()) as GeminiChunk
    const text =
      body.candidates?.[0]?.content?.parts?.map((part) => (part.thought ? '' : (part.text ?? ''))).join('') ??
      ''
    return text.replace(/["'“”「」《》。.\n]/g, '').trim().slice(0, 24)
  } catch {
    return ''
  }
}

const lastUserText = (messages: MessageParam[]) => {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]
    if (message?.role === 'user') {
      return typeof message.content === 'string'
        ? message.content
        : message.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n')
    }
  }
  return ''
}

/**
 * 流式生成：逐个产出与 DS WHITE 相同的事件
 * （message_start → 思考块 / 正文块 → message_delta → message_stop）。
 */
export async function* streamMessage(
  apiKey: string,
  body: CreateMessageRequest,
  signal: AbortSignal
): AsyncGenerator<MessageStreamEvent> {
  const response = await post(apiKey, body.model, await buildRequest(body), signal, true)
  const contentType = response.headers.get('Content-Type') ?? ''
  if (!response.body || !contentType.includes('text/event-stream')) {
    throw await readErrorResponse(response, 'protocol', '')
  }
  const id = crypto.randomUUID()
  let started = false
  let index = -1
  let open: 'thinking' | 'text' | null = null
  let answer = ''
  let finish: string | undefined
  let blocked = false
  let usage: GeminiChunk['usageMetadata']
  const sources = new Map<string, string>()

  function* closeBlock(): Generator<MessageStreamEvent> {
    if (open === 'thinking') {
      yield { type: 'content_block_delta', index, delta: { type: 'signature_delta', signature: id } }
    }
    if (open) {
      yield { type: 'content_block_stop', index }
    }
    open = null
  }
  function* openBlock(kind: 'thinking' | 'text'): Generator<MessageStreamEvent> {
    yield* closeBlock()
    index += 1
    open = kind
    yield {
      type: 'content_block_start',
      index,
      content_block:
        kind === 'thinking'
          ? { type: 'thinking', thinking: '', signature: '' }
          : { type: 'text', text: '' },
    }
  }

  for await (const { data } of readServerSentEvents(response.body, signal)) {
    let chunk: GeminiChunk
    try {
      chunk = JSON.parse(data) as GeminiChunk
    } catch {
      continue
    }
    if (isErrorBody(chunk)) {
      throw new ApiError('stream', chunk.error.message)
    }
    if (!started) {
      started = true
      yield { type: 'message_start', message: { id, model: chunk.modelVersion ?? body.model } }
    }
    if (chunk.usageMetadata) {
      usage = chunk.usageMetadata
    }
    if (chunk.promptFeedback?.blockReason) {
      blocked = true
    }
    const candidate = chunk.candidates?.[0]
    for (const part of candidate?.content?.parts ?? []) {
      if (typeof part.text !== 'string' || !part.text) {
        continue
      }
      const kind = part.thought ? 'thinking' : 'text'
      if (open !== kind) {
        yield* openBlock(kind)
      }
      if (kind === 'thinking') {
        yield { type: 'content_block_delta', index, delta: { type: 'thinking_delta', thinking: part.text } }
      } else {
        answer += part.text
        yield { type: 'content_block_delta', index, delta: { type: 'text_delta', text: part.text } }
      }
    }
    for (const item of candidate?.groundingMetadata?.groundingChunks ?? []) {
      if (item.web?.uri) {
        sources.set(item.web.uri, item.web.title || item.web.uri)
      }
    }
    if (candidate?.finishReason) {
      finish = candidate.finishReason
    }
  }
  if (!started) {
    throw new ApiError('interrupted', '')
  }
  // 联网搜索的来源附在正文末尾
  if (sources.size) {
    if (open !== 'text') {
      yield* openBlock('text')
    }
    const list = [...sources]
      .slice(0, 8)
      .map(([uri, title], i) => `${i + 1}. [${title}](${uri})`)
      .join('\n')
    yield {
      type: 'content_block_delta',
      index,
      delta: { type: 'text_delta', text: `\n\n---\n**来源**\n${list}` },
    }
  }
  yield* closeBlock()
  const stopReason = toStopReason(finish, blocked)
  let title: string | undefined
  if (body.title?.enabled && stopReason !== 'refusal' && answer.trim()) {
    title =
      (await generateTitle(apiKey, body.model, lastUserText(body.messages), answer, signal)) ||
      undefined
  }
  yield {
    type: 'message_delta',
    delta: { stop_reason: stopReason, stop_sequence: null, ...(title ? { title } : {}) },
    usage: toUsage(usage),
  }
  yield { type: 'message_stop' }
}
