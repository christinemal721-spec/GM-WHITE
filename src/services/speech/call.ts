import { liveMic } from './liveMic.js'
import { streamTts, isPlaybackEcho } from './streamTts.js'
import { resolveApiBase } from '../settings.js'
import { TTS_SAMPLE_RATE } from '../api/speech.js'
import type { CallOutput } from './callOutput.js'
import { UnsupportedSpeech } from '../api/speech.js'
import type { CallEntry } from '../chat/types.js'
import { getVisibleMessages } from '../chat/branches.js'
import { sendMessage, useChatStore } from '../chat/store.js'
import { resolveApiProtocol, useSettings } from '../settings.js'
import { transcribe } from '../api/speech.js'
import { startRecording } from './recorder.js'
import { createEndpoint } from './endpoint.js'
import { stopReadAloud, toggleReadAloud, useReadAloud } from './readAloud.js'

export type Phase =
  | 'unsupportedCall'
  | 'connecting'
  | 'listening'
  | 'recognizing'
  | 'answering'
  | 'preparingSpeech'
  | 'speaking'
  | 'playbackFailed'
  | 'audioTimeoutFailed'
  | 'audioServiceFailed'
  | 'audioRateFailed'
  | 'audioContentFailed'
  | 'micFailed'
  | 'speechFailed'
  | 'replyFailed'
  | 'mutedCall'

async function record(
  signal: AbortSignal,
  phase: (p: Phase) => void,
  activity: () => void,
  mic?: MediaStream
) {
  const endpoint = createEndpoint()
  let finish!: () => void
  const ready = new Promise<void>((resolve) => {
    finish = resolve
  })
  const recording = await startRecording(
    finish,
    {
      get started() {
        return endpoint.started
      },
      push(samples) {
        const done = endpoint.push(samples)
        if (endpoint.started) {
          activity()
        }
        return done
      },
    },
    mic
  )
  if (signal.aborted) {
    recording.cancel()
    return ''
  }
  if (!mic) {
    phase('listening')
  }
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

function serverSpeech(
  id: string,
  text: string,
  signal: AbortSignal,
  playing: () => void,
  output?: CallOutput,
  liveAudio?: ReadableStream<Uint8Array>
) {
  return new Promise<void>((resolve, reject) => {
    // Subscribe first so synchronous synthesis failures also release the listener.
    const unsubscribe = useReadAloud.subscribe((state) => {
      if (state.messageId === id) {
        if (state.status === 'playing') {
          playing()
          clearTimeout(timer)
        }
      } else {
        cleanup()
        queueMicrotask(resolve)
      }
    })
    function cleanup() {
      unsubscribe()
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
    }
    function cancel() {
      cleanup()
      stopReadAloud()
      resolve()
    }
    const timer = setTimeout(() => {
      cleanup()
      stopReadAloud()
      reject(new DOMException('Speech timeout', 'TimeoutError'))
    }, 15000)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      toggleReadAloud(
        id,
        text,
        (error) => {
          cleanup()
          reject(error)
        },
        output,
        liveAudio
      )
    } catch (error) {
      cleanup()
      reject(error)
    }
  })
}

function greeting() {
  const hour = new Date().getHours()
  const en = useSettings.getState().locale === 'en-US'
  if (hour < 5) {
    return en ? 'Hey, I’m here.' : '嗯，我在。'
  }
  if (hour < 12) {
    return en ? 'Good morning. I’m here.' : '早上好啊，我在。'
  }
  if (hour < 18) {
    return en ? 'Good afternoon. I’m here.' : '下午好啊，我在。'
  }
  return en ? 'Good evening. I’m here.' : '晚上好啊，我在。'
}

// Only cancel the stream started by this turn. Wait for its final store update
// before accepting another utterance, even after an interrupt.
export function startCall(
  id: string,
  update: (phase: Phase) => void,
  finish?: (id: string, seconds: number, entries: CallEntry[]) => void,
  output?: CallOutput,
  setup?: {
    mic: MediaStream
    opening: (signal: AbortSignal) => Promise<string>
    stopRing: () => void
    identity: string
  }
) {
  const entries: CallEntry[] = []
  let started: number | undefined
  let retryAudio: { key: string; text: string } | undefined
  let opening = true
  let prompted = false

  let lastActivity = Date.now()
  const activity = () => {
    lastActivity = Date.now()
  }
  async function speak(key: string, text: string, signal: AbortSignal, onStart?: () => void) {
    speakingText = text
    phase('preparingSpeech')
    let logged = false
    const playing = () => {
      if (!signal.aborted && !logged && (key === 'call-opening' || key === 'call-quiet')) {
        logged = true
        entries.push({ cue: text })
      }
      if (!signal.aborted) {
        onStart?.()
        if (!started) {
          setup?.stopRing()
        }
        phase('speaking')
      }
    }
    await serverSpeech(key, text, signal, playing, output)
    if (!signal.aborted && !logged && key === 'call-opening') {
      throw new Error('No opening audio')
    }
  }
  let closed = false
  let muted = false
  let current: AbortController | undefined
  let state: Phase = 'connecting'
  const phase = (p: Phase) => {
    if (p === 'speaking' || p === 'listening') {
      started ??= Date.now()
    }
    if (p !== state) {
      detector?.playback(p === 'speaking')
    }
    state = p
    update(p)
  }
  let detector: ReturnType<typeof liveMic> | undefined
  let speakingText = ''
  let interruptedAudio = ''

  const bargeIn = () => {
    if (closed || muted || !current || state.endsWith('Failed')) {
      return
    }
    if (['speaking', 'answering', 'preparingSpeech'].includes(state)) {
      if (state === 'speaking') {
        interruptedAudio = speakingText
      }
      retryAudio = undefined
      current.abort()
    }
  }
  function incremental(signal: AbortSignal, mark: (stage: string) => void) {
    const settings = useSettings.getState()
    const key = settings.apiKey ?? ''
    if (
      !setup ||
      !output ||
      settings.apiSource !== 'deepseek' ||
      resolveApiBase(settings) !== 'https://api.deepseek.com' ||
      !key ||
      typeof WebSocket === 'undefined'
    ) {
      return
    }
    let pipe: ReturnType<typeof streamTts>
    try {
      pipe = streamTts(key, settings.ttsVoice, signal, mark)
    } catch {
      return
    }
    let playback: Promise<boolean> | undefined
    let played = false
    function write(text: string, done: boolean) {
      if (signal.aborted || pipe.closed || !text) return
      mark('firstText')
      pipe.write(text, done)
      if (!pipe.submitted) return
      if (!playback) {
        phase('preparingSpeech')
        playback = serverSpeech(
          'call-stream',
          '',
          signal,
          () => {
            if (!signal.aborted) {
              mark('playback')
              played = true
              phase('speaking')
            }
          },
          output,
          pipe.audio
        ).then(
          () => true,
          () => {
            pipe?.abort()
            if (!signal.aborted) {
              mark('streamFailed')
            }
            return false
          }
        )
      }
      speakingText = text
    }
    return {
      write,
      stop: () => pipe?.abort(),
      async finish(text: string) {
        write(text, true)
        const complete = await playback
        if (played && !complete && !signal.aborted) {
          throw new Error('Interrupted speech stream')
        }
        return played && complete
      },
    }
  }
  async function loop() {
    while (!closed) {
      if (muted && !retryAudio) {
        phase('mutedCall')
        return
      }
      const turn = new AbortController()
      current = turn
      const { signal } = turn
      if (resolveApiProtocol(useSettings.getState()) !== 'deepseek') {
        phase('unsupportedCall')
        return
      }
      try {
        // Short call cues never impersonate a user or alter the chat history.
        if (opening) {
          opening = false
          if (setup && output && typeof window !== 'undefined' && window.AudioWorkletNode) {
            try {
              detector = liveMic(setup.mic, output.playback(TTS_SAMPLE_RATE), bargeIn, activity)
            } catch {
              /* fallback */
            }
          }
          const hello = setup ? await setup.opening(signal) : greeting()
          if (signal.aborted) {
            continue
          }
          await speak('call-opening', hello, signal)
          if (detector && !signal.aborted) {
            phase('connecting')
            await detector.enable(muted)
            detector.mute(muted)
          }
          activity()
          continue
        }
        if (retryAudio) {
          const { key, text } = retryAudio
          await speak(key, text, signal)
          retryAudio = undefined
          activity()
          continue
        }
        const times: Record<string, number> = {}
        const mark = (stage: string) => {
          times[stage] ??= Math.round(performance.now())
        }
        const capture = new AbortController()
        const cancel = () => capture.abort()
        signal.addEventListener('abort', cancel, { once: true })
        let nudge = false
        let text = ''
        const timer = setInterval(() => {
          if (
            !prompted &&
            state === 'listening' &&
            Date.now() - lastActivity >= 25000 &&
            !muted &&
            !signal.aborted
          ) {
            nudge = true
            cancel()
          }
        }, 500)
        try {
          phase(setup ? 'listening' : 'connecting')
          if (detector?.available) {
            const audio = await detector.take(capture.signal)
            if (audio && !signal.aborted && !muted) {
              mark('speechEnd')
              times.lastVoice = detector.lastVoice
              phase('recognizing')
              text = (await transcribe(useSettings.getState().apiKey ?? '', audio, signal)).trim()
            }
          } else {
            text = (await record(capture.signal, phase, activity, setup?.mic)).trim()
          }
        } finally {
          clearInterval(timer)
          signal.removeEventListener('abort', cancel)
        }
        if (signal.aborted) {
          continue
        }
        if (interruptedAudio) {
          const echo = isPlaybackEcho(text, interruptedAudio)
          interruptedAudio = ''
          if (echo) {
            continue
          }
        }
        if (!text) {
          if (nudge) {
            prompted = true
            const cue =
              useSettings.getState().locale === 'en-US'
                ? 'Take your time. I’m here.'
                : '嗯，我还在。慢慢来。'
            try {
              await speak('call-quiet', cue, signal)
            } catch {
              // A failed optional nudge must not end an otherwise usable call.
              activity()
            }
          }
          continue
        }
        prompted = false
        activity()
        mark('request')
        phase('answering')
        if (
          !sendMessage(
            id,
            null,
            text,
            setup
              ? [
                  setup.identity,
                  entries.some(e => 'messageId' in e)
                    ? '本次语音通话仍在进行中，继续刚才的话题，不重新接听。'
                    : '【语音通话开始】电话刚刚接通，此前的文字聊天或历史通话均早于本次来电。',
                  ...entries
                    .slice(-1)
                    .flatMap((e) =>
                      'cue' in e ? ['你刚才在电话里说过：' + JSON.stringify(e.cue)] : []
                    ),
                ].join('\n')
              : undefined
          )
        ) {
          throw new Error('Unavailable')
        }
        const sent = useChatStore.getState().sessionCache[id]
        if (sent) {
          for (const m of getVisibleMessages(sent).slice(-2)) {
            entries.push({ messageId: m.id })
          }
        }
        const live = incremental(signal, mark)
        const stream = useChatStore.getState().streaming[id]
        if (stream) {
          const abort = () => stream.abort()
          signal.addEventListener('abort', abort, { once: true })
          await new Promise<void>((resolve) => {
            const unsubscribe = useChatStore.subscribe((next) => {
              if (live && next.streaming[id] === stream && !signal.aborted) {
                const session = next.sessionCache[id]
                const reply = session?.messages.at(-1)
                if (reply?.role === 'assistant' && reply.status === 'streaming') {
                  live.write(
                    reply.blocks
                      .map((b) => (b.type === 'text' && !b.isTemplate ? b.text : ''))
                      .join('')
                      .trim(),
                    false
                  )
                }
              }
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
          live?.stop()
          throw new Error('Reply failed')
        }
        mark('firstText')
        const answer = reply.blocks
          .map((block) => (block.type === 'text' && !block.isTemplate ? block.text : ''))
          .join('')
          .trim()
        if (!answer) {
          live?.stop()
          continue
        }
        retryAudio = { key: reply.id, text: answer }
        if (!(await live?.finish(answer)) && !signal.aborted) {
          mark('fallback')
          await speak(reply.id, answer, signal, () => mark('playback'))
        }
        if (!signal.aborted) {
          const base = times.lastVoice || times.speechEnd || times.request
          console.debug(
            '[GM call] elapsed ms',
            Object.fromEntries(Object.entries(times).map(([k, v]) => [k, v - base])),
            { streaming: !!times.firstPCM && !times.fallback }
          )
        }
        retryAudio = undefined
        activity()
      } catch (error) {
        if (signal.aborted) {
          continue
        }
        const status = (error as { status?: number } | null)?.status
        const audioFailure: Phase =
          error instanceof DOMException && error.name === 'TimeoutError'
            ? 'audioTimeoutFailed'
            : status === 429
              ? 'audioRateFailed'
              : status === 400
                ? 'audioContentFailed'
                : status !== undefined || (error as { kind?: string } | null)?.kind === 'network'
                  ? 'audioServiceFailed'
                  : 'playbackFailed'
        const unsupported =
          (state === 'preparingSpeech' || state === 'recognizing') &&
          (status === 404 || status === 405 || status === 501 || error instanceof UnsupportedSpeech)
        phase(
          unsupported
            ? 'unsupportedCall'
            : state === 'speaking' || state === 'preparingSpeech'
              ? audioFailure
              : state === 'answering'
                ? 'replyFailed'
                : state === 'connecting' || state === 'listening'
                  ? 'micFailed'
                  : 'speechFailed'
        )
        detector?.stop()
        current = undefined
        return
      }
    }
  }
  stopReadAloud()
  void loop()
  return {
    close() {
      if (closed) {
        return
      }
      closed = true
      detector?.stop()
      current?.abort()
      if (started !== undefined && entries.length) {
        finish?.(id, Math.max(0, Math.floor((Date.now() - started) / 1000)), entries.slice())
      }
    },
    retry() {
      if (!closed && !current && retryAudio) {
        void loop()
        return true
      }
      return false
    },
    interrupt() {
      retryAudio = undefined
      activity()
      current?.abort()
    },
    mute(value: boolean) {
      activity()
      muted = value
      if (value) {
        interruptedAudio = ''
      }
      detector?.mute(value)
      if (
        value &&
        started !== undefined &&
        ['connecting', 'listening', 'recognizing'].includes(state)
      ) {
        current?.abort()
      }
      if (!value && state === 'mutedCall') {
        void loop()
      }
    },
  }
}
