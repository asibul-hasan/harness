import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { cx } from '../ui'

export function Popover({
  trigger,
  children,
  align = 'left',
  side = 'bottom',
  open: controlled,
  onOpenChange,
  className,
}: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode
  children: ReactNode | ((close: () => void) => ReactNode)
  align?: 'left' | 'right' | 'center'
  side?: 'bottom' | 'top'
  open?: boolean
  onOpenChange?: (o: boolean) => void
  className?: string
}) {
  const [inner, setInner] = useState(false)
  const open = controlled ?? inner
  const set = (o: boolean) => (onOpenChange ? onOpenChange(o) : setInner(o))
  const ref = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(false)

  // Move focus into the panel on open (Escape returns it to the trigger, see below).
  useEffect(() => {
    if (open && !wasOpen.current) {
      const p = panel.current
      if (p && !p.contains(document.activeElement)) p.querySelector<HTMLElement>('input, textarea, button:not([disabled])')?.focus()
    }
    wasOpen.current = open
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && set(false)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      const inside = ref.current?.contains(document.activeElement)
      set(false)
      if (inside) ref.current?.querySelector<HTMLElement>('button')?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  })

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => set(!open) })}
      {open && (
        <div
          ref={panel}
          onKeyDown={(e) => {
            // Arrow keys move between menu items.
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
            if ((e.target as HTMLElement).matches('textarea')) return
            const items = [...(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled])') ?? [])]
            if (!items.length) return
            e.preventDefault()
            const i = items.indexOf(document.activeElement as HTMLElement)
            items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1) + items.length) % items.length].focus()
          }}
          className={cx(
            'animate-forge-in absolute z-50 min-w-48 rounded-xl border border-line bg-surface p-1.5 shadow-2xl',
            side === 'bottom' ? 'top-full mt-1.5' : 'bottom-full mb-1.5',
            align === 'left' ? 'left-0' : align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2',
            className,
          )}
        >
          {typeof children === 'function' ? children(() => set(false)) : children}
        </div>
      )}
    </div>
  )
}

export function MenuItem({
  children,
  hint,
  selected,
  onClick,
  icon,
  danger,
}: {
  children: ReactNode
  hint?: ReactNode
  selected?: boolean
  onClick?: () => void
  icon?: ReactNode
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors hover:bg-hover [&_svg]:size-4',
        danger ? 'text-danger-fg' : 'text-fg',
      )}
    >
      {icon && <span className="text-muted">{icon}</span>}
      <span className="min-w-0 flex-1">{children}</span>
      {hint && <span className="text-[11px] text-muted">{hint}</span>}
      {selected !== undefined && <Check className={cx('size-3.5! text-accent-fg', !selected && 'invisible')} />}
    </button>
  )
}
