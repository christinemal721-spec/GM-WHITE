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

// An anchor only positions the card. It is never an instruction to delete that message.
export function callUserIds(call: CallRecord, path: Message[]) {
  const visible = new Map(path.map((m) => [m.id, m]))
  const ids: string[] = []
  for (const entry of call.entries) {
    if ('cue' in entry) continue
    const message = visible.get(entry.messageId)
    if (!message) return null
    if (message.role === 'user') ids.push(message.id)
  }
  return ids
}

export function pruneCalls(calls: CallRecord[], removed: Set<string>, before: Message[]) {
  const parents = new Map(before.map((m) => [m.id, m.parentId ?? null]))
  return calls.flatMap((call) => {
    const entries = call.entries.filter((e) => 'cue' in e || !removed.has(e.messageId))
    if (entries.length !== call.entries.length) {
      const last = entries.flatMap((e) => ('messageId' in e ? [e.messageId] : [])).at(-1)
      return last ? [{ ...call, entries, anchor: last, summary: undefined }] : []
    }
    if (!call.anchor || !removed.has(call.anchor)) return [call]
    // An independent greeting can share the previous round's anchor.
    let anchor: string | null = call.anchor
    const visited = new Set<string>()
    while (anchor && removed.has(anchor)) {
      if (visited.has(anchor)) return []
      visited.add(anchor)
      anchor = parents.get(anchor) ?? null
    }
    return [{ ...call, anchor }]
  })
}
