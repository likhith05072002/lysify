import { Check, X } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { api, type Difficulty, type Question, type QuestionResult, type Quiz } from '@/api'
import { errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Button, ButtonLink, cx, PageHeader, ProgressBar, Segmented } from '@/components/ui'
import { queryClient } from '@/app/session'
import { DocumentPicker, useStudyDocument } from './DocumentPicker'

export default function QuizPage() {
  useTitle('Quiz')
  const [quiz, setQuiz] = useState<Quiz | null>(null)
  return (
    <>
      <PageHeader title={quiz ? quiz.title : 'Quizzes and practice tests'}>{quiz ? (quiz.practice_test ? 'Practice test: answers at the end.' : `${quiz.difficulty} quiz`) : 'Choose what to be tested on.'}</PageHeader>
      {quiz ? <Run key={quiz.id} quiz={quiz} onNew={() => setQuiz(null)} /> : <Setup onStart={setQuiz} />}
    </>
  )
}

function Setup({ onStart }: { onStart: (q: Quiz) => void }) {
  const [search] = useSearchParams()
  const study = useStudyDocument(search.get('document'), search.get('lesson'))
  const [difficulty, setDifficulty] = useState<Difficulty>('medium')
  const [count, setCount] = useState(5)
  const [test, setTest] = useState<'quiz' | 'test'>('quiz')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const start = () => {
    setBusy(true)
    setError(null)
    api.createQuiz({ document_id: study.documentId, lesson_id: study.lessonId || undefined, difficulty, count, practice_test: test === 'test' })
      .then(onStart)
      .catch((e) => { setError(errorText(e)); setBusy(false) })
  }
  return (
    <div className="space-y-5">
      <DocumentPicker study={study} allLabel="Whole document" />
      {study.documentId && (
        <>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            {([
              ['Format', <Segmented key="f" label="Format" value={test} onChange={setTest} options={[{ value: 'quiz', label: 'Quiz' }, { value: 'test', label: 'Practice test' }]} />],
              ['Difficulty', <Segmented key="d" label="Difficulty" value={difficulty} onChange={setDifficulty} options={[{ value: 'easy', label: 'Easy' }, { value: 'medium', label: 'Medium' }, { value: 'hard', label: 'Hard' }]} />],
              ['Questions', <Segmented key="q" label="Number of questions" value={count} onChange={setCount} options={[3, 5, 10, 20].map((n) => ({ value: n, label: String(n) }))} />],
            ] as const).map(([label, control]) => <div key={label}><p className="mb-1 text-sm font-medium">{label}</p>{control}</div>)}
          </div>
          <Button variant="primary" size="lg" busy={busy} onClick={start}>Start</Button>
          {error && <p role="alert" className="text-error">{error}</p>}
        </>
      )}
    </div>
  )
}

function Run({ quiz, onNew }: { quiz: Quiz; onNew: () => void }) {
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [results, setResults] = useState<Record<string, QuestionResult>>({})
  const [finished, setFinished] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const question = quiz.questions[index]!
  const result = results[question.id]
  const last = index === quiz.questions.length - 1

  async function grade(ids: Question[]) {
    setBusy(true)
    setError(null)
    try {
      const r = await api.answerQuiz(quiz.id, ids.map((q) => ({ question_id: q.id, choice_index: answers[q.id]! })))
      setResults((all) => ({ ...all, ...Object.fromEntries(r.results.map((x) => [x.question_id, x])) }))
      return true
    } catch (e) {
      setError(errorText(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function finish() {
    // The final submission carries every answer so the server can record the score.
    if (await grade(quiz.questions)) {
      setFinished(true)
      void queryClient.invalidateQueries()
    }
  }

  if (finished) {
    const score = quiz.questions.filter((q) => results[q.id]?.correct).length
    const wrong = quiz.questions.filter((q) => !results[q.id]?.correct)
    return (
      <div className="max-w-2xl">
        <p className="text-5xl font-semibold tabular-nums">{score}<span className="text-text-3">/{quiz.questions.length}</span></p>
        <p className="mt-2 text-text-2">{wrong.length ? `Review the ${wrong.length === 1 ? 'one you missed' : `${wrong.length} you missed`}.` : 'All correct. Nothing to review.'}</p>
        <ol className="mt-6 space-y-6">
          {wrong.map((q) => (
            <li key={q.id} className="border-t border-line pt-4">
              <p className="font-semibold">{q.prompt}</p>
              <p className="mt-1 text-error">Your answer: {q.choices[answers[q.id]!]}</p>
              <p className="text-success">Correct: {q.choices[results[q.id]!.correct_index]}</p>
              <p className="mt-1 text-text-2">{results[q.id]!.explanation}{results[q.id]!.citation && ` (p. ${results[q.id]!.citation!.page})`}</p>
            </li>
          ))}
        </ol>
        <div className="mt-8 flex gap-2">
          <Button variant="primary" onClick={onNew}>New quiz</Button>
          <ButtonLink to="/app/progress">See progress</ButtonLink>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-2xl">
      <ProgressBar value={index / quiz.questions.length} label="Quiz progress" />
      <p className="mt-3 text-sm text-text-3">Question {index + 1} of {quiz.questions.length} · {question.topic}</p>
      <fieldset className="mt-2" disabled={!!result}>
        <legend className="text-xl font-semibold">{question.prompt}</legend>
        <div className="mt-4 space-y-2">
          {question.choices.map((choice, i) => {
            const chosen = answers[question.id] === i
            const right = result?.correct_index === i
            return (
              <label key={i} className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-4 py-2 has-focus-visible:outline-2 has-focus-visible:outline-accent', right ? 'border-success bg-success-soft' : result && chosen ? 'border-error bg-error-soft' : chosen ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface')}>
                <input type="radio" name={question.id} className="accent-[var(--accent)]" checked={chosen} onChange={() => setAnswers({ ...answers, [question.id]: i })} />
                <span className="flex-1">{choice}</span>
                {right && <Check aria-label="Correct answer" className="size-5 text-success" />}
                {result && chosen && !right && <X aria-label="Your answer, incorrect" className="size-5 text-error" />}
              </label>
            )
          })}
        </div>
      </fieldset>
      <div aria-live="polite">
        {result && <p className="mt-4 text-text-2"><strong className={result.correct ? 'text-success' : 'text-error'}>{result.correct ? 'Correct. ' : 'Not quite. '}</strong>{result.explanation}</p>}
      </div>
      {error && <p role="alert" className="mt-3 text-error">{error}</p>}
      <div className="mt-6 flex justify-between gap-2">
        <Button variant="ghost" onClick={onNew}>Leave</Button>
        {!quiz.practice_test && !result ? (
          <Button variant="primary" busy={busy} disabled={answers[question.id] === undefined} onClick={() => void grade([question])}>Check answer</Button>
        ) : last ? (
          <Button variant="primary" busy={busy} disabled={answers[question.id] === undefined} onClick={() => void finish()}>See score</Button>
        ) : (
          <Button variant="primary" disabled={answers[question.id] === undefined} onClick={() => setIndex(index + 1)}>Next question</Button>
        )}
      </div>
    </div>
  )
}
