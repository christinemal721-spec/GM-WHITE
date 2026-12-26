import test from 'node:test'
import assert from 'node:assert/strict'
import {
  markPastCalls,
  spokenReply,
  turnStyle,
  CALL_INSTRUCTIONS,
} from '../src/services/speech/spokenReply.ts'
const message = (text, status = 'done') => ({ status, blocks: [{ type: 'text', text }] })
const clean = (text, status) => spokenReply(message(text, status)).blocks[0].text
test('remove performance cues in spoken turns, keep what WHITE says', () => {
  for (const cue of [
    '（轻轻笑了笑）',
    '(叹了口气)',
    '【停顿两秒】',
    '[声音放轻]',
    '*低声笑了笑*',
    '**轻轻点头**',
    '白笑了笑。',
    '*sighs*',
  ]) {
    assert.equal(clean(cue + ' 我在。'), '我在。')
  }
  assert.equal(clean('嗯。（停顿）慢慢说。'), '嗯。慢慢说。')
})
test('ordinary explanations and emphasis survive', () => {
  for (const text of [
    '北京（UTC+8）',
    '这是**重点**。',
    '我笑了笑就走了。',
    '你听到什么声音了？',
    '我喜欢这个词（比如微笑）。',
    '[声音](https://example.org)',
  ]) {
    assert.equal(clean(text), text)
  }
})
test('partial and split cues do not leak into the chat or mutate raw stream', () => {
  assert.equal(clean('嗯。（轻', 'streaming'), '嗯。')
  const reply = message('我在。*轻')
  reply.blocks.push({ type: 'thinking', thinking: 'hidden' }, { type: 'text', text: '笑*慢慢说。' })
  const result = spokenReply(reply)
  assert.deepEqual(
    result.blocks.map((b) => b.text),
    ['我在。', undefined, '慢慢说。']
  )
  assert.equal(reply.blocks[0].text, '我在。*轻')
})

test('headset sounds and unfamiliar stage directions are not speech', () => {
  for (const cue of [
    '（耳机里传来一阵极其慵懒.....的闷笑）',
    '（耳机里传来一阵极其慵懒\n的闷笑）',
    '（' + '很'.repeat(300) + '远的地方有一声钟响）',
    '【翻开书页】',
    '（把钥匙搁在了桌上）',
    '耳机里传来一阵极其慵懒的闷笑。',
    '*一阵闷笑*',
  ])
    assert.equal(clean(cue + '我在。'), '我在。')
  assert.equal(clean('嗯。（耳机里传来\n一阵闷笑', 'stopped'), '嗯。')
  assert.equal(clean('你耳机里传来的声音还清楚吗？'), '你耳机里传来的声音还清楚吗？')
  assert.equal(clean('那个词就是闷笑。'), '那个词就是闷笑。')
})

test('second call uses fresh speech rules, then each of the first three text turns restores text style', () => {
  const history = [{ id: 'a', role: 'assistant' }]
  const calls = [{ entries: [{ messageId: 'a' }] }]
  assert.ok(turnStyle(true, 'new', history, calls).includes(CALL_INSTRUCTIONS))
  const text = turnStyle(false, 'PRIVATE CALL CONTEXT', history, calls)
  assert.match(text, /文字聊天/)
  const turns = [...history]
  for (let i = 1; i <= 3; i++) {
    turns.push({ role: 'user', id: 'u' + i }, { role: 'assistant', id: 'r' + i })
    assert.equal(!!turnStyle(false, undefined, turns, calls), i < 3)
  }
  assert.ok(!text.includes('PRIVATE') && !text.includes(CALL_INSTRUCTIONS))
  assert.equal(turnStyle(false, undefined, [{ id: 'b', role: 'assistant' }], calls), '')
  assert.equal(
    turnStyle(false, undefined, history, [{ anchor: 'a', entries: [{ cue: 'hey' }] }]),
    ''
  )
  assert.equal(clean('（耳机里传来（很轻的）闷笑）嗯。'), '嗯。')
})

test('call boundary remains visible after follow-ups without editing stored chat', () => {
  const history = [
    { role: 'user', id: 'q', content: '刚才说到哪里了' },
    { role: 'assistant', id: 'a' },
    { role: 'user', id: 'text', content: '继续' },
  ]
  const calls = [{ entries: [{ messageId: 'q' }, { messageId: 'a' }] }]
  const marked = markPastCalls(history, calls)
  assert.match(marked[0].content, /已挂断/)
  assert.equal(history[0].content, '刚才说到哪里了')
  assert.equal(marked[2], history[2])
  assert.equal(markPastCalls(history, []), history)
  assert.equal(markPastCalls([history[0], { id: 'other' }], calls)[0], history[0])
})

test('call boundaries bracket each call once; text and stored blocks stay intact', () => {
  const q = (id) => ({ role: 'user', id, content: id })
  const a = (id) => ({ role: 'assistant', id, blocks: [{ type: 'text', text: id }] })
  const c = (id, ids) => ({ id, entries: ids.map((messageId) => ({ messageId })) })
  const history = [q('u'), a('a'), q('v'), a('b'), q('w'), a('c')]
  const copy = structuredClone(history)
  const result = markPastCalls(history, [c('one', ['u', 'a', 'v', 'b']), c('two', ['w', 'c'])])
  assert.match(result[0].content, /语音通话开始/)
  assert.equal(result[1].blocks.length, 1)
  assert.equal(result[2].content, 'v')
  assert.match(result[3].blocks.at(-1).text, /语音通话结束/)
  assert.match(result[4].content, /语音通话开始/)
  assert.match(result[5].blocks.at(-1).text, /已挂断/)
  assert.deepEqual(history, copy)
  assert.match(
    turnStyle(false, undefined, history, [{ endedAt: 1, anchor: 'c', entries: [{ cue: '你好' }] }]),
    /仅有问候/
  )
})
