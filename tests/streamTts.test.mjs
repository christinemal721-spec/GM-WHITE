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
