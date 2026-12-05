import { useSwipe } from '@/components/hooks'
import { AlertCircle, LoaderCircle, X } from 'lucide-react'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { Link, type LinkProps } from 'react-router'

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'
const variants: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent hover:bg-accent-strong',
  secondary: 'border border-line-strong bg-surface text-text hover:bg-hover',
  ghost: 'text-text-2 hover:bg-hover hover:text-text',
  danger: 'border border-error text-error hover:bg-error-soft',
}
const sizes: Record<Size, string> = { sm: 'min-h-8 px-3 text-sm', md: 'min-h-10 px-4', lg: 'min-h-12 px-6 text-base' }
const button = (variant: Variant, size: Size, className?: string) =>
  cx('inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:opacity-50 max-md:min-h-11', variants[variant], sizes[size], className)

export function Button({ variant = 'secondary', size = 'md', busy, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button type="button" {...props} disabled={props.disabled || busy} className={button(variant, size, className)}>
      {busy && <Spinner />}
      {children}
    </button>
  )
}

export function ButtonLink({ variant = 'secondary', size = 'md', className, ...props }: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link {...props} className={button(variant, size, className)} />
}

export function IconButton({ label, children, className, active, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button type="button" aria-label={label} title={label} {...props} className={cx('inline-flex size-10 shrink-0 items-center justify-center rounded-md transition-colors disabled:opacity-40 max-md:size-11', active ? 'bg-accent-soft text-accent-text' : 'text-text-2 hover:bg-hover hover:text-text', className)}>
      {children}
    </button>
  )
}

export const Spinner = ({ className }: { className?: string }) => <LoaderCircle aria-hidden className={cx('size-4 animate-spin', className)} />

export const Loading = ({ label = 'Loading' }: { label?: string }) => (
  <div role="status" className="flex items-center gap-3 p-8 text-text-3">
    <Spinner /> {label}…
  </div>
)

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx('animate-pulse rounded-sm bg-hover', className)} />

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-error-soft p-4 text-error">
      <AlertCircle aria-hidden className="size-5 shrink-0" />
      <p className="min-w-0 flex-1">{error instanceof Error ? error.message : 'Something went wrong.'}</p>
      {retry && (
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-y border-line py-10">
      <h3 className="text-lg font-semibold">{title}</h3>
      {children && <p className="mt-1 max-w-md text-text-2">{children}</p>}
      {action && <div className="mt-4 flex flex-wrap gap-3">{action}</div>}
    </div>
  )
}

export function ProgressBar({ value, label, tone = 'accent' }: { value: number; label: string; tone?: 'accent' | 'warning' | 'error' }) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1 overflow-hidden rounded-full bg-hover">
      <div className={cx('h-full rounded-full transition-[width]', tone === 'accent' ? 'bg-accent' : tone === 'warning' ? 'bg-warning' : 'bg-error')} style={{ width: `${percent}%` }} />
    </div>
  )
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'error'; children: ReactNode }) {
  const tones = { neutral: 'bg-hover text-text-2', accent: 'bg-accent-soft text-accent-text', success: 'bg-success-soft text-success', warning: 'bg-warning-soft text-warning', error: 'bg-error-soft text-error' }
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium', tones[tone])}>{children}</span>
}

export function Segmented<V extends string | number>({ label, value, options, onChange }: { label: string; value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full flex-wrap gap-1 rounded-md bg-sunken p-1">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)} className={cx('min-h-8 rounded-sm px-3 text-sm font-medium max-md:min-h-10', o.value === value ? 'border border-line bg-surface text-text' : 'border border-transparent text-text-2 hover:text-text')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Native <dialog>: focus trapping and Escape come from the browser. */
export function Modal({ open, onClose, title, children, side = 'center', wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; side?: 'center' | 'bottom'; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const swipeAway = useSwipe('down', onClose)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])
  if (!open) return null
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={cx(
        'bg-surface p-0 text-text shadow-float backdrop:bg-scrim',
        side === 'bottom' ? 'mb-0 mt-auto h-[88dvh] max-h-[88dvh] w-full max-w-full rounded-t-2xl' : cx('m-auto max-h-[88dvh] rounded-xl border border-line', wide ? 'w-[min(820px,calc(100vw-32px))]' : 'w-[min(520px,calc(100vw-32px))]'),
      )}
    >
      <div className="flex h-full max-h-[inherit] flex-col">
        {side === 'bottom' && (
          <div {...swipeAway} aria-hidden className="flex h-5 shrink-0 touch-none items-center justify-center">
            <span className="h-1 w-10 rounded-full bg-line-strong" />
          </div>
        )}
        <header {...(side === 'bottom' ? swipeAway : {})} className={cx('flex items-center justify-between gap-3 border-b border-line py-2 pl-5 pr-2', side === 'bottom' && 'touch-none pt-0')}>
          <h2 className="font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X className="size-5" />
          </IconButton>
        </header>
        <div className={cx('safe-bottom min-h-0 flex-1 overflow-y-auto', side === 'center' && 'p-5')}>{children}</div>
      </div>
    </dialog>
  )
}

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight">
      <img src="/favicon.svg" alt="" className="size-7" />
      Lysify
    </Link>
  )
}

export function PageHeader({ title, children, actions }: { title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight md:text-3xl">{title}</h1>
        {children && <p className="mt-1 text-text-2">{children}</p>}
      </div>
      {actions}
    </header>
  )
}

/** A section on a page: the one container style used everywhere. */
export function Card({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-xl border border-line bg-surface p-5 md:p-6', className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export const inputClass = 'min-h-10 w-full min-w-0 rounded-lg border border-line-strong bg-surface px-3 transition-colors placeholder:text-text-3 focus:border-accent focus:outline-none focus:ring-1 focus:ring-accent max-md:min-h-11'

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-text-3">{hint}</span>}
    </label>
  )
}
