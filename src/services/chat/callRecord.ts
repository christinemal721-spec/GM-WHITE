import type { CallRecord, Message } from './types.js'

export function callRows(call: CallRecord, visible: Map<string, Message>) {
  return call.entries.map((entry) => {
    if ('cue' in entry) {
      return { role: 'assistant', text: entry.cue }
    }
    const message = visible.get(entry.messageId)
    if (!message) {
      return null
    }
    const text =
      message.role === 'user'
        ? message.content
        : message.blocks
            .map((b) => (b.type === 'text' && !b.isTemplate ? b.text : ''))
            .join('')
            .trim()
    return { role: message.role, text }
  })
}

// Do not display a stale summary on a different branch or after rounds are deleted.
export function groupCalls(calls: CallRecord[], messages: Message[], jump?: string) {
  const visible = new Map(messages.map((m) => [m.id, m]))
  const hidden = new Set<string>()
  const cards = new Map<string | null, CallRecord[]>()
  for (const call of calls) {
    const ids = call.entries.flatMap((e) => ('messageId' in e ? [e.messageId] : []))
    if (call.anchor !== null && !visible.has(call.anchor)) {
      continue
    }
    if (ids.some((id) => !visible.has(id) || id === jump)) {
      continue
    }
    for (const id of ids) {
      hidden.add(id)
    }
    const group = cards.get(call.anchor) ?? []
    group.push(call)
    cards.set(call.anchor, group)
  }
  return { visible, hidden, cards }
}
