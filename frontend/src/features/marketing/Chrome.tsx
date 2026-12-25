import { Menu, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ButtonLink, IconButton, Logo } from '@/components/ui'
import { tally } from '@/app/source'

const LINKS = [['/#how', 'How it works'], ['/#features', 'Features'], ['/#pricing', 'Pricing']] as const

/** On the home page, glide to the section instead of jumping, and keep the URL in step. */
function glideTo(e: React.MouseEvent<HTMLAnchorElement>, href: string) {
  const [path, id] = href.split('#')
  if (path !== '/' || !id || window.location.pathname !== '/') return
  const target = document.getElementById(id)
  if (!target) return
  e.preventDefault()
  target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  history.replaceState(null, '', `#${id}`)
}

export function SiteFrame({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  useEffect(() => tally('visit'), [])
  return (
    <>
      <header className="safe-top border-b border-line">
        <div className="mx-auto flex max-w-6xl items-center gap-6 px-5 py-3">
          <Logo />
          <nav aria-label="Site" className="ml-4 hidden gap-6 text-sm font-medium text-text-2 md:flex">
            {LINKS.map(([href, label]) => <a key={href} href={href} onClick={(e) => glideTo(e, href)} className="hover:text-text">{label}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ButtonLink variant="ghost" size="sm" to="/signin" className="max-[380px]:hidden">Sign in</ButtonLink>
            <ButtonLink variant="primary" size="sm" to="/signin">Get started</ButtonLink>
            <IconButton label="Menu" aria-expanded={open} className="md:hidden" onClick={() => setOpen(!open)}>{open ? <X className="size-5" /> : <Menu className="size-5" />}</IconButton>
          </div>
        </div>
        {open && (
          <nav aria-label="Site menu" className="border-t border-line px-5 py-2 md:hidden">
            {LINKS.map(([href, label]) => <a key={href} href={href} onClick={(e) => { glideTo(e, href); setOpen(false) }} className="flex min-h-11 items-center font-medium">{label}</a>)}
            <Link to="/signin" className="flex min-h-11 items-center font-medium">Sign in</Link>
          </nav>
        )}
      </header>
      <main id="main">{children}</main>
      <footer className="safe-bottom border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-sm text-text-3">
          <p>© {new Date().getFullYear()} Lysify</p>
          <nav aria-label="Legal" className="flex gap-5">
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/contact">Contact</Link>
          </nav>
        </div>
      </footer>
    </>
  )
}

export function Legal({ title, updated, intro, sections }: { title: string; updated: string; intro: string; sections: [string, string[]][] }) {
  return (
    <SiteFrame>
      <article className="mx-auto max-w-2xl px-5 py-16">
        <h1 className="text-4xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-sm text-text-3">Last changed {updated}</p>
        <p className="mt-6 text-lg leading-relaxed">{intro}</p>
        {sections.map(([heading, paragraphs]) => (
          <section key={heading} className="mt-9">
            <h2 className="text-xl font-semibold">{heading}</h2>
            {paragraphs.map((text) => <p key={text} className="mt-2.5 leading-relaxed text-text-2">{text}</p>)}
          </section>
        ))}
      </article>
    </SiteFrame>
  )
}
