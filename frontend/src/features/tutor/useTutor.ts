import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type Citation, type MessagePart, type TutorIntent } from '@/api'
import { queryClient } from '@/app/session'

export interface ChatTurn {
  key: string
  question: string
  parts: MessagePart[]
  citations: Citation[]
  status: 'thinking' | 'streaming' | 'done' | 'stopped' | 'error'
  error?: string
  messageId?: string
  notCovered?: boolean
  reported?: boolean
  intent: TutorIntent
  selection?: string
}

export interface AskOptions { intent: TutorIntent; text: string; selection?: string }

export function useTutor(documentId: string, lessonId: string | null, sentenceId: string | null, conversationId: string | null = null) {
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const conversation = useRef<string | null>(conversationId)
  const abort = useRef<AbortController | null>(null)
  const sentence = useRef(sentenceId)
  sentence.current = sentenceId

  // Load history when opening an existing conversation.
  useEffect(() => {
    conversation.current = conversationId
    if (!conversationId) return
    let live = true
    void api.conversation(conversationId).then((c) => {
      if (!live) return
      const loaded: ChatTurn[] = []
      for (const m of c.messages) {
        if (m.role === 'student') loaded.push({ key: m.id, question: m.parts.map((p) => p.text).join(' '), parts: [], citations: [], status: 'done', intent: 'ask' })
        else Object.assign(loaded[loaded.length - 1] ?? {}, { parts: m.parts, citations: m.citations, messageId: m.id, notCovered: m.not_covered })
      }
      setTurns(loaded)
    })
    return () => void (live = false)
  }, [conversationId])

  useEffect(() => () => abort.current?.abort(), [])

  const ask = useCallback(
    async ({ intent, text, selection }: AskOptions, replaceKey?: string) => {
      abort.current?.abort()
      const controller = new AbortController()
      abort.current = controller
      const key = replaceKey ?? crypto.randomUUID?.() ?? String(Date.now())
      const turn: ChatTurn = { key, question: text, parts: [], citations: [], status: 'thinking', intent, selection }
      setTurns((all) => (replaceKey ? all.map((t) => (t.key === key ? turn : t)) : [...all, turn]))
      const update = (change: (t: ChatTurn) => Partial<ChatTurn>) => setTurns((all) => all.map((t) => (t.key === key ? { ...t, ...change(t) } : t)))
      try {
        await api.tutorMessage(
          { conversation_id: conversation.current, document_id: documentId, lesson_id: lessonId, sentence_id: sentence.current, intent, text, selection },
          (event) => {
            if (event.type === 'delta')
              update((t) => {
                const last = t.parts[t.parts.length - 1]
                const parts = last?.source === event.source ? [...t.parts.slice(0, -1), { ...last, text: last.text + event.text }] : [...t.parts, { source: event.source, text: event.text }]
                return { parts, status: 'streaming' }
              })
            else if (event.type === 'citation') update((t) => ({ citations: [...t.citations, event.citation] }))
            else if (event.type === 'done') {
              conversation.current = event.conversation_id
              update(() => ({ status: 'done', messageId: event.message_id, notCovered: event.not_covered }))
              void queryClient.invalidateQueries({ queryKey: ['usage'] })
            } else update(() => ({ status: 'error', error: event.message }))
          },
          controller.signal,
        )
      } catch (error) {
        if (controller.signal.aborted) update(() => ({ status: 'stopped' }))
        else {
          if (error instanceof ApiError && error.status === 402) window.dispatchEvent(new CustomEvent('lysifi:session', { detail: 'out_of_time' }))
          update(() => ({ status: 'error', error: error instanceof Error ? error.message : 'Something went wrong.' }))
        }
      }
    },
    [documentId, lessonId],
  )

  const stop = useCallback(() => abort.current?.abort(), [])
  const markReported = useCallback((key: string) => setTurns((all) => all.map((t) => (t.key === key ? { ...t, reported: true } : t))), [])
  const busy = turns.some((t) => t.status === 'thinking' || t.status === 'streaming')
  return { turns, ask, stop, busy, markReported }
}
