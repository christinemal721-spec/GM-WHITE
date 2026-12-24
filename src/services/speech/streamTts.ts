// Use one official TTS session per answer. Wait for a complete phrase so that
// partial stage directions and unstable text cannot reach the synthesizer.
export function streamTts(
  key: string,
  voice: string,
  signal: AbortSignal,
  mark?: (stage: string) => void
) {
  const ws = new WebSocket(
    'wss://api.deepseek.com/v1/tools/tts?format=pcm&filter_markdown=true&voice_id=' +
      encodeURIComponent(voice),
    ['tts', 'bearer.' + key]
  )
  ws.binaryType = 'arraybuffer'
  let ctrl!: ReadableStreamDefaultController<Uint8Array>
  let stopped = false,
    final = false,
    finished = false,
    sent = ''
  let timer: ReturnType<typeof setTimeout>
  const pending: string[] = []
  const abort = () => end()
  function end(error?: Error) {
    if (stopped) {
      return
    }
    stopped = true
    clearTimeout(timer)
    signal.removeEventListener('abort', abort)
    ws.onopen = ws.onclose = ws.onmessage = ws.onerror = null
    ws.close()
    if (error) {
      ctrl.error(error)
    } else {
      ctrl.close()
    }
  }
  function arm() {
    clearTimeout(timer)
    timer = setTimeout(() => end(new Error('Voice stream timed out')), 15000)
  }
  const audio = new ReadableStream<Uint8Array>({
    start(controller) {
      ctrl = controller
    },
    cancel() {
      if (!stopped) {
        end(new Error('Stopped'))
      }
    },
  })
  function flush() {
    if (stopped || ws.readyState !== 1 || finished) {
      return
    }
    try {
      for (const text of pending.splice(0)) {
        ws.send(JSON.stringify({ event: 'text', text }))
      }
      if (final) {
        ws.send(JSON.stringify({ event: 'finish_text' }))
        finished = true
      }
    } catch {
      end(new Error('Speech send failed'))
    }
  }
  ws.onopen = () => {
    mark?.('socketOpen')
    flush()
  }
  ws.onerror = ws.onclose = () => end(new Error('Speech connection closed'))
  let received = false
  ws.onmessage = (e) => {
    if (stopped) {
      return
    }
    arm()
    if (e.data instanceof ArrayBuffer) {
      if (!received && e.data.byteLength) {
        received = true
        mark?.('firstPCM')
      }
      ctrl.enqueue(new Uint8Array(e.data))
      return
    }
    try {
      const event = JSON.parse(e.data)
      if (event.event === 'finish') {
        end(
          event.code === 'success' && finished
            ? undefined
            : new Error('Speech synthesis incomplete')
        )
      }
    } catch {
      end(new Error('Unexpected speech response'))
    }
  }
  timer = setTimeout(() => end(new Error('Unused voice stream')), 45000)
  signal.addEventListener('abort', abort, { once: true })
  return {
    audio,
    abort,
    get submitted() {
      return !!sent
    },
    get closed() {
      return stopped
    },
    write(text: string, done: boolean) {
      if (stopped || final) {
        return
      }
      if (!text.startsWith(sent)) {
        end(new Error('Speech prefix changed'))
        return
      }
      const tail = text.slice(sent.length)
      let chunk = tail
      if (!done) {
        const boundary = tail.match(/^[\s\S]*[。！？!?；;\n，,]|^[\s\S]*\.(?=\s)/u)?.[0]
        if (boundary) chunk = boundary
        else if (!sent && !/[（(\[*]/.test(tail)) {
          const prefix = tail.match(
            /^[\p{Script=Han}]{16}(?=[\p{Script=Han}]{4})|^.{18,36}\s(?=\S{2})/u
          )
          if (!prefix) return
          chunk = prefix[0]
        } else return
      }
      if (chunk) {
        if (!sent) {
          mark?.('firstPhrase')
          arm()
        }
        pending.push(chunk)
        sent += chunk
      }
      final = done
      flush()
    },
  }
}

// Reject only long verbatim loopback, never a short acknowledgement.
export function isPlaybackEcho(transcript: string, spoken: string) {
  const normalize = (s: string) => s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '')
  const input = normalize(transcript)
  return input.length >= 10 && normalize(spoken).includes(input)
}
