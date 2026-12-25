import { Download, Play, Square } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { api, type ProfilePatch, type Voice } from '@/api'
import { errorText } from '@/components/format'
import { useTitle } from '@/components/hooks'
import { Button, Card, cx, ErrorState, Field, IconButton, inputClass, Modal, PageHeader, Segmented, Skeleton } from '@/components/ui'
import { queryClient, useMe, useVoices } from '@/app/session'
import { applyTheme } from '@/app/theme'
import { GuestNote } from '@/features/auth/GuestNote'
import { PlanAndUsage } from '@/features/billing/Upgrade'
import { SPEEDS } from '@/features/player/Controls'

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <Card title={title} className="mb-4">{children}</Card>
)

function VoicePicker({ legend, hint, voices, selected, onSelect }: { legend: string; hint: string; voices: Voice[]; selected: string | null; onSelect: (id: string) => void }) {
  const preview = useRef<{ stop(): void } | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => () => preview.current?.stop(), [])
  const fallback = voices.find((v) => v.is_default && v.available) ?? voices.find((v) => v.available)
  const chosen = voices.find((v) => v.id === selected)
  const gone = !!selected && (!chosen || !chosen.available)
  const active = gone || !selected ? fallback?.id : selected

  const toggle = async (id: string) => {
    preview.current?.stop()
    setError(null)
    if (playing === id) return setPlaying(null)
    try {
      const p = await api.previewVoice(id)
      preview.current = p
      await p.play()
      setPlaying(id)
      window.setTimeout(() => setPlaying((x) => (x === id ? null : x)), 5000)
    } catch (e) {
      setPlaying(null)
      setError(errorText(e))
    }
  }

  return (
    <fieldset className="mb-6">
      <legend className="font-semibold">{legend}</legend>
      <p className="mb-2 text-sm text-text-3">{hint}</p>
      {gone && <p role="status" className="mb-2 rounded-md bg-warning-soft p-2 text-sm text-warning">This voice is no longer available. Using {fallback?.name} instead.</p>}
      {voices.map((v) => (
        <div key={v.id} className={cx('mb-1.5 flex items-center gap-2 rounded-lg border px-3 transition-colors', active === v.id ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong')}>
          <label className={cx('flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2', !v.available && 'opacity-60')}>
            <input type="radio" name={legend} disabled={!v.available} checked={active === v.id} onChange={() => onSelect(v.id)} className="accent-[var(--accent)]" />
            <span className="min-w-0">
              <span className="block font-medium">{v.name} <span className="text-sm font-normal capitalize text-text-3">{v.gender}</span></span>
              <span className="block text-sm text-text-2">{v.available ? v.description : 'This voice is no longer available'}</span>
            </span>
          </label>
          <IconButton label={`${playing === v.id ? 'Stop' : 'Play'} preview of ${v.name}`} disabled={!v.available} onClick={() => void toggle(v.id)}>
            {playing === v.id ? <Square className="size-4" /> : <Play className="size-4" />}
          </IconButton>
        </div>
      ))}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
    </fieldset>
  )
}

export default function Settings() {
  useTitle('Account')
  const me = useMe()
  const voices = useVoices()
  const navigate = useNavigate()
  const [name, setName] = useState(me.data?.name ?? '')
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [confirm, setConfirm] = useState('')
  const user = me.data
  if (!user) return <Skeleton className="h-64" />
  const profile = user.profile

  const save = (patch: ProfilePatch) =>
    api.updateProfile(patch).then((u) => { queryClient.setQueryData(['me'], u); setStatus('Saved'); setError(null) }).catch((e) => setError(errorText(e)))

  const download = () =>
    api.exportAccount().then((blob) => {
      const url = URL.createObjectURL(blob)
      const a = Object.assign(document.createElement('a'), { href: url, download: api.isMock ? 'lysify-demo-data.json' : 'lysify-data.zip' })
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }).catch((e) => setError(errorText(e)))

  const leave = () => { queryClient.clear(); void navigate('/') }

  return (
    <>
      <PageHeader title="Account">{user.guest ? 'Guest' : user.email}</PageHeader>
      <GuestNote className="mb-6" />
      <p role="status" className="-mt-6 mb-2 min-h-6 text-sm text-success">{status}</p>
      {error && <p role="alert" className="text-error">{error}</p>}

      <Section title="Profile">
        <form className="flex max-w-md flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void save({ name: name.trim() || user.name }) }}>
          <div className="min-w-48 flex-1"><Field label="Name"><input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
          <Button type="submit">Save</Button>
        </form>
        <div className="mt-3 grid max-w-md gap-3 sm:grid-cols-2">
          <Field label="Goal"><input className={inputClass} defaultValue={profile.goal ?? ''} onBlur={(e) => void save({ goal: e.target.value.trim() || null })} /></Field>
          <Field label="Exam date"><input type="date" className={inputClass} defaultValue={profile.exam_date ?? ''} onChange={(e) => void save({ exam_date: e.target.value || null })} /></Field>
        </div>
      </Section>

      <Section title="Voice">
        {voices.error ? <ErrorState error={voices.error} retry={() => void voices.refetch()} /> : !voices.data ? <Skeleton className="h-40" /> : (
          <VoicePicker legend="Your tutor’s voice" hint="Used for prepared lessons and live class alike." voices={voices.data.lesson} selected={profile.lesson_voice_id} onSelect={(id) => void save({ lesson_voice_id: id, tutor_voice_id: id })} />
        )}
      </Section>

      <Section title="Playback">
        <p className="mb-1 text-sm font-medium">Speed</p>
        <p className="mb-2 text-sm text-text-3">Your usual pace for lessons and live class. You can change it during a class too.</p>
        <Segmented label="Default playback speed" value={profile.playback_speed} options={SPEEDS.map((s) => ({ value: s, label: `${s}×` }))} onChange={(playback_speed) => void save({ playback_speed })} />
      </Section>

      <Section title="Theme">
        <Segmented label="Theme" value={profile.theme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} onChange={(theme) => { applyTheme(theme); void save({ theme }) }} />
      </Section>

      <Section title="Plan and billing"><PlanAndUsage /></Section>

      <Section title="Your data">
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void download()}><Download aria-hidden className="size-4" /> Download my data</Button>
          {!user.guest && <Button onClick={() => void api.logout().then(leave).catch((e) => setError(errorText(e)))}>Sign out</Button>}
          <Button variant="danger" onClick={() => setDeleting(true)}>{user.guest ? 'Delete everything' : 'Delete my account'}</Button>
        </div>
      </Section>

      {api.demo && (
        <Section title="Demo controls">
          <p className="mb-2 text-sm text-text-3">Only in demo mode. Use these to preview states.</p>
          <div className="flex flex-wrap gap-2">
            {([['Usage 20%', 0.2], ['Usage 85%', 0.85], ['Limit reached', 1]] as const).map(([label, ratio]) => (
              <Button key={label} size="sm" onClick={() => { api.demo!.setUsage(ratio); void queryClient.invalidateQueries() }}>{label}</Button>
            ))}
            <Button size="sm" onClick={() => api.demo!.expireSession()}>Expire session</Button>
            <Button size="sm" onClick={() => { api.demo!.returningStudent(); void queryClient.invalidateQueries(); void navigate('/app') }}>Returning student</Button>
            <Button size="sm" onClick={() => { api.demo!.reset(); leave() }}>Reset demo</Button>
          </div>
        </Section>
      )}

      <Modal open={deleting} onClose={() => { setDeleting(false); setConfirm('') }} title={user.guest ? 'Delete everything?' : 'Delete your account?'}>
        <p>This permanently deletes your documents, lessons, conversations and progress. Download your data first if you want a copy.</p>
        <div className="mt-4"><Field label="Type DELETE to confirm"><input className={inputClass} value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field></div>
        <div className="mt-4 flex justify-end gap-2">
          <Button onClick={() => setDeleting(false)}>Cancel</Button>
          <Button variant="danger" disabled={confirm !== 'DELETE'} onClick={() => void api.deleteAccount().then(leave).catch((e) => setError(errorText(e)))}>Delete</Button>
        </div>
      </Modal>
    </>
  )
}
