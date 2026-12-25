/**
 * The API contract. JSON uses snake_case; IDs are strings; times are ISO 8601.
 * Shapes marked "ADDITION" go beyond the written spec and need backend agreement.
 */
export type ID = string
export type ISODate = string

export interface Page<T> { items: T[]; next_cursor: string | null }
export interface ApiErrorBody { error: { code: string; message: string } }

export type StudyKind = 'college' | 'exam' | 'professional' | 'personal'
export type LearningStyle = 'listening' | 'reading' | 'conversation' | 'quizzes' | 'mix'

export interface Profile {
  studying: StudyKind | null
  goal: string | null
  exam_date: ISODate | null
  styles: LearningStyle[]
  lesson_voice_id: ID | null
  tutor_voice_id: ID | null
  playback_speed: number
  theme: 'system' | 'light' | 'dark'
}

export interface User {
  id: ID
  name: string
  email: string
  avatar_url: string | null
  age_confirmed: boolean
  terms_accepted_at: ISODate | null
  onboarded: boolean
  /** Trying Lysify without an account. */
  guest?: boolean
  profile: Profile
}

/** Which ways in are open right now. */
export interface SignInOptions { google: boolean; guest: boolean; code: boolean; guest_seconds: number }

export type ProfilePatch = Partial<Profile> & {
  name?: string
  age_confirmed?: boolean
  accept_terms?: boolean
  onboarded?: boolean
}

export type DocumentKind = 'pdf' | 'docx' | 'pptx' | 'txt' | 'md' | 'image' | 'text'
export type ProcessingStage = 'uploading' | 'reading' | 'chapters' | 'lesson_plan' | 'ready' | 'failed'
export type ProcessingErrorCode = 'password_protected' | 'too_large' | 'too_many_pages' | 'unsupported' | 'processing_failed'

export interface ProcessingStatus {
  stage: ProcessingStage
  percent: number
  error: { code: ProcessingErrorCode; message: string } | null
  /** Scanned or handwritten pages were found; accuracy varies (beta). */
  scanned_pages: boolean
}

export interface Document {
  /** Made from a study plan: the notes were written by the AI, and `sources` are the web pages it used. */
  from_plan?: boolean
  sources?: { title: string; url: string }[]
  id: ID
  title: string
  kind: DocumentKind
  pages: number
  size_bytes: number
  folder: string | null
  favorite: boolean
  created_at: ISODate
  last_opened_at: ISODate | null
  status: ProcessingStatus
  /** 0..1 across all lessons */
  progress: number
  current_lesson_id: ID | null
  current_lesson_title: string | null
  /** ADDITION: shown when the server could not build the plan from the real file (demo mode). */
  notice: string | null
  /** ADDITION: the student's own words on what they want from this course, and their last class choices. */
  brief?: string
  /** ADDITION: number of photographed pages kept with the course (GET /documents/{id}/photos/{n}). */
  photos?: number
  goal?: string | null
  level?: string | null
}

export interface UploadLimits { max_bytes: number; max_pages: number }
/** ADDITION: GET /documents also returns `limits` so the UI never hard-codes them. */
export type DocumentList = Page<Document> & { limits: UploadLimits }

/** ADDITION: `sample` asks the server to add its built-in sample document. */
export type NewDocument = ({ file: File } | { text: string; title: string; photos?: File[]; /** The text is a study plan to be taught, not material. */ fromPlan?: boolean } | { sample: true }) & { brief?: string }

export type LessonStatus = 'not_started' | 'learned' | 'needs_revision'

export interface LessonSummary { id: ID; title: string; minutes: number; status: LessonStatus }
export interface Chapter { id: ID; title: string; lessons: LessonSummary[] }
export interface Outline { document_id: ID; chapters: Chapter[] }

/** One highlightable, speakable unit. `text` is always the spoken caption. */
export interface Sentence {
  id: ID
  text: string
  page: number
  paragraph: number
  kind: 'text' | 'heading' | 'equation' | 'table' | 'code' | 'image'
  latex?: string
  rows?: string[][]
  code?: string
  language?: string
  image_url?: string
  alt?: string
}

export interface Lesson {
  id: ID
  document_id: ID
  chapter_id: ID
  chapter_title: string
  title: string
  minutes: number
  status: LessonStatus
  sentences: Sentence[]
  /** Resume point */
  position_sentence_id: ID | null
  bookmarked_sentence_ids: ID[]
  highlighted_sentence_ids: ID[]
}

/** PUT /lessons/{id}/progress. Bookmarks and highlights are ADDITIONS. */
export interface LessonProgress {
  sentence_id?: ID
  status?: LessonStatus
  bookmarked_sentence_ids?: ID[]
  highlighted_sentence_ids?: ID[]
}

export interface AudioChunk { url: string; sentence_ids: ID[]; duration_ms: number }
export interface LessonAudio { chunks: AudioChunk[] }

export interface DocumentPage { number: number; total: number; heading: string | null; paragraphs: string[]; image_url: string | null }

export interface Citation { document_id: ID; page: number; quote: string; sentence_id?: ID }

export type AnswerSource = 'material' | 'general'
export interface MessagePart { source: AnswerSource; text: string }

export interface Message {
  id: ID
  role: 'student' | 'tutor'
  parts: MessagePart[]
  citations: Citation[]
  not_covered: boolean
  created_at: ISODate
}

export type TutorIntent =
  | 'ask' | 'explain_simpler' | 'example' | 'why' | 'summarize_section' | 'quiz_me' | 'what_next' | 'explain_selection'
  | 'summary_short' | 'summary_detailed' | 'summary_chapter' | 'summary_takeaways'

export interface TutorRequest {
  conversation_id: ID | null
  document_id: ID
  lesson_id: ID | null
  sentence_id: ID | null
  intent: TutorIntent
  text: string
  selection?: string
}

/** SSE events from POST /tutor/messages: `event:` is the type, `data:` is JSON of the rest. */
export type TutorEvent =
  | { type: 'delta'; text: string; source: AnswerSource }
  | { type: 'citation'; citation: Citation }
  | { type: 'done'; message_id: ID; conversation_id: ID; not_covered: boolean }
  | { type: 'error'; code: string; message: string }

export interface ConversationSummary { id: ID; document_id: ID; lesson_id: ID | null; title: string; updated_at: ISODate }
export interface Conversation extends ConversationSummary { messages: Message[] }

export interface Voice {
  id: ID
  name: string
  gender: 'female' | 'male' | 'neutral'
  description: string
  available: boolean
  is_default: boolean
}
export interface Voices { lesson: Voice[]; tutor: Voice[] }

export type Difficulty = 'easy' | 'medium' | 'hard'
export interface QuizRequest { document_id: ID; chapter_id?: ID; lesson_id?: ID; difficulty: Difficulty; count: number; practice_test: boolean }
export interface Question { id: ID; prompt: string; choices: string[]; topic: string }
export interface Quiz { id: ID; document_id: ID; title: string; difficulty: Difficulty; practice_test: boolean; questions: Question[] }
export interface QuizAnswer { question_id: ID; choice_index: number }
export interface QuestionResult { question_id: ID; correct: boolean; correct_index: number; explanation: string; citation: Citation | null }
export interface QuizResult { results: QuestionResult[] }

export interface Flashcard { id: ID; document_id: ID; front: string; back: string; topic: string; due_at: ISODate; page: number | null }
export type ReviewGrade = 'know' | 'again'

export interface Topic { id: ID; name: string; document_id: ID; lesson_id: ID; document_title: string }
export interface Progress {
  lessons_completed: number
  lessons_total: number
  tutor_seconds: number
  quiz_average: number | null
  recent_quizzes: { id: ID; title: string; score: number; total: number; taken_at: ISODate }[]
  strong_topics: Topic[]
  revise_topics: Topic[]
  streak_days: number
}

export type ActivityKind = 'lesson' | 'question' | 'quiz' | 'oral_check' | 'upload' | 'flashcards'
export interface Activity { id: ID; kind: ActivityKind; title: string; detail: string; at: ISODate; document_id: ID | null; lesson_id: ID | null }

export interface Plan {
  id: ID
  name: string
  price_cents: number
  tutor_seconds_per_month: number
  extra: { seconds: number; price_cents: number } | null
}
/** ADDITION: `payments_enabled` drives the "Coming soon" state. GET /plans must be public. */
export type PlanList = Page<Plan> & { payments_enabled: boolean }

export interface Usage { plan_id: ID; used_seconds: number; limit_seconds: number; extra_seconds: number; resets_at: ISODate }

export type CheckoutRequest = { product: 'plan'; plan_id: ID } | { product: 'extra_hours' }
export interface Redirect { url: string }

export type VoiceMode = 'conversation' | 'oral_check' | 'video'
export type VoiceState =
  | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'paused' | 'interrupted'
  | 'reconnecting' | 'mic_blocked' | 'time_limit' | 'ended'

export interface SessionSummary { text: string; topics_covered: string[]; topics_to_revise: string[] }

/** JSON frames sent by the voice WebSocket. */
export type VoiceServerMessage =
  | { type: 'ready' }
  | { type: 'state'; state: VoiceState }
  | { type: 'transcript'; id: ID; role: 'student' | 'tutor'; text: string; final: boolean; verdict?: { right: string; missing: string; passed: boolean } }
  | { type: 'citation'; citation: Citation }
  | { type: 'clear_audio' }
  | { type: 'usage'; used_seconds: number; limit_seconds: number }
  | { type: 'error'; code: string; message: string }
  | { type: 'ended'; summary: SessionSummary }

/** JSON frames sent by the client. "pause", "resume" and "repeat" are ADDITIONS. */
export type VoiceClientMessage =
  | { type: 'interrupt' }
  | { type: 'mute'; muted: boolean }
  | { type: 'end' }
  | { type: 'text'; text: string }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'repeat' }

export interface VoiceParams { document_id: ID; lesson_id: ID | null; mode: VoiceMode; /** What a video is saying, when the student asks mid-video. */ watching?: string }

/** The animated recap of a course. Each scene is one block (see features/recap/blocks.tsx) with its own narration. */
export interface RecapScene {
  index: number
  block: string
  data: Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any
  narration: string
  seconds: number
  extra: boolean
  sources?: { title: string; url: string }[]
}
/** One chapter of the full video, and how far its making has got. */
export interface LecturePart { part: number; title: string; status: Recap['status']; ready: number; total: number; seconds: number; planned_minutes: number }
export interface Lecture { making: boolean; minutes: number | null; parts: LecturePart[] }
export interface Recap { status: 'none' | 'planning' | 'working' | 'ready' | 'failed'; title: string; total: number; minutes?: number | null; scenes: RecapScene[] }
/** A video anyone with the link can watch. `listed`: one of our own examples. */
export interface SharedVideo { title: string; summary: string; seconds: number; listed: boolean; scenes: RecapScene[] }
export interface ExampleVideo { slug: string; title: string; summary: string; seconds: number }
/** What the length slider offers: the shortest that still covers every topic, a sensible default, and the longest. */
export interface LengthRange { min: number; default: number; max: number }
/** The chosen total for the full video, and how it would be divided into videos. Nothing is made yet. */
export interface VideoPlan { topics: number; recap: LengthRange; full: LengthRange & { minutes: number; videos: { part: number; title: string; minutes: number; topics: number }[] } }
