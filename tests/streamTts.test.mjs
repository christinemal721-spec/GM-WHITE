import assert from 'node:assert/strict'
import test from 'node:test'
import { streamTts, isPlaybackEcho } from '../src/services/speech/streamTts.ts'

function socket(t) {
  const old = globalThis.WebSocket
  let ws
  globalThis.WebSocket = class {
    readyState = 0
    sent = []
    constructor(url, protocols) {
      assert.equal(new URL(url).origin, 'wss://api.deepseek.com')
      assert.equal(url.includes('demoKey'), false)
      assert.deepEqual(protocols, ['tts', 'bearer.demoKey'])
      ws = this
    }
    send(value) {
      this.sent.push(JSON.parse(value))
    }
    close() {
      this.readyState = 3
    }
    open() {
      this.readyState = 1
      this.onopen()
    }
  }
  t.after(() => {
    globalThis.WebSocket = old
  })
  const ctl = new AbortController()
  const pipe = streamTts('demoKey', 'stella', ctl.signal)
  return { ws, pipe, ctl, reader: pipe.audio.getReader() }
}

test('sends completed phrases immediately, then drains remaining speech exactly once', async (t) => {
  const { ws, pipe, reader } = socket(t)
  pipe.write('你好。还', false)
  ws.open()
  assert.deepEqual(ws.sent, [{ event: 'text', text: '你好。' }])
  ws.onmessage({ data: new Uint8Array([1, 2]).buffer })
  assert.deepEqual((await reader.read()).value, new Uint8Array([1, 2]))
  pipe.write('你好。还在', false)
  pipe.write('你好。还在吗', true)
  pipe.write('你好。还在吗', true)
  assert.deepEqual(ws.sent.slice(1), [{ event: 'text', text: '还在吗' }, { event: 'finish_text' }])
  ws.onmessage({ data: JSON.stringify({ event: 'finish', code: 'success' }) })
  assert.ok((await reader.read()).done)
})
test('interruption discards pending speech and closes the connection', async (t) => {
  const { ws, pipe, ctl, reader } = socket(t)
  pipe.write('你好。', false)
  ctl.abort()
  pipe.write('你好。我在。', true)
  assert.equal(ws.readyState, 3)
  assert.equal(ws.sent.length, 0)
  assert.ok((await reader.read()).done)
})
test('connection failure before audio can fall back to HTTP', async (t) => {
  const { ws, reader } = socket(t)
  ws.onerror()
  await assert.rejects(reader.read(), /closed/)
})
test('only long verbatim playback is considered an echo', () => {
  assert.equal(isPlaybackEcho('我想我们可以周六去看海！', '嗯，我想我们可以周六去看海。'), true)
  assert.equal(isPlaybackEcho('去看海', '嗯，我想我们可以周六去看海。'), false)
  assert.equal(
    isPlaybackEcho('等等，我想我们可以周日去看海', '嗯，我想我们可以周六去看海。'),
    false
  )
})

test('prewarmed socket waits for a stable prefix then sends a long sentence exactly once', async (t) => {
  const { ws, pipe, ctl, reader } = socket(t)
  ws.open()
  pipe.write('（耳机里传来一阵极其慵懒而又非常遥远的闷笑', false)
  assert.equal(pipe.submitted, false)
  const text = '今天我去看了你昨天发给我的那本书里面提到的一处景点'
  pipe.write(text, false)
  assert.equal(ws.sent[0].text, text.slice(0, 16))
  pipe.write(text, true)
  assert.equal(ws.sent.map((e) => e.text).join(''), text)
  ctl.abort()
  assert.equal((await reader.read()).done, true)
})

test('a failed prewarm does not disable streaming on the following turn', async (t) => {
  const first = socket(t)
  first.ws.onerror()
  await assert.rejects(first.reader.read())
  assert.equal(first.pipe.closed, true)
  const second = socket(t)
  second.ws.open()
  second.pipe.write('下一句。', true)
  assert.equal(second.ws.sent[0].text, '下一句。')
  second.ctl.abort()
})
