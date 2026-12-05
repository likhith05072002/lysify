/** Reading a file or photo into text (POST /api/extract): for class attachments and photographed pages. */

export interface Extracted { name: string; text: string; words: number }

export const PHOTO_TYPES = ['jpg', 'jpeg', 'png', 'webp']
const MAX_SIDE = 1600 // pixels: plenty to read a page, and a phone photo shrinks from ~5 MB to ~300 KB

/** A phone photo, made small enough to send quickly. Anything else is returned unchanged. */
export async function shrinkPhoto(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file
  try {
    const bitmap = await createImageBitmap(file) // follows the photo's rotation in current browsers
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
    if (!blob) return file
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' })
  } catch {
    return file // an unusual format: let the server try
  }
}

export async function extractFile(file: File): Promise<Extracted> {
  const form = new FormData()
  form.append('file', await shrinkPhoto(file))
  const r = await fetch('/api/extract', { method: 'POST', body: form, credentials: 'include' })
  const body = (await r.json().catch(() => ({}))) as Partial<Extracted> & { error?: { message: string } }
  if (!r.ok || !body.text) throw new Error(body.error?.message ?? 'I couldn’t read that.')
  return { name: body.name ?? file.name, text: body.text, words: body.words ?? body.text.split(/\s+/).length }
}
