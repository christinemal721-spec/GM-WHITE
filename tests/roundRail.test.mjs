import test from 'node:test'
import assert from 'node:assert/strict'
import { roundIndex, previewText } from '../src/components/messages/roundIndex.ts'

test('a round includes the visible question and reply but never reasoning or templates', () => {
  const { rounds, index } = roundIndex([
    { id: 'u', role: 'user', content: '  你好  ' },
    {
      id: 'a',
      role: 'assistant',
      blocks: [
        { type: 'thinking', text: 'private' },
        { type: 'text', isTemplate: true, text: 'template' },
        { type: 'text', text: '晚安' },
      ],
    },
  ])
  assert.equal(index.get('u'), index.get('a'))
  assert.deepEqual(previewText(rounds[0], false), { user: '你好', ai: '晚安' })
})
test('all 5000 rounds are indexed even outside the rendered page', () => {
  const { rounds, index } = roundIndex(
    Array.from({ length: 5000 }, (_, i) => ({ role: 'user', id: String(i), content: '' }))
  )
  assert.equal(index.get('4999'), 4999)
  assert.deepEqual(previewText(rounds[0], true), { user: 'Attachment', ai: 'No text reply' })
})
