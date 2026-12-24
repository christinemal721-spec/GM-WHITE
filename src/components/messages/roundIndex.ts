import type { Message } from '../../services/chat/types.js'

type Round = {
  user: Extract<Message, { role: 'user' }>
  reply?: Extract<Message, { role: 'assistant' }>
}
export function roundIndex(messages: Message[]) {
  const rounds: Round[] = []
  const index = new Map<string, number>()
  for (const m of messages) {
    if (m.role === 'user') rounds.push({ user: m })
    else if (rounds.length) rounds[rounds.length - 1].reply = m
    if (rounds.length) index.set(m.id, rounds.length - 1)
  }
  return { rounds, index }
}

const excerpt = (s: string) => s.slice(0, 240).replace(/\s+/g, ' ').trim()
export function previewText({ user, reply }: Round, en: boolean) {
  let ai = ''
  for (const block of reply?.blocks ?? []) {
    if (block.type === 'text' && !block.isTemplate) ai += block.text.slice(0, 240)
    if (ai.length >= 240) break
  }
  return {
    user: excerpt(user.content) || (en ? 'Attachment' : '附件'),
    ai:
      excerpt(ai) ||
      (reply?.status === 'streaming' || reply?.status === 'pending'
        ? en
          ? 'Replying…'
          : '正在回复…'
        : en
          ? 'No text reply'
          : '暂无文字回复'),
  }
}
