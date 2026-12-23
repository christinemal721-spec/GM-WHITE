import test from 'node:test'
import assert from 'node:assert/strict'
import { callRows, groupCalls, callUserIds, pruneCalls } from '../src/services/chat/callRecord.ts'
const messages = [
  { id: 'before' },
  { id: 'u', role: 'user', content: 'hello' },
  {
    id: 'a',
    role: 'assistant',
    blocks: [
      { type: 'thinking', text: 'private' },
      { type: 'text', text: 'hi' },
    ],
  },
  { id: 'after' },
]
const call = {
  id: 'c',
  anchor: 'a',
  entries: [{ cue: 'welcome' }, { messageId: 'u' }, { messageId: 'a' }],
  summary: 'A greeting',
  seconds: 7,
}

test('stored call renders a collapsed summary with ordered full transcript, no reasoning', () => {
  const { cards, hidden, visible } = groupCalls(structuredClone([call]), messages)
  assert.equal(cards.get('a')[0].summary, 'A greeting')
  assert.deepEqual([...hidden], ['u', 'a'])
  assert.deepEqual(
    callRows(call, visible).map((row) => row.text),
    ['welcome', 'hello', 'hi']
  )
})
test('search jump or a missing branch shows original messages without stale summary', () => {
  assert.equal(groupCalls([call], messages, 'u').hidden.size, 0)
  assert.equal(
    groupCalls(
      [call],
      messages.filter((m) => m.id !== 'u')
    ).cards.size,
    0
  )
})
test('greeting-only calls remain separate and never hide normal chat', () => {
  const short = { ...call, anchor: 'before', entries: [{ cue: 'welcome' }] }
  const result = groupCalls([short, { ...short, id: 'two' }], messages)
  assert.equal(result.hidden.size, 0)
  assert.equal(result.cards.get('before').length, 2)
})

test('delete only the call rounds, never the anchor of an independent greeting', () => {
  const greeting = { ...call, id: 'g', entries: [{ cue: 'hi' }] }
  assert.deepEqual(callUserIds(greeting, messages), [])
  assert.deepEqual(callUserIds(call, messages), ['u'])
  assert.equal(callUserIds(call, messages.slice(2)), null)
  const path = messages.map((m, i) => ({ ...m, parentId: messages[i - 1]?.id }))
  assert.deepEqual(pruneCalls([call, greeting], new Set(['u', 'a']), path), [
    { ...greeting, anchor: 'before' },
  ])
})
test('partial round deletion keeps remaining transcript without stale summary', () => {
  const longer = {
    ...call,
    anchor: 'b',
    entries: [...call.entries, { messageId: 'v' }, { messageId: 'b' }],
  }
  const [left] = pruneCalls([longer], new Set(['v', 'b']), messages)
  assert.equal(left.summary, undefined)
  assert.equal(left.anchor, 'a')
  assert.deepEqual(left.entries, call.entries)
})
