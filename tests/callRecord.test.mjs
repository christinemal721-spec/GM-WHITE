import test from 'node:test'
import assert from 'node:assert/strict'
import { callRows, groupCalls } from '../src/services/chat/callRecord.ts'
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
