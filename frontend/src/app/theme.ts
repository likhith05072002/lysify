import type { Profile } from '@/api'

const KEY = 'lysify-theme'
const media = window.matchMedia('(prefers-color-scheme: dark)')

export function storedTheme(): Profile['theme'] {
  try {
    return (localStorage.getItem(KEY) as Profile['theme'] | null) ?? 'system'
  } catch {
    return 'system'
  }
}

export function applyTheme(theme: Profile['theme'] = storedTheme()) {
  try {
    localStorage.setItem(KEY, theme)
  } catch {
    /* storage blocked */
  }
  const dark = theme === 'dark' || (theme === 'system' && media.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#151514' : '#faf9f6')
}

media.addEventListener('change', () => applyTheme())
