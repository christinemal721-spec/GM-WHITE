import type { AssistantMessage, CallRecord, Message } from '../chat/types.js'

export const CALL_INSTRUCTIONS =
  '【当前为实时语音通话】只输出你直接对对方说的口语，沿用当前语言和称呼，简短、自然地接话。每句话都必须可以原样念给对方听。只说台词，不描写通话两端发生的事，也不描述自己发出的声音。不要写动作、表情、神态、语气、停顿、环境音或心理旁白，不要用括号、星号、方括号或独立叙述句模拟表演。不要给对白加角色名或外层引号。即使历史聊天有动作描写也不要模仿。讨论动作本身时仍可正常回答问题。'

// Annotate only the request copy. Keep the transcript, search and exports untouched.
export function markPastCalls(history: Message[], calls?: CallRecord[]) {
  if (!calls?.length) return history
  const pairs = new Map<string, Map<string, string>>()
  for (const call of calls) {
    const ids = call.entries.flatMap((e) => ('messageId' in e ? [e.messageId] : []))
    for (let i = 0; i + 1 < ids.length; i += 2) {
      const replies = pairs.get(ids[i]) ?? new Map<string, string>()
      replies.set(ids[i + 1], call.groupId ?? call.id ?? ids[0])
      pairs.set(ids[i], replies)
    }
  }
  const groups = history.map((m, i) =>
    m.role === 'user' ? pairs.get(m.id)?.get(history[i + 1]?.id) : undefined
  )
  return history.map((m, i) => {
    if (m.role === 'user' && groups[i] && groups[i] !== groups[i - 2]) {
      return { ...m, content: '【语音通话开始 · 历史转写，已挂断】\n' + m.content }
    }
    if (m.role === 'assistant' && groups[i - 1] && groups[i - 1] !== groups[i + 1]) {
      return {
        ...m,
        blocks: [
          ...(m.blocks ?? []),
          { type: 'text' as const, text: '\n【语音通话结束 · 已挂断】' },
        ],
      }
    }
    return m
  })
}

// Scope directions to one request. Never store them in user messages or reminder snapshots.
export function turnStyle(
  voice: boolean,
  context: string | undefined,
  history: Message[],
  calls?: CallRecord[]
) {
  if (voice) return [context, CALL_INSTRUCTIONS].filter(Boolean).join('\n\n')
  if (!calls?.length) return ''
  const greetingOnly = calls.some(
    (c) =>
      c.endedAt &&
      c.entries.some((e) => 'cue' in e) &&
      c.entries.every((e) => 'cue' in e) &&
      (c.anchor ?? null) === (history.at(-1)?.id ?? null)
  )
  if (greetingOnly)
    return '【语音通话开始 → 语音通话结束】刚才接通后仅有问候，电话已挂断。现在使用文字聊天，不编造通话内容。'
  const recent = new Set(
    history
      .slice(-6)
      .filter((m) => m.role === 'assistant')
      .map((m) => m.id)
  )
  if (!calls.some((c) => c.entries.some((e) => 'messageId' in e && recent.has(e.messageId))))
    return ''
  return '【语音通话结束】上一通语音电话已经挂断，现在已回到文字聊天。你无法再听到对方的声音或环境音。保留刚才聊过的内容，恢复此前文字对话的表达习惯，通话时只说台词的限制已解除。沿用通话前文字交流的叙述方式、篇幅和语气，原本有动作描写时可以自然使用。以当前消息的要求为准。'
}

// Match performance cues rather than dropping all parentheses or Markdown emphasis.
const action =
  /(?:闷笑|嗤笑|哑笑|失笑|笑声|轻笑|笑了笑|笑出声|低笑|微笑|笑意|嘴角|眼神|眼眸|目光|垂眸|抬眼|眨眼|挑眉|皱眉|点点头|点了点头|摇头|摇了摇头|歪头|低下头|抬起头|侧过头|叹气|叹了|叹息|吸了口气|深吸|呼吸声|呼出一口气|清了清嗓|清嗓|咳嗽|轻咳|停顿|停了|顿了|沉默|安静了|愣了|想了想|思索|若有所思|声音|语气|语调|嗓音|音调|压低|低声|轻声|耳边|靠近|凑近|伸手|抬手|指尖|手指|揉了|摸了|抱住|拥抱|拍了拍|靠在|靠着|坐直|沙沙声|窸窣|背景音|电话那头|屏幕那头|听筒|耳机|话筒|电流声|传来|鼻音|气音|尾音|喉间|喉咙|麦克风|^\s*(?:笑|叹|嗯哼|点头|沉吟|轻轻|缓缓|慢慢|温柔地|忍不住|带着|无奈地)|\b(?:smiles?|laughs?|sighs?|pauses?|whispers?|chuckles?|nods?|takes a breath|softly|gently|silence)\b)/iu
const marked = /（([^（）]*)）|\(([^()]*)\)|【([^【】]*)】|\[([^\]]*)\](?!\()|(\*{1,2})([^*]+)\5/gu
// A stage direction in prose may also occur between two quoted lines.
const soundCue =
  /(^|[\n。！？!?”」])[\t ]*(?:从)?(?:耳机|听筒|话筒|电话|手机|麦克风|通话|电流)(?:里|中|那头|那端|另一端|对面|的另一端)[^。！？!?\n“「]{0,35}?(?:传来|响起|响了|只剩|陷入|安静|一阵)[^。！？!?\n“「]*[。！？!?：:\n]?/gu
const narration =
  /(^|\n)[ \t]*(?:(?:白|WHITE|他|她|我)?(?:轻轻|低低|浅浅|微微|忽然|不由得|忍不住)?(?:笑了笑|轻笑了一声|笑了一声|叹了口气|叹了声气|点了点头|摇了摇头|顿了顿|停顿了几秒|沉默了几秒|清了清嗓子|深吸了一口气|压低了声音))[。！：:，,][ \t]*/gu

// Derive a view from the accumulated raw stream, keeping event indexes intact
// even if a cue spans chunks or two separate text blocks.
export function spokenReply(reply: AssistantMessage): AssistantMessage {
  const blocks = reply.blocks
  const raw = blocks.map((b) => (b.type === 'text' && !b.isTemplate ? b.text : '')).join('')
  if (!raw) {
    return reply
  }
  const cuts: [number, number][] = []
  // Recognize nested asides before matching the individual inner delimiters.
  let depth = 0,
    start = 0
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '（' || raw[i] === '(') {
      if (depth++ === 0) start = i
    } else if ((raw[i] === '）' || raw[i] === ')') && depth > 0 && --depth === 0) {
      const body = raw.slice(start + 1, i)
      if (/[（(]/.test(body) && action.test(body)) cuts.push([start, i + 1])
    }
  }
  if (depth && (reply.status !== 'done' || action.test(raw.slice(start))))
    cuts.push([start, raw.length])
  for (const m of raw.matchAll(marked)) {
    const body = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[6]
    const explanation = /^\s*(?:例如|比如|即|指的是|英文|包括|也叫|注意|尤其|不是|也就是)/.test(
      body
    )
    // Preserve inline explanations, links and ordinary emphasis. Standalone asides
    // are not spoken even when the model invents a previously unseen gesture.
    const before = raw.slice(0, m.index).trimEnd()
    const standalone =
      !before || /[。！？!?….”」：:]$/.test(before) || /\n[ \t]*$/.test(raw.slice(0, m.index))
    const aside = !m[5] || m[5] === '*'
    if (!explanation && (action.test(body) || (standalone && aside))) {
      cuts.push([m.index, m.index + m[0].length])
    }
  }
  for (const pattern of [narration, soundCue]) {
    for (const m of raw.matchAll(pattern)) {
      cuts.push([m.index + m[1].length, m.index + m[0].length])
    }
  }
  // Withhold incomplete directions across deltas, including a stopped call.
  const tail = /(?:（[^（）]*|\([^()]*|【[^【】]*|\[[^\]]*|\*{1,2}[^*]*)$/u.exec(raw)
  if (
    tail &&
    !cuts.some(([a, b]) => a <= tail.index && b > tail.index) &&
    (reply.status !== 'done' || action.test(tail[0]) || tail[0].startsWith('（'))
  ) {
    cuts.push([tail.index, raw.length])
  }
  if (!cuts.length) {
    return reply
  }
  const chars = raw.split('')
  for (const [a, b] of cuts) {
    chars.fill('', a, b)
  }
  let offset = 0
  return {
    ...reply,
    blocks: blocks.map((b) => {
      if (b.type !== 'text' || b.isTemplate) {
        return b
      }
      const start = offset
      offset += b.text.length
      let text = chars.slice(start, offset).join('')
      if (start === 0) {
        text = text.trimStart()
      }
      if (offset === raw.length) {
        text = text.trimEnd()
      }
      return { ...b, text: text.replace(/ {2,}/g, ' ').replace(/\n\s*\n/g, '\n') }
    }),
  }
}
