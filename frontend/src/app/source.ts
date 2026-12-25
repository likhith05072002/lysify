import { api } from '@/api'

const KEY = 'lysify:source'

/** Which site sent this visitor: ?src=… on our own links, else the site that linked here. Kept for this tab only. */
export function source(): string {
  try {
    const known = sessionStorage.getItem(KEY)
    if (known) return known
    const params = new URLSearchParams(location.search)
    let from = params.get('src') ?? params.get('utm_source') ?? ''
    if (!from && document.referrer) {
      const host = new URL(document.referrer).hostname
      if (host !== location.hostname) from = host.replace(/^www\./, '')
    }
    if (!from && location.pathname.startsWith('/watch/')) from = 'share'
    sessionStorage.setItem(KEY, from || 'direct')
    return from || 'direct'
  } catch {
    return 'direct'
  }
}

/** One anonymous tally per visit (this tab, until it closes). Nothing waits for it, and a failure does not matter. */
export function tally(name: 'visit' | 'share_view' | 'share_cta') {
  try {
    if (sessionStorage.getItem(`lysify:told:${name}`)) return
    sessionStorage.setItem(`lysify:told:${name}`, '1')
  } catch {
    return
  }
  void api.tally(name, source()).catch(() => undefined)
}
