/**
 * Mock implementation of the API. All sample data lives in this file.
 * State is kept in localStorage so a demo student can "come back tomorrow".
 */
import { createMockSession, type MockScript } from '@/audio/mockSession'
import { ApiError, type Api } from './api'
import type * as T from './types'

const MB = 1024 * 1024
const LIMITS: T.UploadLimits = { max_bytes: 50 * MB, max_pages: 600 }
const STORE_KEY = 'lysify-demo-v1'
const now = () => new Date().toISOString()
const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString()
const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms))
const uid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 9)}`

/* ------------------------------------------------------------------ content */

type Block = Partial<T.Sentence> & { text: string; page: number }
interface LessonContent { id: string; title: string; minutes: number; blocks: (Block | Block[])[] }
interface BookContent { chapters: { id: string; title: string; lessons: LessonContent[] }[]; pages: number }

const p = (page: number, ...texts: string[]): Block[] => texts.map((text) => ({ text, page }))

const atpDiagram =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 170" font-family="sans-serif" font-size="15"><rect width="440" height="170" fill="#fff"/><g fill="none" stroke="#4f3fc4" stroke-width="2"><rect x="30" y="62" width="110" height="46" rx="8"/><rect x="300" y="62" width="110" height="46" rx="8"/><path d="M130 60C180 20 260 20 310 60M310 112C260 152 180 152 130 112"/><path d="M297 55l13 5-4-13M143 117l-13-5 4 13"/></g><g fill="#1c1b19" text-anchor="middle"><text x="85" y="90">ATP</text><text x="355" y="90">ADP + Pi</text><text x="220" y="22">energy released for work</text><text x="220" y="163">energy from food</text></g></svg>',
  )

const CELL: BookContent = {
  pages: 512,
  chapters: [
    {
      id: 'ch_energy',
      title: 'Energy and metabolism',
      lessons: [
        {
          id: 'les_atp',
          title: 'Why cells need ATP',
          minutes: 9,
          blocks: [
            { kind: 'heading', text: 'The cell’s energy currency', page: 42 },
            p(42, 'Every cell has to pay for its work: building proteins, pumping ions and moving cargo.', 'It rarely pays with glucose directly.', 'Instead it uses a small molecule called adenosine triphosphate, or ATP.'),
            p(42, 'ATP carries three phosphate groups in a row.', 'The negative charges on those groups repel each other, so the molecule is easier to break apart than to keep together.'),
            { kind: 'equation', latex: '\\mathrm{ATP} + \\mathrm{H_2O} \\rightarrow \\mathrm{ADP} + \\mathrm{P_i} \\qquad \\Delta G^{\\circ\\prime} \\approx -30.5\\ \\mathrm{kJ/mol}', text: 'ATP plus water gives ADP plus inorganic phosphate, releasing about 30.5 kilojoules per mole under standard conditions.', page: 43 },
            p(43, 'This reaction is called hydrolysis.', 'The energy does not come from one bond snapping on its own.', 'It comes from the products being more stable than the reactants.'),
            { kind: 'image', image_url: atpDiagram, alt: 'Cycle diagram: ATP becomes ADP plus phosphate, releasing energy for work; energy from food rebuilds ATP.', text: 'The ATP cycle: spent ADP is recharged using energy from food.', page: 43 },
            p(44, 'Cells couple hydrolysis to reactions that would not happen alone.', 'Often a phosphate group is transferred to another molecule, which makes that molecule more reactive.', 'A resting adult recycles roughly their own body weight in ATP every day.'),
          ],
        },
        {
          id: 'les_glyc',
          title: 'Glycolysis: splitting glucose',
          minutes: 12,
          blocks: [
            { kind: 'heading', text: 'Ten steps in the cytoplasm', page: 47 },
            p(47, 'Glycolysis splits one six-carbon glucose into two three-carbon molecules of pyruvate.', 'It happens in the cytoplasm and does not need oxygen.'),
            p(48, 'The pathway first spends two ATP to prime the sugar.', 'Later steps make four ATP, so the net gain is two ATP per glucose.', 'Two molecules of NAD plus are also reduced to NADH.'),
            {
              kind: 'table',
              rows: [['Per glucose', 'Used', 'Made', 'Net'], ['ATP', '2', '4', '2'], ['NADH', '0', '2', '2'], ['Pyruvate', '0', '2', '2']],
              text: 'Net yield per glucose: two ATP, two NADH and two pyruvate.',
              page: 48,
            },
            p(49, 'The enzyme phosphofructokinase controls the pace of the pathway.', 'When ATP is plentiful it slows down, so the cell does not burn sugar it does not need.'),
          ],
        },
        {
          id: 'les_krebs',
          title: 'The Krebs cycle',
          minutes: 14,
          blocks: [
            { kind: 'heading', text: 'Finishing off the carbon', page: 53 },
            p(53, 'Pyruvate enters the mitochondrion and loses one carbon as carbon dioxide, forming acetyl-CoA.', 'Acetyl-CoA joins a four-carbon molecule, oxaloacetate, to make citrate.'),
            p(54, 'Over the next steps two more carbons leave as carbon dioxide and oxaloacetate is rebuilt.', 'Each turn yields three NADH, one FADH2 and one ATP or GTP.', 'Because one glucose gives two acetyl-CoA, the cycle turns twice.'),
          ],
        },
        {
          id: 'les_etc',
          title: 'The electron transport chain',
          minutes: 15,
          blocks: [
            p(58, 'NADH and FADH2 hand their electrons to a chain of proteins in the inner mitochondrial membrane.', 'As electrons move along, protons are pumped into the intermembrane space.', 'Protons flow back through ATP synthase, which turns and builds ATP.', 'Oxygen accepts the electrons at the end and becomes water.'),
            { kind: 'equation', latex: '\\mathrm{C_6H_{12}O_6} + 6\\,\\mathrm{O_2} \\rightarrow 6\\,\\mathrm{CO_2} + 6\\,\\mathrm{H_2O}', text: 'Overall, glucose plus six oxygen gives six carbon dioxide and six water.', page: 59 },
          ],
        },
      ],
    },
    {
      id: 'ch_photo',
      title: 'Photosynthesis',
      lessons: [
        { id: 'les_light', title: 'Light-dependent reactions', minutes: 13, blocks: [] },
        { id: 'les_calvin', title: 'The Calvin cycle', minutes: 11, blocks: [] },
      ],
    },
    {
      id: 'ch_membrane',
      title: 'Membranes and transport',
      lessons: [
        { id: 'les_osmosis', title: 'Diffusion and osmosis', minutes: 10, blocks: [] },
        { id: 'les_active', title: 'Active transport', minutes: 9, blocks: [] },
      ],
    },
  ],
}

const ALGO: BookContent = {
  pages: 38,
  chapters: [
    {
      id: 'ch_search',
      title: 'Searching',
      lessons: [
        {
          id: 'les_binary',
          title: 'Binary search',
          minutes: 8,
          blocks: [
            p(3, 'Binary search finds a value in a sorted list by halving the range on every step.', 'If the list is not sorted, the method gives wrong answers.'),
            { kind: 'code', language: 'python', code: 'def binary_search(items, target):\n    low, high = 0, len(items) - 1\n    while low <= high:\n        mid = (low + high) // 2\n        if items[mid] == target:\n            return mid\n        if items[mid] < target:\n            low = mid + 1\n        else:\n            high = mid - 1\n    return -1', text: 'The code keeps a low and a high index and checks the middle item until the range is empty.', page: 4 },
            { kind: 'equation', latex: 'T(n) = T(n/2) + O(1) = O(\\log n)', text: 'The running time grows with the logarithm of the list length.', page: 5 },
          ],
        },
        { id: 'les_hash', title: 'Hash tables', minutes: 12, blocks: [] },
      ],
    },
  ],
}

/** Builds a simple one-chapter plan from pasted or plain text, so demo uploads of text are real. */
function bookFromText(id: string, title: string, text: string): BookContent {
  const paragraphs = text.split(/\n\s*\n/).map((s) => s.replace(/^#+\s*/, '').trim()).filter(Boolean)
  const lessons: LessonContent[] = []
  for (let i = 0; i < paragraphs.length; i += 5) {
    const group = paragraphs.slice(i, i + 5)
    const n = lessons.length + 1
    lessons.push({
      id: `${id}_l${n}`,
      title: group[0]!.split(/[.!?\n]/)[0]!.slice(0, 60) || `Part ${n}`,
      minutes: Math.max(1, Math.round(group.join(' ').split(/\s+/).length / 140)),
      blocks: group.map((g) => p(Math.floor(i / 5) + 1, ...(g.match(/[^.!?]+[.!?]*\s*/g) ?? [g]).map((s) => s.trim()))),
    })
  }
  return { pages: Math.max(1, lessons.length), chapters: [{ id: `${id}_c1`, title, lessons }] }
}

const QUESTIONS: Record<'cell' | 'algo', (T.Question & { answer: number; explanation: string; page: number })[]> = {
  cell: [
    { id: 'q1', topic: 'ATP', prompt: 'Why does ATP hydrolysis release usable energy?', choices: ['A single high-energy bond explodes', 'The products are more stable than the reactants', 'Water adds energy to the molecule', 'ADP is larger than ATP'], answer: 1, explanation: 'Energy is released because ADP and phosphate together are more stable than ATP and water.', page: 43 },
    { id: 'q2', topic: 'Glycolysis', prompt: 'What is the net ATP gain of glycolysis per glucose?', choices: ['1', '2', '4', '36'], answer: 1, explanation: 'Four ATP are made but two are spent first.', page: 48 },
    { id: 'q3', topic: 'Glycolysis', prompt: 'Where does glycolysis take place?', choices: ['Mitochondrial matrix', 'Nucleus', 'Cytoplasm', 'Inner membrane'], answer: 2, explanation: 'Glycolysis runs in the cytoplasm and needs no oxygen.', page: 47 },
    { id: 'q4', topic: 'Krebs cycle', prompt: 'How many times does the Krebs cycle turn per glucose?', choices: ['Once', 'Twice', 'Three times', 'Six times'], answer: 1, explanation: 'One glucose gives two acetyl-CoA, one per turn.', page: 54 },
    { id: 'q5', topic: 'Electron transport', prompt: 'What is the final electron acceptor in the chain?', choices: ['Carbon dioxide', 'NAD+', 'Oxygen', 'Water'], answer: 2, explanation: 'Oxygen accepts the electrons and becomes water.', page: 58 },
    { id: 'q6', topic: 'ATP', prompt: 'How do cells use ATP to drive an unfavorable reaction?', choices: ['By heating the cytoplasm', 'By coupling it to hydrolysis, often by transferring a phosphate', 'By storing ATP in the nucleus', 'By turning ATP into glucose'], answer: 1, explanation: 'Phosphate transfer makes the other molecule more reactive.', page: 44 },
  ],
  algo: [
    { id: 'a1', topic: 'Binary search', prompt: 'What must be true of a list before binary search works?', choices: ['It is short', 'It is sorted', 'It has no zeros', 'Its length is a power of two'], answer: 1, explanation: 'Halving only makes sense when order tells you which half to keep.', page: 3 },
    { id: 'a2', topic: 'Binary search', prompt: 'What is the time complexity of binary search?', choices: ['O(1)', 'O(n)', 'O(log n)', 'O(n log n)'], answer: 2, explanation: 'Each step halves the range.', page: 5 },
  ],
}

const CARDS: { front: string; back: string; topic: string; page: number }[] = [
  { front: 'What does ATP stand for?', back: 'Adenosine triphosphate.', topic: 'ATP', page: 42 },
  { front: 'What is ATP hydrolysis?', back: 'ATP reacting with water to give ADP and inorganic phosphate, releasing energy.', topic: 'ATP', page: 43 },
  { front: 'Net products of glycolysis per glucose?', back: '2 ATP, 2 NADH and 2 pyruvate.', topic: 'Glycolysis', page: 48 },
  { front: 'Which enzyme sets the pace of glycolysis?', back: 'Phosphofructokinase.', topic: 'Glycolysis', page: 49 },
  { front: 'What joins oxaloacetate to form citrate?', back: 'Acetyl-CoA.', topic: 'Krebs cycle', page: 53 },
]

interface Answer { match: RegExp; material: string; general?: string; page: number; quote: string; sentence?: string }
const ANSWERS: Answer[] = [
  { match: /glycolysis|glucose|pyruvate/i, material: 'Glycolysis splits one glucose into two pyruvate in the cytoplasm. It spends two ATP and makes four, so the cell nets two ATP and two NADH.', page: 48, quote: 'the net gain is two ATP per glucose' },
  { match: /why|energy|bond|hydroly|release/i, material: 'The energy does not come from one bond snapping. It comes from ADP and phosphate being more stable than ATP and water, partly because the crowded negative charges on ATP get to separate.', general: 'Breaking any bond costs energy. The release comes from the new, more favorable arrangement that forms afterward.', page: 43, quote: 'products being more stable than the reactants' },
  { match: /atp|adenosine|phosphate/i, material: 'ATP is the cell’s energy currency: an adenosine with three phosphate groups. Splitting off one phosphate releases energy the cell can spend.', page: 42, quote: 'a small molecule called adenosine triphosphate' },
  { match: /krebs|citric|acetyl|cycle/i, material: 'In the Krebs cycle acetyl-CoA joins oxaloacetate to make citrate. Each turn gives three NADH, one FADH2 and one ATP or GTP, and it turns twice per glucose.', page: 54, quote: 'the cycle turns twice' },
  { match: /oxygen|electron|chain|proton|synthase/i, material: 'Electrons from NADH and FADH2 move along the chain, protons are pumped across the membrane, and their flow back through ATP synthase builds ATP. Oxygen takes the electrons at the end.', page: 58, quote: 'Oxygen accepts the electrons at the end' },
  { match: /binary|search|sorted|log/i, material: 'Binary search checks the middle item of a sorted list and throws away the half that cannot contain the target. That is why it takes logarithmic time.', page: 3, quote: 'halving the range on every step' },
]

const VOICES: T.Voices = {
  lesson: [
    { id: 'v_maren', name: 'Maren', gender: 'female', description: 'Warm and unhurried. Good for long chapters.', available: true, is_default: true },
    { id: 'v_idris', name: 'Idris', gender: 'male', description: 'Clear and steady, with crisp terms.', available: true, is_default: false },
    { id: 'v_sol', name: 'Sol', gender: 'neutral', description: 'Bright and quick for review.', available: false, is_default: false },
  ],
  tutor: [
    { id: 't_june', name: 'June', gender: 'female', description: 'Patient and encouraging.', available: true, is_default: true },
    { id: 't_theo', name: 'Theo', gender: 'male', description: 'Direct, asks good follow-ups.', available: true, is_default: false },
  ],
}

const PLANS: T.PlanList = {
  items: [
    { id: 'free', name: 'Free', price_cents: 0, tutor_seconds_per_month: 3600, extra: null },
    { id: 'student', name: 'Student', price_cents: 999, tutor_seconds_per_month: 40 * 3600, extra: { seconds: 20 * 3600, price_cents: 499 } },
  ],
  next_cursor: null,
  payments_enabled: false,
}

/* -------------------------------------------------------------------- state */

interface StoredDoc extends Omit<T.Document, 'status' | 'progress' | 'current_lesson_id' | 'current_lesson_title'> {
  book: 'cell' | 'algo' | 'text'
  text?: string
  started: number
  scanned: boolean
  failure: T.ProcessingErrorCode | null
}
interface State {
  signedIn: boolean
  user: T.User
  docs: StoredDoc[]
  lessons: Record<string, T.LessonProgress>
  conversations: T.Conversation[]
  quizzes: Record<string, T.Quiz>
  history: T.Progress['recent_quizzes']
  cards: T.Flashcard[]
  activity: T.Activity[]
  usedSeconds: number
  streak: number
}

const freshUser = (): T.User => ({
  id: 'u_demo',
  name: 'Alex Rivera',
  email: 'alex@example.com',
  avatar_url: null,
  age_confirmed: false,
  terms_accepted_at: null,
  onboarded: false,
  profile: { studying: null, goal: null, exam_date: null, styles: [], lesson_voice_id: null, tutor_voice_id: null, playback_speed: 1, theme: 'system' },
})
const fresh = (): State => ({ signedIn: false, user: freshUser(), docs: [], lessons: {}, conversations: [], quizzes: {}, history: [], cards: [], activity: [], usedSeconds: 0, streak: 0 })

const sampleDoc = (id: string, book: 'cell' | 'algo', title: string, started: number): StoredDoc => ({
  id, book, title, started, kind: 'pdf', pages: book === 'cell' ? 512 : 38, size_bytes: (book === 'cell' ? 31 : 2) * MB,
  folder: book === 'cell' ? 'Biology' : 'Computer science', favorite: false, created_at: new Date(started).toISOString(), last_opened_at: null, scanned: false, failure: null, notice: null,
})

/* ------------------------------------------------------------------ factory */

export function createMockApi(): Api {
  let state: State = load()

  function load(): State {
    try {
      const raw = localStorage.getItem(STORE_KEY)
      if (raw) return JSON.parse(raw) as State
    } catch {
      /* storage unavailable: keep state in memory */
    }
    return fresh()
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state))
    } catch {
      /* ignore */
    }
  }

  const bookOf = (d: StoredDoc): BookContent => (d.book === 'cell' ? CELL : d.book === 'algo' ? ALGO : bookFromText(d.id, d.title, d.text ?? ''))
  /** Sample lesson IDs are shared by every copy of a sample book. */
  function findLesson(id: string) {
    for (const d of state.docs) {
      for (const c of bookOf(d).chapters) {
        const l = c.lessons.find((x) => x.id === id)
        if (l) return { doc: d, chapter: c, lesson: l }
      }
    }
    throw new ApiError(404, 'not_found', 'That lesson no longer exists.')
  }
  function getDoc(id: string) {
    const d = state.docs.find((x) => x.id === id)
    if (!d) throw new ApiError(404, 'not_found', 'That document no longer exists.')
    return d
  }

  const STAGES: [T.ProcessingStage, number][] = [['uploading', 900], ['reading', 1800], ['chapters', 1500], ['lesson_plan', 1600]]
  function statusOf(d: StoredDoc): T.ProcessingStatus {
    let elapsed = Date.now() - d.started
    const total = STAGES.reduce((a, [, ms]) => a + ms, 0)
    const percent = Math.min(100, Math.round((elapsed / total) * 100))
    for (const [stage, ms] of STAGES) {
      if (elapsed < ms) return { stage, percent, error: null, scanned_pages: d.scanned && stage !== 'uploading' }
      elapsed -= ms
      if (stage === 'reading' && d.failure) {
        const message = d.failure === 'password_protected' ? 'This file is password-protected. Enter the password so Lysify can read it.' : 'Something went wrong while reading this file.'
        return { stage: 'failed', percent: 35, error: { code: d.failure, message }, scanned_pages: false }
      }
    }
    return { stage: 'ready', percent: 100, error: null, scanned_pages: d.scanned }
  }

  function toDocument(d: StoredDoc): T.Document {
    const lessons = bookOf(d).chapters.flatMap((c) => c.lessons)
    const done = lessons.filter((l) => state.lessons[l.id]?.status === 'learned').length
    const current = lessons.find((l) => state.lessons[l.id]?.status !== 'learned') ?? lessons[0]
    const { book: _b, text: _t, started: _s, scanned: _c, failure: _f, ...rest } = d
    return { ...rest, status: statusOf(d), progress: lessons.length ? done / lessons.length : 0, current_lesson_id: current?.id ?? null, current_lesson_title: current?.title ?? null }
  }

  function log(kind: T.ActivityKind, title: string, detail: string, document_id: string | null, lesson_id: string | null) {
    const last = state.activity[0]
    if (last && last.kind === kind && last.lesson_id === lesson_id && last.title === title) last.at = now()
    else state.activity.unshift({ id: uid('act'), kind, title, detail, at: now(), document_id, lesson_id })
    if (!state.streak) state.streak = 1
    save()
  }

  const limit = () => 3600
  const addUsage = (s: number) => {
    state.usedSeconds += s
    save()
    return { used_seconds: state.usedSeconds, limit_seconds: limit() }
  }
  const requireTime = () => {
    if (state.usedSeconds >= limit()) throw new ApiError(402, 'out_of_time', 'You have used all your tutor time for this month.')
  }

  function sentencesOf(l: LessonContent): T.Sentence[] {
    let n = 0
    const blocks = l.blocks.length ? l.blocks : [p(1, 'This sample lesson has a place in the plan but no written content in demo mode.', 'Open “Why cells need ATP” or “Binary search” to try a full lesson.')]
    return blocks.flatMap((block, paragraph) => (Array.isArray(block) ? block : [block]).map((b) => ({ kind: 'text' as const, ...b, id: `${l.id}_s${++n}`, paragraph })))
  }

  function composeAnswer(req: T.TutorRequest): { parts: T.MessagePart[]; citations: T.Citation[]; not_covered: boolean } {
    const doc = getDoc(req.document_id)
    const lesson = req.lesson_id ? findLesson(req.lesson_id).lesson : bookOf(doc).chapters[0]?.lessons[0]
    const sentences = lesson ? sentencesOf(lesson) : []
    const at = sentences.find((s) => s.id === req.sentence_id) ?? sentences.find((s) => s.kind === 'text') ?? sentences[0]
    const cite = (s: T.Sentence): T.Citation => ({ document_id: doc.id, page: s.page, quote: s.text, sentence_id: s.id })
    const body = sentences.filter((s) => s.kind === 'text')
    const material = (text: string, list: T.Citation[], general?: string) => ({
      parts: [{ source: 'material' as const, text }, ...(general ? [{ source: 'general' as const, text: general }] : [])],
      citations: list,
      not_covered: false,
    })

    if (req.intent.startsWith('summary_') || req.intent === 'summarize_section') {
      const all = req.intent === 'summary_chapter' ? bookOf(doc).chapters.find((c) => c.lessons.some((l) => l.id === lesson?.id))?.lessons.filter((l) => l.blocks.length).flatMap(sentencesOf).filter((s) => s.kind === 'text') ?? body : body
      const picked = req.intent === 'summary_detailed' || req.intent === 'summary_chapter' ? all : all.filter((_, i) => i % 3 === 0).slice(0, 4)
      const text = req.intent === 'summary_takeaways' ? picked.map((s) => `• ${s.text}`).join('\n') : picked.map((s) => s.text).join(' ')
      return material(text, picked.slice(0, 3).map(cite))
    }
    if (req.intent === 'quiz_me') return material(`Here is one: ${doc.book === 'algo' ? 'why must the list be sorted before binary search works?' : 'where does the energy released by ATP hydrolysis actually come from?'} Type your answer and I will check it.`, at ? [cite(at)] : [])
    if (req.intent === 'what_next') {
      const lessons = bookOf(doc).chapters.flatMap((c) => c.lessons)
      const next = lessons[lessons.findIndex((l) => l.id === lesson?.id) + 1]
      return material(next ? `Next in your plan is “${next.title}”, about ${next.minutes} minutes. Before you move on, try explaining this lesson back to me in two sentences.` : 'That was the last lesson in this plan. A practice test would be a good next step.', [])
    }
    if (req.intent === 'explain_simpler' && at) return material(`In plain words: ${at.text}`, [cite(at)], 'Think of ATP as a charged battery. The cell uses the charge, then recharges the same battery with energy from food.')
    if (req.intent === 'example' && at) return material(`Your material is talking about this: “${at.text}”`, [cite(at)], 'An everyday example: when a muscle fiber contracts, motor proteins spend one ATP for each small step they take.')

    const query = `${req.selection ?? ''} ${req.text}`
    const found = ANSWERS.find((a) => a.match.test(query) && (doc.book === 'algo') === /binary/.test(a.match.source))
    if (found && doc.book !== 'text') return material(found.material, [{ document_id: doc.id, page: found.page, quote: found.quote }], found.general)
    if (doc.book === 'text') {
      const words = query.toLowerCase().match(/[a-z]{5,}/g) ?? []
      const hit = bookOf(doc).chapters[0]?.lessons.flatMap(sentencesOf).find((s) => words.some((w) => s.text.toLowerCase().includes(w)))
      if (hit) return material(hit.text, [cite(hit)])
    }
    return { parts: [{ source: 'general', text: 'The demo tutor only knows a few sample topics, so it cannot answer that one from general knowledge. The live tutor would, and would label it like this.' }], citations: [], not_covered: true }
  }

  function voiceScript(params: T.VoiceParams): MockScript {
    const doc = getDoc(params.document_id)
    const algo = doc.book === 'algo'
    const cite = (page: number, quote: string): T.Citation => ({ document_id: doc.id, page, quote })
    if (doc.book === 'text') {
      return {
        turns: [{ tutor: 'The demo voice session only has a script for the sample books. You can still type a question to see how a reply looks.' }],
        typedReply: 'In the live product I would answer that from your pasted text and show the page.',
        summary: { text: 'A short demo session with your own text.', topics_covered: [doc.title], topics_to_revise: [] },
      }
    }
    if (params.mode === 'oral_check') {
      return {
        turns: algo
          ? [
              { tutor: 'Quick check. Why does binary search need a sorted list?', student: 'Because you compare with the middle and then know which half the value is in.' },
              { tutor: 'That is right. You explained why order lets you discard half. That topic is marked as learned.', verdict: { right: 'Order tells you which half to keep.', missing: 'Nothing important.', passed: true } },
            ]
          : [
              { tutor: 'Quick check. In your own words, why does breaking down ATP release energy?', student: 'Because there is a high energy bond, and when it breaks the energy comes out.', citation: cite(43, 'products being more stable than the reactants') },
              { tutor: 'You are right that hydrolysis releases energy the cell can use. What is missing: breaking a bond takes energy. The release comes from ADP and phosphate being more stable than ATP. I have marked this for revision.', verdict: { right: 'ATP hydrolysis releases usable energy.', missing: 'The products are more stable than the reactants; bond breaking itself costs energy.', passed: false } },
              { tutor: 'One more. What happens to ADP afterward?', student: 'It gets a phosphate added back using energy from food.' },
              { tutor: 'Exactly. That is the full cycle, with the right energy source.', verdict: { right: 'ADP is recharged with a phosphate using energy from food.', missing: 'Nothing important.', passed: true } },
            ],
        typedReply: 'Thanks, I have noted your typed answer. Let me know when you want the next question.',
        summary: algo
          ? { text: 'You answered the question on sorted input correctly.', topics_covered: ['Binary search'], topics_to_revise: [] }
          : { text: 'You know what the ATP cycle does. The reason hydrolysis releases energy needs another pass.', topics_covered: ['ATP cycle', 'Why hydrolysis releases energy'], topics_to_revise: ['Why hydrolysis releases energy'] },
      }
    }
    return {
      turns: algo
        ? [
            { tutor: 'Let us look at binary search. You keep a low and a high index, check the middle, and throw away half the list each time.', student: 'What if the list is not sorted?', citation: cite(3, 'If the list is not sorted') },
            { tutor: 'Then the method can throw away the half that holds your value, so the answer may be wrong. Does that make sense?' },
          ]
        : [
            { tutor: 'Let us start with why cells need ATP. Cells rarely pay for work with glucose directly. They use a small molecule with three phosphate groups, and splitting one off releases energy.', student: 'Wait, why does splitting it release energy?', interrupts: true, citation: cite(42, 'It rarely pays with glucose directly') },
            { tutor: 'Good question. It is not one bond exploding. ADP and phosphate are simply more stable than ATP and water. Can you guess why three phosphates in a row are crowded?', student: 'Because they are all negatively charged?', citation: cite(43, 'products being more stable than the reactants') },
            { tutor: 'Yes. Like charges repel, so separating them relieves that strain. Shall we move on to how the cell uses that energy?' },
          ],
      typedReply: 'Your material says the cell couples that reaction to work, often by transferring a phosphate group to another molecule.',
      summary: algo
        ? { text: 'We covered how binary search halves a sorted range.', topics_covered: ['Binary search'], topics_to_revise: [] }
        : { text: 'We covered what ATP is and why hydrolysis releases energy. You asked a sharp question about the source of that energy.', topics_covered: ['ATP structure', 'Hydrolysis'], topics_to_revise: ['Why hydrolysis releases energy'] },
    }
  }

  function returningStudent() {
    state = fresh()
    state.signedIn = true
    state.user = { ...freshUser(), onboarded: true, age_confirmed: true, terms_accepted_at: daysAgo(9) }
    state.docs = [sampleDoc('doc_cell', 'cell', 'Principles of Cell Biology (sample)', Date.now() - 9 * 86400000), sampleDoc('doc_algo', 'algo', 'Algorithms lecture notes (sample)', Date.now() - 4 * 86400000)]
    state.docs[0]!.last_opened_at = daysAgo(1)
    state.lessons = { les_atp: { status: 'learned' }, les_glyc: { status: 'needs_revision', sentence_id: 'les_glyc_s4' }, les_binary: { status: 'learned' } }
    state.usedSeconds = 1520
    state.streak = 3
    state.history = [{ id: 'quiz_old', title: 'Energy and metabolism', score: 4, total: 6, taken_at: daysAgo(1) }]
    state.activity = [
      { id: 'a1', kind: 'oral_check', title: 'Oral check: Glycolysis', detail: '1 topic to revise', at: daysAgo(1), document_id: 'doc_cell', lesson_id: 'les_glyc' },
      { id: 'a2', kind: 'lesson', title: 'Why cells need ATP', detail: 'Lesson completed', at: daysAgo(2), document_id: 'doc_cell', lesson_id: 'les_atp' },
      { id: 'a3', kind: 'upload', title: 'Algorithms lecture notes (sample)', detail: 'Lesson plan ready', at: daysAgo(4), document_id: 'doc_algo', lesson_id: null },
    ]
    save()
  }

  const topics = (status: T.LessonStatus): T.Topic[] =>
    state.docs.flatMap((d) => bookOf(d).chapters.flatMap((c) => c.lessons).filter((l) => state.lessons[l.id]?.status === status).map((l) => ({ id: `${d.id}_${l.id}`, name: l.title, document_id: d.id, lesson_id: l.id, document_title: d.title })))

  return {
    isMock: true,
    demo: {
      setUsage(ratio) {
        state.usedSeconds = Math.round(limit() * ratio)
        save()
      },
      expireSession() {
        state.signedIn = false
        save()
        window.dispatchEvent(new CustomEvent('lysify:session', { detail: 'unauthorized' }))
      },
      returningStudent,
      reset() {
        state = fresh()
        save()
      },
    },

    async signIn(returnTo) {
      await wait(900)
      state.signedIn = true
      save()
      if (import.meta.env.VITE_PREVIEW !== 'true') location.assign(returnTo)
    },
    async signInOptions() {
      return { google: true, guest: true, code: false, guest_seconds: 1200 }
    },
    async startAsGuest() {
      await wait(300)
      state.signedIn = true
      Object.assign(state.user, { guest: true, onboarded: true, age_confirmed: true, terms_accepted_at: now() })
      save()
      return structuredClone(state.user)
    },
    async tally() {},
    async contact() {
      await wait(200)
    },
    async shareVideo() {
      return { path: '/watch/demo' }
    },
    async stopSharing() {},
    async exampleVideos() {
      return { items: [] }
    },
    async sharedVideo() {
      throw new ApiError(404, 'not_found', 'Not found.')
    },
    async me() {
      await wait(80)
      if (!state.signedIn) throw new ApiError(401, 'unauthorized', 'Please sign in.')
      return structuredClone(state.user)
    },
    async logout() {
      state.signedIn = false
      save()
    },
    async updateProfile(patch) {
      await wait(150)
      const { name, age_confirmed, accept_terms, onboarded, ...profile } = patch
      const u = state.user
      if (name !== undefined) u.name = name
      if (age_confirmed !== undefined) u.age_confirmed = age_confirmed
      if (accept_terms) u.terms_accepted_at = now()
      if (onboarded !== undefined) u.onboarded = onboarded
      u.profile = { ...u.profile, ...profile }
      save()
      return structuredClone(u)
    },
    async deleteAccount() {
      await wait(600)
      state = fresh()
      save()
    },
    async exportAccount() {
      await wait(400)
      return new Blob([JSON.stringify({ demo: true, exported_at: now(), ...state }, null, 2)], { type: 'application/json' })
    },

    async documents() {
      await wait()
      return { items: state.docs.map(toDocument).sort((a, b) => b.created_at.localeCompare(a.created_at)), next_cursor: null, limits: LIMITS }
    },
    async document(id) {
      await wait(120)
      return toDocument(getDoc(id))
    },
    async createDocument(input, onProgress, password) {
      let doc: StoredDoc
      if ('sample' in input) {
        const existing = state.docs.find((d) => d.id === 'doc_cell')
        if (existing) return toDocument(existing)
        doc = sampleDoc('doc_cell', 'cell', 'Principles of Cell Biology (sample)', Date.now())
      } else if ('text' in input) {
        doc = { ...sampleDoc(uid('doc'), 'cell', input.title, Date.now()), book: 'text', text: input.text, kind: 'text', folder: null, size_bytes: input.text.length }
        doc.pages = bookOf(doc).pages
      } else {
        const { file } = input
        const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
        const kinds: Record<string, T.DocumentKind> = { pdf: 'pdf', docx: 'docx', pptx: 'pptx', txt: 'txt', md: 'md', markdown: 'md', png: 'image', jpg: 'image', jpeg: 'image' }
        const kind = kinds[ext]
        if (!kind) throw new ApiError(415, 'unsupported', 'That file type is not supported.')
        if (file.size > LIMITS.max_bytes) throw new ApiError(413, 'too_large', 'That file is larger than the 50 MB limit.')
        const plain = kind === 'txt' || kind === 'md'
        const algo = /algo|code|computer/i.test(file.name)
        doc = {
          ...sampleDoc(uid('doc'), algo ? 'algo' : 'cell', file.name.replace(/\.[^.]+$/, ''), Date.now()),
          kind, folder: null, size_bytes: file.size,
          scanned: kind === 'image' || /scan|handwrit/i.test(file.name),
          failure: /locked|password/i.test(file.name) && !password ? 'password_protected' : /fail/i.test(file.name) ? 'processing_failed' : null,
          notice: plain ? null : 'Demo mode cannot read your file. The lesson plan below is sample content, not your material.',
        }
        if (plain) {
          doc.book = 'text'
          doc.text = await file.text()
          doc.pages = bookOf(doc).pages
        }
      }
      for (const percent of [25, 60, 100]) {
        await wait(150)
        onProgress?.(percent)
      }
      state.docs.push(doc)
      log('upload', doc.title, 'Added to your library', doc.id, null)
      return toDocument(doc)
    },
    async updateDocument(id, patch) {
      await wait(150)
      const d = getDoc(id)
      const { retry, password, ...rest } = patch
      Object.assign(d, rest)
      if (retry || password) {
        d.failure = null
        d.started = Date.now() - 900
      }
      save()
      return toDocument(d)
    },
    async deleteDocument(id) {
      await wait(200)
      state.docs = state.docs.filter((d) => d.id !== id)
      state.conversations = state.conversations.filter((c) => c.document_id !== id)
      state.cards = state.cards.filter((c) => c.document_id !== id)
      state.activity = state.activity.filter((a) => a.document_id !== id)
      save()
    },
    documentEvents(id, onStatus) {
      const timer = window.setInterval(() => {
        const d = state.docs.find((x) => x.id === id)
        if (!d) return window.clearInterval(timer)
        const status = statusOf(d)
        onStatus(status)
        if (status.stage === 'ready' || status.stage === 'failed') window.clearInterval(timer)
      }, 300)
      return () => window.clearInterval(timer)
    },
    async recap() {
      return { status: 'none', title: '', total: 0, scenes: [] }
    },
    async startRecap() {
      return { status: 'none', title: '', total: 0, scenes: [] }
    },
    async videoPlan(_id, minutes) {
      const total = minutes ?? 12
      return { topics: 6, recap: { min: 2, default: 4, max: 30 }, full: { min: 3, default: 12, max: 30, minutes: total, videos: [{ part: 0, title: 'Chapter 1', minutes: total / 2, topics: 3 }, { part: 1, title: 'Chapter 2', minutes: total / 2, topics: 3 }] } }
    },
    async lecture() {
      return { making: false, minutes: null, parts: [] }
    },
    async startLecture() {
      return { making: false, minutes: null, parts: [] }
    },
    async outline(id) {
      await wait(150)
      return {
        document_id: id,
        chapters: bookOf(getDoc(id)).chapters.map((c) => ({ id: c.id, title: c.title, lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, minutes: l.minutes, status: state.lessons[l.id]?.status ?? 'not_started' })) })),
      }
    },
    async documentPage(id, n) {
      await wait(150)
      const book = bookOf(getDoc(id))
      const sentences = book.chapters.flatMap((c) => c.lessons).filter((l) => l.blocks.length).flatMap(sentencesOf).filter((s) => s.page === n)
      const paragraphs = new Map<string, string>()
      for (const s of sentences) {
        const key = `${s.id.split('_s')[0]}:${s.paragraph}`
        const text = s.kind === 'code' ? s.code! : s.kind === 'table' ? s.rows!.map((r) => r.join('   ')).join('\n') : s.text
        paragraphs.set(key, `${paragraphs.get(key) ?? ''} ${text}`.trim())
      }
      return { number: n, total: book.pages, heading: sentences.find((s) => s.kind === 'heading')?.text ?? null, paragraphs: paragraphs.size ? [...paragraphs.values()] : ['This page has no sample text in demo mode.'], image_url: null }
    },
    async lesson(id) {
      await wait()
      const { doc, chapter, lesson } = findLesson(id)
      const saved = state.lessons[id] ?? {}
      doc.last_opened_at = now()
      save()
      return {
        id, document_id: doc.id, chapter_id: chapter.id, chapter_title: chapter.title, title: lesson.title, minutes: lesson.minutes,
        status: saved.status ?? 'not_started', sentences: sentencesOf(lesson), position_sentence_id: saved.sentence_id ?? null,
        bookmarked_sentence_ids: saved.bookmarked_sentence_ids ?? [], highlighted_sentence_ids: saved.highlighted_sentence_ids ?? [],
      }
    },
    async lessonAudio(id) {
      requireTime()
      await wait(150)
      return { chunks: sentencesOf(findLesson(id).lesson).map((s) => ({ url: 'speech:', sentence_ids: [s.id], duration_ms: Math.max(1600, s.text.split(' ').length * 380) })) }
    },
    async saveLessonProgress(id, progress) {
      const before = state.lessons[id]?.status
      state.lessons[id] = { ...state.lessons[id], ...progress }
      const { doc, lesson } = findLesson(id)
      if (progress.status === 'learned' && before !== 'learned') log('lesson', lesson.title, 'Lesson completed', doc.id, id)
      save()
    },

    async tutorMessage(req, onEvent, signal) {
      requireTime()
      const pause = async (ms: number) => {
        await wait(ms)
        if (signal.aborted) throw new DOMException('Stopped', 'AbortError')
      }
      await pause(900)
      if (/\bfail\b/i.test(req.text)) return onEvent({ type: 'error', code: 'server_error', message: 'The tutor could not finish that answer.' })
      const answer = composeAnswer(req)
      for (const part of answer.parts) {
        for (const word of part.text.split(/(?<= )/)) {
          await pause(28)
          onEvent({ type: 'delta', text: word, source: part.source })
        }
      }
      answer.citations.forEach((citation) => onEvent({ type: 'citation', citation }))
      let conversation = state.conversations.find((c) => c.id === req.conversation_id)
      if (!conversation) {
        conversation = { id: uid('con'), document_id: req.document_id, lesson_id: req.lesson_id, title: req.text.slice(0, 60), updated_at: now(), messages: [] }
        state.conversations.unshift(conversation)
      }
      const reply: T.Message = { id: uid('msg'), role: 'tutor', ...answer, created_at: now() }
      conversation.messages.push({ id: uid('msg'), role: 'student', parts: [{ source: 'material', text: req.text }], citations: [], not_covered: false, created_at: now() }, reply)
      conversation.updated_at = now()
      addUsage(20)
      if (!req.intent.startsWith('summary_')) log('question', req.text.slice(0, 60), 'Asked the tutor', req.document_id, req.lesson_id)
      onEvent({ type: 'done', message_id: reply.id, conversation_id: conversation.id, not_covered: answer.not_covered })
    },
    async reportMessage() {
      await wait(300)
    },
    async conversations() {
      await wait()
      return { items: state.conversations.map(({ messages: _m, ...c }) => c), next_cursor: null }
    },
    async conversation(id) {
      await wait()
      const c = state.conversations.find((x) => x.id === id)
      if (!c) throw new ApiError(404, 'not_found', 'That conversation no longer exists.')
      return structuredClone(c)
    },

    async createQuiz(req) {
      await wait(700)
      const d = getDoc(req.document_id)
      if (d.book === 'text') throw new ApiError(422, 'demo_only', 'Demo mode only has quiz questions for the sample books.')
      const pool = QUESTIONS[d.book].slice(0, req.count)
      const lesson = req.lesson_id ? findLesson(req.lesson_id).lesson.title : null
      const quiz: T.Quiz = { id: uid('quiz'), document_id: d.id, title: lesson ?? d.title, difficulty: req.difficulty, practice_test: req.practice_test, questions: pool.map(({ answer: _a, explanation: _e, page: _p, ...q }) => q) }
      state.quizzes[quiz.id] = quiz
      save()
      return quiz
    },
    async quiz(id) {
      await wait()
      const q = state.quizzes[id]
      if (!q) throw new ApiError(404, 'not_found', 'That quiz no longer exists.')
      return q
    },
    async answerQuiz(id, answers) {
      await wait(250)
      const quiz = state.quizzes[id]!
      const all = [...QUESTIONS.cell, ...QUESTIONS.algo]
      const results = answers.map((a) => {
        const q = all.find((x) => x.id === a.question_id)!
        return { question_id: q.id, correct: q.answer === a.choice_index, correct_index: q.answer, explanation: q.explanation, citation: { document_id: quiz.document_id, page: q.page, quote: q.explanation } }
      })
      if (answers.length === quiz.questions.length) {
        state.history.unshift({ id, title: quiz.title, score: results.filter((r) => r.correct).length, total: results.length, taken_at: now() })
        log('quiz', `Quiz: ${quiz.title}`, `${results.filter((r) => r.correct).length} of ${results.length} correct`, quiz.document_id, null)
      }
      return { results }
    },
    async generateFlashcards(documentId) {
      await wait(900)
      const d = getDoc(documentId)
      if (d.book === 'text') throw new ApiError(422, 'demo_only', 'Demo mode only makes flashcards for the sample books.')
      const source = d.book === 'cell' ? CARDS : QUESTIONS.algo.map((q) => ({ front: q.prompt, back: q.choices[q.answer]!, topic: q.topic, page: q.page }))
      const cards = source.map((c) => ({ ...c, id: uid('card'), document_id: d.id, due_at: now() }))
      state.cards = [...state.cards.filter((c) => c.document_id !== d.id), ...cards]
      log('flashcards', `Flashcards: ${d.title}`, `${cards.length} cards`, d.id, null)
      return { items: cards, next_cursor: null }
    },
    async flashcards() {
      await wait()
      return { items: state.cards, next_cursor: null }
    },
    async reviewFlashcard(id, grade) {
      const c = state.cards.find((x) => x.id === id)
      if (c) c.due_at = new Date(Date.now() + (grade === 'know' ? 3 * 86400000 : 0)).toISOString()
      save()
    },

    async progress() {
      await wait()
      const lessons = state.docs.flatMap((d) => bookOf(d).chapters.flatMap((c) => c.lessons))
      const scores = state.history.map((h) => h.score / h.total)
      return {
        lessons_completed: lessons.filter((l) => state.lessons[l.id]?.status === 'learned').length,
        lessons_total: lessons.length,
        tutor_seconds: state.usedSeconds,
        quiz_average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
        recent_quizzes: state.history.slice(0, 5),
        strong_topics: topics('learned'),
        revise_topics: topics('needs_revision'),
        streak_days: state.streak,
      }
    },
    async activity() {
      await wait()
      return { items: state.activity, next_cursor: null }
    },
    async voices() {
      await wait()
      return VOICES
    },
    async previewVoice(id) {
      const voice = [...VOICES.lesson, ...VOICES.tutor].find((v) => v.id === id)!
      const synth = 'speechSynthesis' in window && window.speechSynthesis.getVoices().length ? window.speechSynthesis : null
      return {
        async play() {
          if (!synth) throw new ApiError(0, 'no_audio', 'This browser cannot play the demo voice preview.')
          const u = new SpeechSynthesisUtterance(`Hi, I'm ${voice.name}. Let's work through your material together.`)
          u.pitch = voice.gender === 'male' ? 0.8 : 1.1
          synth.cancel()
          synth.speak(u)
        },
        stop: () => synth?.cancel(),
      }
    },
    async plans() {
      await wait(100)
      return PLANS
    },
    async usage() {
      await wait(80)
      const reset = new Date()
      reset.setMonth(reset.getMonth() + 1, 1)
      return { plan_id: 'free', used_seconds: state.usedSeconds, limit_seconds: limit(), extra_seconds: 0, resets_at: reset.toISOString() }
    },
    async checkout() {
      throw new ApiError(409, 'payments_disabled', 'Payments are coming soon.')
    },
    async billingPortal() {
      throw new ApiError(409, 'payments_disabled', 'Billing is coming soon.')
    },

    voiceSession(params) {
      requireTime()
      const script = voiceScript(params)
      return createMockSession(params.mode, script, {
        tick: addUsage,
        ended() {
          const lesson = params.lesson_id ? findLesson(params.lesson_id).lesson : null
          if (params.mode === 'oral_check' && params.lesson_id) {
            state.lessons[params.lesson_id] = { ...state.lessons[params.lesson_id], status: script.summary.topics_to_revise.length ? 'needs_revision' : 'learned' }
            log('oral_check', `Oral check: ${lesson!.title}`, script.summary.topics_to_revise.length ? '1 topic to revise' : 'Passed', params.document_id, params.lesson_id)
          } else log('question', lesson?.title ?? getDoc(params.document_id).title, 'Voice conversation', params.document_id, params.lesson_id)
        },
      })
    },
  }
}
