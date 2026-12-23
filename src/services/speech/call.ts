import { getVisibleMessages } from '../chat/branches.js'
import { sendMessage, useChatStore } from '../chat/store.js'
import { resolveApiProtocol, useSettings } from '../settings.js'
import { transcribe } from '../api/speech.js'
import { startRecording } from './recorder.js'
import { createEndpoint } from './endpoint.js'
import { stopReadAloud, toggleReadAloud, useReadAloud } from './readAloud.js'

export type Phase =
  | 'connecting'
  | 'listening'
  | 'recognizing'
  | 'answering'
  | 'speaking'
  | 'micFailed'
  | 'speechFailed'
  | 'replyFailed'
  | 'mutedCall'

interface Recognition {
  lang: string
  start(): void
  abort(): void
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void
  onerror: (event: { error: string }) => void
  onend: () => void
}
type RecognitionClass = new () => Recognition

function recognize(signal: AbortSignal) {
  return new Promise<string>((resolve, reject) => {
    const browser = window as Window & {
      SpeechRecognition?: RecognitionClass
      webkitSpeechRecognition?: RecognitionClass
    }
    const Engine = browser.SpeechRecognition ?? browser.webkitSpeechRecognition
    if (!Engine || !window.speechSynthesis) {
      throw new Error('Speech unavailable')
    }
    const engine = new Engine()
    engine.lang = useSettings.getState().locale
    const abort = () => {
      engine.abort()
      resolve('')
    }
    engine.onresult = (event) => {
      resolve(event.results[0][0].transcript)
      engine.abort()
    }
    engine.onerror = (event) =>
      event.error === 'no-speech' ? resolve('') : reject(new Error(event.error))
    engine.onend = () => {
      signal.removeEventListener('abort', abort)
      resolve('')
    }
    signal.addEventListener('abort', abort, { once: true })
    engine.start()
  })
}

async function record(signal: AbortSignal, phase: (p: Phase) => void) {
  const endpoint = createEndpoint()
  let finish!: () => void
  const ready = new Promise<void>((resolve) => {
    finish = resolve
  })
  const recording = await startRecording(finish, endpoint)
  if (signal.aborted) {
    recording.cancel()
    return ''
  }
  phase('listening')
  const abort = () => {
    recording.cancel()
    finish()
  }
  signal.addEventListener('abort', abort, { once: true })
  await ready
  signal.removeEventListener('abort', abort)
  if (signal.aborted || !endpoint.heard) {
    recording.cancel()
    return ''
  }
  const audio = await recording.stop()
  if (!audio || signal.aborted) {
    return ''
  }
  phase('recognizing')
  return transcribe(useSettings.getState().apiKey ?? '', audio, signal)
}

function speak(id: string, text: string, native: boolean, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (native) {
      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = useSettings.getState().locale
      utterance.onend = () => resolve()
      utterance.onerror = reject
      signal.addEventListener(
        'abort',
        () => {
          window.speechSynthesis.cancel()
          resolve()
        },
        { once: true }
      )
      window.speechSynthesis.speak(utterance)
    } else {
      toggleReadAloud(id, text, reject)
      const unsubscribe = useReadAloud.subscribe((state) => {
        if (state.messageId !== id) {
          unsubscribe()
          queueMicrotask(resolve)
        }
      })
      signal.addEventListener(
        'abort',
        () => {
          unsubscribe()
          stopReadAloud()
          resolve()
        },
        { once: true }
      )
    }
  })
}

// Only cancel the stream started by this turn. Wait for its final store update
// before accepting another utterance, even after an interrupt.
export function startCall(id: string, update: (phase: Phase) => void) {
  let closed = false
  let muted = false
  let current: AbortController | undefined
  let state: Phase = 'connecting'
  const phase = (p: Phase) => {
    state = p
    update(p)
  }
  async function loop() {
    while (!closed) {
      if (muted) {
        phase('mutedCall')
        return
      }
      const turn = new AbortController()
      current = turn
      const { signal } = turn
      const native = resolveApiProtocol(useSettings.getState()) === 'openai'
      try {
        phase(native ? 'listening' : 'connecting')
        const text = (await (native ? recognize(signal) : record(signal, phase))).trim()
        if (signal.aborted || !text) {
          continue
        }
        phase('answering')
        if (!sendMessage(id, null, text)) {
          throw new Error('Unavailable')
        }
        const stream = useChatStore.getState().streaming[id]
        if (stream) {
          const abort = () => stream.abort()
          signal.addEventListener('abort', abort, { once: true })
          await new Promise<void>((resolve) => {
            const unsubscribe = useChatStore.subscribe((next) => {
              if (next.streaming[id] !== stream) {
                unsubscribe()
                resolve()
              }
            })
          })
          signal.removeEventListener('abort', abort)
        }
        if (signal.aborted) {
          continue
        }
        const session = useChatStore.getState().sessionCache[id]
        const reply = session && getVisibleMessages(session).at(-1)
        if (reply?.role !== 'assistant' || reply.status !== 'done') {
          throw new Error('Reply failed')
        }
        const answer = reply.blocks
          .map((block) => (block.type === 'text' && !block.isTemplate ? block.text : ''))
          .join(' ')
          .trim()
        if (!answer) {
          continue
        }
        phase('speaking')
        await speak(reply.id, answer, native, signal)
      } catch {
        if (signal.aborted) {
          continue
        }
        phase(
          state === 'answering'
            ? 'replyFailed'
            : state === 'connecting' || state === 'listening'
              ? 'micFailed'
              : 'speechFailed'
        )
        current = undefined
        return
      }
    }
  }
  stopReadAloud()
  void loop()
  return {
    close() {
      closed = true
      current?.abort()
    },
    interrupt() {
      current?.abort()
    },
    mute(value: boolean) {
      muted = value
      if (value && ['connecting', 'listening', 'recognizing'].includes(state)) {
        current?.abort()
      }
      if (!value && state === 'mutedCall') {
        void loop()
      }
    },
  }
}
