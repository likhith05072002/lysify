/** Drag, or focus and use arrow keys. */
export function Resizer({ label, width, onWidth, direction, min = 220, max = 520 }: { label: string; width: number; onWidth: (w: number) => void; direction: 1 | -1; min?: number; max?: number }) {
  const clamp = (w: number) => Math.min(max, Math.max(min, w))
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      className="relative z-10 w-px shrink-0 cursor-col-resize bg-line after:absolute after:inset-y-0 after:-left-1.5 after:w-3 hover:bg-accent focus-visible:bg-accent"
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') onWidth(clamp(width - 16 * direction))
        if (e.key === 'ArrowRight') onWidth(clamp(width + 16 * direction))
      }}
      onPointerDown={(down) => {
        down.preventDefault()
        const start = down.clientX
        const move = (e: PointerEvent) => onWidth(clamp(width + (e.clientX - start) * direction))
        const up = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }}
    />
  )
}
