import test from 'node:test'
import assert from 'node:assert/strict'
import { callHello, callNames } from '../src/services/chat/callOpening.ts'

test('use explicit profile, respect changed names and fall back without invented identity', () => {
  assert.deepEqual(
    callNames(
      '你是云（Cloud）。',
      [
        { user: '叫我小雨。', assistant: '你好，小雨。' },
        { user: '以后叫我Mira', assistant: '嗯。' },
      ],
      'deepseek-flash'
    ),
    { assistant: '云', user: 'Mira' }
  )
  assert.deepEqual(
    callNames('', [{ user: '你好啊，云。', assistant: '“你好啊，Mira。' }], 'deepseek-flash'),
    { assistant: '云', user: 'Mira' }
  )
  assert.deepEqual(
    callNames('', [{ user: '你好，在吗？', assistant: '你好，朋友。' }], 'deepseek-v4-pro'),
    { assistant: 'DeepSeek', user: undefined }
  )
})
test('local openers respect recency, redial, time and avoid repeats', () => {
  const now = new Date(2026, 4, 4, 23, 15)
  const line = (gap, redial = 0, previous = [], en = false) =>
    callHello(now, +now - gap * 60000, redial, previous, en, 0)
  assert.equal(line(2), '嗯，你说。')
  assert.equal(line(2, +now - 3000), '喂，接着说。')
  assert.notEqual(line(2, 0, [line(2)]), line(2))
  assert.equal(line(61), '喂，还没睡呀？')
  assert.equal(line(61, 0, [], true), 'Hey, still up?')
  assert.match(line(11000), /好久/)
})
