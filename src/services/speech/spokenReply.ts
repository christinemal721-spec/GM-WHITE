import type { AssistantMessage } from '../chat/types.js'

export const CALL_INSTRUCTIONS =
  '【当前为实时语音通话】只输出你直接对对方说的口语，沿用当前语言和称呼，简短、自然地接话。不要写动作、表情、神态、语气、停顿、环境音或心理旁白，不要用括号、星号、方括号或独立叙述句模拟表演。不要给对白加角色名或外层引号。即使历史聊天有动作描写也不要模仿。比如直接说“我在，慢慢说。”，不要写“（轻轻笑了笑）我在，慢慢说。”。讨论动作本身时仍可正常回答问题。'

// Match performance cues rather than dropping all parentheses or Markdown emphasis.
const action =
  /(?:轻笑|笑了笑|笑出声|低笑|微笑|笑意|嘴角|眼神|眼眸|目光|垂眸|抬眼|眨眼|挑眉|皱眉|点点头|点了点头|摇头|摇了摇头|歪头|低下头|抬起头|侧过头|叹气|叹了|叹息|吸了口气|深吸|呼吸声|呼出一口气|清了清嗓|清嗓|咳嗽|轻咳|停顿|停了|顿了|沉默|安静了|愣了|想了想|思索|若有所思|声音|语气|语调|嗓音|音调|压低|低声|轻声|耳边|靠近|凑近|伸手|抬手|指尖|手指|揉了|摸了|抱住|拥抱|拍了拍|靠在|靠着|坐直|沙沙声|窸窣|背景音|电话那头|屏幕那头|听筒|麦克风|^\s*(?:笑|叹|嗯哼|点头|沉吟|轻轻|缓缓|慢慢|温柔地|忍不住|带着|无奈地)|\b(?:smiles?|laughs?|sighs?|pauses?|whispers?|chuckles?|nods?|takes a breath|softly|gently|silence)\b)/iu
const marked =
  /（([^（）\n]{1,240})）|\(([^()\n]{1,240})\)|【([^【】\n]{1,240})】|\[([^\]\n]{1,240})\](?!\()|(\*{1,2})([^*\n]{1,240})\5/gu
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
  for (const m of raw.matchAll(marked)) {
    const body = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[6]
    if (
      action.test(body) &&
      !/^(\s*(?:例如|比如|即|指的是|英文|包括|也叫|注意|尤其|不是|也就是))/.test(body)
    ) {
      cuts.push([m.index, m.index + m[0].length])
    }
  }
  for (const m of raw.matchAll(narration)) {
    cuts.push([m.index + m[1].length, m.index + m[0].length])
  }
  if (reply.status !== 'done') {
    const tail = /(?:（[^（）\n]*|\([^()\n]*|【[^【】\n]*|\[[^\]\n]*|\*{1,2}[^*\n]*)$/u.exec(raw)
    if (tail && !cuts.some(([a, b]) => a <= tail.index && b > tail.index)) {
      cuts.push([tail.index, raw.length])
    }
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
      return { ...b, text: text.replace(/ {2,}/g, ' ') }
    }),
  }
}
