import type { VoiceClientMessage, VoiceParams, VoiceServerMessage } from '@/api/types'
import { startCapture, type Capture } from './capture'
import { createPlayback, type Playback } from './playback'
import { createEmitter, type VoiceSession } from './types'

const MAX_RETRIES = 4
/** Mic level above which the student counts as talking over the tutor. */
const BARGE_IN_LEVEL = 0.25

export function createSocketSession(params: VoiceParams): VoiceSession {
  const bus = createEmitter()
  let socket: WebSocket | null = null
  let capture: Capture | null = null
  let playback: Playback | null = null
  let closed = false
  let retries = 0
  let speaking = false
  let loudFrames = 0

  const url = () => {
    const query = new URLSearchParams({ document_id: params.document_id, mode: params.mode })
    if (params.lesson_id) query.set('lesson_id', params.lesson_id)
    if (params.watching) query.set('watching', params.watching)
    return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/voice?${query}`
  }

  let pending: VoiceClientMessage[] = []
  const sendJson = (m: VoiceClientMessage) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(m))
  }

  function connect() {
    socket = new WebSocket(url())
    socket.binaryType = 'arraybuffer'
    socket.onopen = () => {
      pending.forEach(sendJson)
      pending = []
    }
    socket.onmessage = (event: MessageEvent<ArrayBuffer | string>) => {
      if (typeof event.data !== 'string') return playback?.push(event.data)
      const message = JSON.parse(event.data) as VoiceServerMessage
      if (message.type === 'ready') retries = 0
      if (message.type === 'clear_audio') playback?.clear()
      if (message.type === 'state') speaking = message.state === 'speaking'
      if (message.type === 'ended' || (message.type === 'state' && message.state === 'time_limit')) closed = true
      bus.emit(message)
    }
    socket.onclose = () => {
      if (closed) return
      if (retries >= MAX_RETRIES) {
        bus.emit({ type: 'error', code: 'connection_lost', message: 'The connection was lost. Check your network and try again.' })
        return
      }
      bus.emit({ type: 'state', state: 'reconnecting' })
      setTimeout(() => !closed && connect(), 500 * 2 ** retries++)
    }
  }

  return {
    async start() {
      bus.emit({ type: 'state', state: 'connecting' })
      try {
        capture = await startCapture((pcm) => {
          if (socket?.readyState === WebSocket.OPEN) socket.send(pcm)
          // Local barge-in so the tutor stops as soon as the student speaks.
          loudFrames = speaking && (capture?.getLevel() ?? 0) > BARGE_IN_LEVEL ? loudFrames + 1 : 0
          if (loudFrames === 6) {
            playback?.clear()
            sendJson({ type: 'interrupt' })
          }
        })
      } catch (error) {
        const blocked = error instanceof DOMException && ['NotAllowedError', 'NotFoundError', 'SecurityError'].includes(error.name)
        if (blocked) bus.emit({ type: 'state', state: 'mic_blocked' })
        else bus.emit({ type: 'error', code: 'audio_failed', message: 'Audio could not start in this browser.' })
        return
      }
      if (closed) return capture.stop()
      playback = await createPlayback()
      connect()
    },
    send(message) {
      if (message.type === 'mute') capture?.setMuted(message.muted)
      if (message.type === 'interrupt') playback?.clear()
      if (message.type === 'pause') playback?.pause()
      if (message.type === 'resume') playback?.resume()
      // Typing with a blocked microphone: connect on the first typed message.
      if (!socket && message.type === 'text' && !closed) {
        pending.push(message)
        void createPlayback().then((p) => {
          playback = p
          connect()
        })
        return
      }
      if (!socket && message.type === 'end') {
        bus.emit({ type: 'ended', summary: { text: 'The session ended before it started.', topics_covered: [], topics_to_revise: [] } })
        return
      }
      sendJson(message)
    },
    subscribe: bus.subscribe,
    getLevel: () => Math.max(speaking ? (playback?.getLevel() ?? 0) : 0, speaking ? 0 : (capture?.getLevel() ?? 0)),
    close() {
      closed = true
      socket?.close()
      capture?.stop()
      playback?.close()
    },
  }
}
