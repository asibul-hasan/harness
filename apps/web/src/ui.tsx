import { type ButtonHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, forwardRef, useEffect, useRef } from 'react'
import { Loader2 } from 'lucide-react'
import { createPortal } from 'react-dom'
import type { Status } from './data'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'accent'
type Size = 'sm' | 'md'

const variants: Record<Variant, string> = {
  primary: 'bg-action-strong text-white hover:brightness-110 active:brightness-95',
  accent: 'bg-accent text-[#111827] hover:brightness-110 active:brightness-95',
  secondary: 'bg-surface border border-line text-fg hover:bg-surface-2',
  danger: 'bg-danger/10 text-danger-fg border border-danger/30 hover:bg-danger/15',
  ghost: 'text-muted hover:text-fg hover:bg-hover',
}

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean; icon?: ReactNode }
>(({ variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest }, ref) => (
  <button
    ref={ref}
    disabled={disabled || loading}
    className={cx(
      'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-[background,filter,color] duration-150 disabled:opacity-45 disabled:pointer-events-none select-none',
      size === 'sm' ? 'h-7 px-2.5 text-[12px]' : 'h-8.5 px-3.5 text-[13px]',
      variants[variant],
      className,
    )}
    {...rest}
  >
    {loading ? <Loader2 className="size-3.5 animate-spin" /> : icon}
    {children}
  </button>
))

export const IconButton = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }>(
  ({ label, active, className, children, ...rest }, ref) => (
    <button
      ref={ref}
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex size-8 items-center justify-center rounded-lg transition-colors [&>svg]:size-4',
        active ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg hover:bg-hover',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  ),
)

export const statusMeta: Record<Status, { label: string; dot: string; text: string; bg: string }> = {
  running: { label: 'Running', dot: 'bg-action', text: 'text-action-fg', bg: 'bg-action/10' },
  waiting: { label: 'Waiting', dot: 'bg-accent', text: 'text-accent-fg', bg: 'bg-accent/12' },
  queued: { label: 'Queued', dot: 'bg-muted', text: 'text-muted', bg: 'bg-surface-2' },
  completed: { label: 'Completed', dot: 'bg-success', text: 'text-success-fg', bg: 'bg-success/10' },
  failed: { label: 'Failed', dot: 'bg-danger', text: 'text-danger-fg', bg: 'bg-danger/10' },
  paused: { label: 'Paused', dot: 'bg-muted', text: 'text-muted', bg: 'bg-surface-2' },
}

export function StatusBadge({ status, className }: { status: Status; className?: string }) {
  const m = statusMeta[status]
  return (
    <span className={cx('inline-flex h-5.5 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium', m.bg, m.text, className)}>
      <span className={cx('size-1.5 rounded-full', m.dot, status === 'running' && 'animate-forge-pulse')} />
      {m.label}
    </span>
  )
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'action' | 'success' | 'danger'; className?: string }) {
  const tones = {
    neutral: 'bg-surface-2 text-muted',
    accent: 'bg-accent/12 text-accent-fg',
    action: 'bg-action/10 text-action-fg',
    success: 'bg-success/10 text-success-fg',
    danger: 'bg-danger/10 text-danger-fg',
  }
  return <span className={cx('inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium', tones[tone], className)}>{children}</span>
}

export function Progress({ value, tone = 'action', className }: { value: number; tone?: 'action' | 'accent' | 'success' | 'danger' | 'muted'; className?: string }) {
  const tones = { action: 'bg-action', accent: 'bg-accent', success: 'bg-success', danger: 'bg-danger', muted: 'bg-muted' }
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-surface-2', className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-[width] duration-500', tones[tone])} style={{ width: `${value}%` }} />
    </div>
  )
}

export function Card({ children, className, title, action, padded = true }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; padded?: boolean }) {
  return (
    <section className={cx('rounded-xl border border-line bg-surface shadow-card', className)}>
      {title && (
        <header className="flex h-11 items-center justify-between border-b border-line px-4">
          <h3 className="text-[13px] font-semibold tracking-tight">{title}</h3>
          {action}
        </header>
      )}
      <div className={padded ? 'p-4' : ''}>{children}</div>
    </section>
  )
}

export const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-line bg-surface-2 px-1 font-mono text-[10.5px] text-muted">{children}</kbd>
)

export function Tabs<T extends string>({ tabs, value, onChange, size = 'md' }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div
      role="tablist"
      className="inline-flex items-center gap-0.5 rounded-lg bg-surface-2 p-0.5"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
        const i = tabs.findIndex((t) => t.id === value)
        const n = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length
        onChange(tabs[n].id)
        ;(e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[n])?.focus()
      }}
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          className={cx(
            'inline-flex items-center gap-1.5 rounded-md font-medium transition-colors',
            size === 'sm' ? 'h-6 px-2 text-[11.5px]' : 'h-7 px-2.5 text-[12.5px]',
            value === t.id ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-action' : 'bg-line')}
    >
      <span className={cx('absolute top-0.5 size-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-4.5' : 'translate-x-0.5')} />
    </button>
  )
}

export const SectionLabel = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cx('text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted', className)}>{children}</div>
)

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Modal({ open, onClose, children, width = 520, label }: { open: boolean; onClose: () => void; children: ReactNode; width?: number; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  // Capture the opener during render: autoFocus inside the dialog moves focus during commit,
  // before effects run, so reading activeElement in an effect would record the dialog itself.
  const opener = useRef<HTMLElement | null>(null)
  if (open && !opener.current && typeof document !== 'undefined') opener.current = document.activeElement as HTMLElement | null
  if (!open) opener.current = null

  useEffect(() => {
    if (!open) return
    const returnTo = opener.current
    // Move focus inside unless a child already claimed it (autoFocus). The dialog is
    // committed by the time this effect runs, so focus synchronously.
    if (ref.current && !ref.current.contains(document.activeElement)) {
      ;(ref.current.querySelector<HTMLElement>('[autofocus]') ?? ref.current.querySelector<HTMLElement>(FOCUSABLE) ?? ref.current).focus()
    }
    // Escape works regardless of where focus currently is.
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), closeRef.current())
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (returnTo && document.contains(returnTo)) returnTo.focus()
    }
  }, [open])

  // Keep Tab / Shift+Tab cycling inside the dialog.
  const trap = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab' || !ref.current) return
    const items = [...ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
    if (!items.length) return
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus())
    else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus())
  }

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-6 pt-[10vh] backdrop-blur-[2px]" onMouseDown={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        onKeyDown={trap}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        className="animate-forge-in max-h-[80vh] w-full overflow-auto rounded-2xl border border-line bg-surface shadow-2xl outline-none"
        style={{ maxWidth: width }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
