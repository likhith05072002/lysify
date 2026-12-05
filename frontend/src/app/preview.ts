import { router } from './routes'

/** Only for the single-file preview, which may run in a sandboxed frame. */
export function installPreviewShims() {
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target as Element
      // Sandboxed frames can block native form submission, so raise the submit event ourselves.
      const button = target.closest<HTMLButtonElement>('button[type="submit"]')
      if (button?.form) {
        event.preventDefault()
        if (!button.disabled && button.form.reportValidity()) button.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
        return
      }
      const link = target.closest('a')
      const href = link?.getAttribute('href')
      if (!link || !href) return
      // In-page anchors (#pricing, /#how): scroll, going to the landing page first if needed.
      const anchor = /^\/?#([\w-]+)$/.exec(href)?.[1]
      if (anchor) {
        event.preventDefault()
        event.stopPropagation()
        const scroll = () => document.getElementById(anchor)?.scrollIntoView()
        if (document.getElementById(anchor)) scroll()
        else void router.navigate('/').then(() => setTimeout(scroll, 100))
        return
      }
      // A new tab has nowhere to go in a single file.
      if (link.target === '_blank') {
        event.preventDefault()
        event.stopPropagation()
      }
    },
    true,
  )
}
