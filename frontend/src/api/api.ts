import type { VoiceSession } from '@/audio/types'
import type * as T from './types'

/** Every network operation the UI can perform. client.ts and mock.ts implement it. */
export interface Api {
  readonly isMock: boolean
  signIn(returnTo: string): Promise<void>
  signInOptions(): Promise<T.SignInOptions>
  /** Start without an account. The caller has confirmed the age and the terms. */
  startAsGuest(source: string): Promise<T.User>
  /** One anonymous count; never who. */
  tally(name: string, source: string): Promise<void>
  contact(message: string, email: string): Promise<void>
  me(): Promise<T.User>
  logout(): Promise<void>
  updateProfile(patch: T.ProfilePatch): Promise<T.User>
  deleteAccount(): Promise<void>
  exportAccount(): Promise<Blob>

  documents(cursor?: string): Promise<T.DocumentList>
  document(id: T.ID): Promise<T.Document>
  createDocument(input: T.NewDocument, onUploadProgress?: (percent: number) => void, password?: string): Promise<T.Document>
  updateDocument(id: T.ID, patch: { title?: string; folder?: string | null; favorite?: boolean; retry?: boolean; password?: string; brief?: string }): Promise<T.Document>
  deleteDocument(id: T.ID): Promise<void>
  documentEvents(id: T.ID, onStatus: (status: T.ProcessingStatus) => void): () => void
  outline(documentId: T.ID): Promise<T.Outline>
  documentPage(documentId: T.ID, n: number): Promise<T.DocumentPage>
  lesson(id: T.ID): Promise<T.Lesson>
  lessonAudio(id: T.ID): Promise<T.LessonAudio>
  recap(documentId: T.ID, part?: number): Promise<T.Recap>
  /** Starts making the recap in the background if it is not made yet. */
  startRecap(documentId: T.ID, force?: boolean, part?: number, minutes?: number): Promise<T.Recap>
  /** The lengths on offer, and how a total for the full video would be split. Costs nothing. */
  videoPlan(documentId: T.ID, minutes?: number): Promise<T.VideoPlan>
  /** The full video: one entry per chapter. */
  lecture(documentId: T.ID): Promise<T.Lecture>
  /** Starts making every chapter's video in the background. */
  startLecture(documentId: T.ID, force?: boolean, minutes?: number): Promise<T.Lecture>
  shareVideo(documentId: T.ID, part?: number): Promise<{ path: string }>
  stopSharing(documentId: T.ID, part?: number): Promise<void>
  /** Public: our own example videos, and one shared video by its link. */
  exampleVideos(): Promise<{ items: T.ExampleVideo[] }>
  sharedVideo(name: string): Promise<T.SharedVideo>
  saveLessonProgress(id: T.ID, progress: T.LessonProgress): Promise<void>

  tutorMessage(request: T.TutorRequest, onEvent: (event: T.TutorEvent) => void, signal: AbortSignal): Promise<void>
  reportMessage(messageId: T.ID, reason: string): Promise<void>
  conversations(): Promise<T.Page<T.ConversationSummary>>
  conversation(id: T.ID): Promise<T.Conversation>

  createQuiz(request: T.QuizRequest): Promise<T.Quiz>
  quiz(id: T.ID): Promise<T.Quiz>
  answerQuiz(id: T.ID, answers: T.QuizAnswer[]): Promise<T.QuizResult>
  generateFlashcards(documentId: T.ID, chapterId?: T.ID): Promise<T.Page<T.Flashcard>>
  flashcards(): Promise<T.Page<T.Flashcard>>
  reviewFlashcard(id: T.ID, grade: T.ReviewGrade): Promise<void>

  progress(): Promise<T.Progress>
  activity(): Promise<T.Page<T.Activity>>
  voices(): Promise<T.Voices>
  previewVoice(id: T.ID): Promise<{ play(): Promise<void>; stop(): void }>
  plans(): Promise<T.PlanList>
  usage(): Promise<T.Usage>
  checkout(request: T.CheckoutRequest): Promise<T.Redirect>
  billingPortal(): Promise<T.Redirect>

  voiceSession(params: T.VoiceParams): VoiceSession

  /** Present only in mock mode, for previewing states. */
  readonly demo?: {
    setUsage(ratio: number): void
    expireSession(): void
    returningStudent(): void
    reset(): void
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}
