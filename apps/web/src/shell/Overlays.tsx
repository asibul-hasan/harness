import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Info,
  CornerDownLeft,
  FileCode2,
  MessageSquare,
  Moon,
  PanelLeft,
  Search,
  ShieldAlert,
  XCircle,
} from 'lucide-react'
import { type Route } from '../data'
import type { LiveApproval } from '../lib/api'
import { useStore } from '../store'
import { Button, cx, Kbd, Modal } from '../ui'
import { ROUTE_LABEL } from './Header'

type Cmd = { id: string; label: string; group: string; hint?: string; icon?: React.ReactNode; run: () => void }

export function CommandPalette() {
  const s = useStore()
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (s.paletteOpen) {
      setQ('')
      setIdx(0)
    }
  }, [s.paletteOpen])

  const cmds: Cmd[] = useMemo(() => {
    const go = (r: Route) => () => s.setRoute(r)
    return [
      { id: 'new', label: 'New chat', group: 'Actions', icon: <MessageSquare />, run: () => void s.createNewChat() },
      {
        id: 'theme',
        label: `Switch to ${s.theme === 'dark' ? 'light' : 'dark'} theme`,
        group: 'Actions',
        icon: <Moon />,
        run: () => s.setTheme(s.theme === 'dark' ? 'light' : 'dark'),
      },
      {
        id: 'side',
        label: 'Toggle sidebar',
        group: 'Actions',
        hint: '⌘B',
        icon: <PanelLeft />,
        run: () => s.setCollapsed(!s.collapsed),
      },
      {
        id: 'ctx',
        label: 'Inspect context window',
        group: 'Actions',
        icon: <FileCode2 />,
        run: () => (s.setRoute('chat'), s.openInspector('context')),
      },
      ...(Object.keys(ROUTE_LABEL) as Route[]).map((r) => ({
        id: 'go-' + r,
        label: ROUTE_LABEL[r],
        group: 'Go to',
        icon: <ArrowRight />,
        run: go(r),
      })),
      ...s.sessionsForUi.map((x) => ({
        id: x.id,
        label: x.title,
        group: 'Sessions',
        hint: `${x.project} · ${x.when}`,
        icon: <MessageSquare />,
        run: () => {
          s.setRoute('chat')
          if (s.daemonConnected) void s.selectChat(x.id)
        },
      })),
    ]
  }, [s])

  const filtered = cmds.filter((c) =>
    (c.label + ' ' + c.group + ' ' + (c.hint ?? '')).toLowerCase().includes(q.toLowerCase())
  )
  const groups = [...new Set(filtered.map((c) => c.group))]

  const run = (c?: Cmd) => {
    if (!c) return
    c.run()
    s.setPaletteOpen(false)
  }

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [idx])

  return (
    <Modal open={s.paletteOpen} onClose={() => s.setPaletteOpen(false)} width={600} label="Command palette">
      <div className="flex items-center gap-2.5 border-b border-line px-4">
        <Search className="size-4 text-muted" />
        <input
          autoFocus
          value={q}
          onChange={(e) => (setQ(e.target.value), setIdx(0))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setIdx((i) => Math.min(filtered.length - 1, i + 1)))
            if (e.key === 'ArrowUp') (e.preventDefault(), setIdx((i) => Math.max(0, i - 1)))
            if (e.key === 'Enter') run(filtered[idx])
            if (e.key === 'Escape') s.setPaletteOpen(false)
          }}
          placeholder="Search sessions, screens and actions…"
          className="h-13 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted"
          aria-label="Command search"
        />
        <Kbd>Esc</Kbd>
      </div>
      <div ref={listRef} className="max-h-[380px] overflow-y-auto p-1.5" role="listbox">
        {filtered.length === 0 && (
          <div className="px-3 py-8 text-center text-[13px] text-muted">No results for "{q}"</div>
        )}
        {groups.map((g) => (
          <div key={g} className="mb-1">
            <div className="px-2.5 pt-2 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
              {g}
            </div>
            {filtered
              .filter((c) => c.group === g)
              .map((c) => {
                const i = filtered.indexOf(c)
                return (
                  <button
                    key={c.id}
                    role="option"
                    aria-selected={i === idx}
                    data-active={i === idx}
                    onMouseEnter={() => setIdx(i)}
                    onClick={() => run(c)}
                    className={cx(
                      'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] [&_svg]:size-4',
                      i === idx ? 'bg-surface-2' : ''
                    )}
                  >
                    <span className="text-muted">{c.icon}</span>
                    <span className="flex-1 truncate">{c.label}</span>
                    {c.hint && <span className="text-[11.5px] text-muted">{c.hint}</span>}
                    {i === idx && <CornerDownLeft className="size-3.5! text-muted" />}
                  </button>
                )
              })}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-muted">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> navigate
        </span>
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd> open
        </span>
      </div>
    </Modal>
  )
}

export function ApprovalDialog() {
  const s = useStore()
  const a = s.approval
  const close = () => s.setApproval(null)
  if (!a) return null
  const critical = a.risk === 'critical'
  const normal = a.risk === 'normal'
  const tone = critical
    ? {
        band: 'border-danger/30 bg-danger/[0.06]',
        chip: 'bg-danger/15 text-danger-fg',
        box: 'border-danger/30 bg-danger/[0.05]',
        text: 'text-danger-fg',
        tag: 'Critical · destructive',
        icon: <ShieldAlert className="size-5" />,
      }
    : normal
      ? {
          band: 'border-line bg-action/[0.05]',
          chip: 'bg-action/15 text-action-fg',
          box: 'border-line bg-surface-2',
          text: 'text-action-fg',
          tag: 'Read · low risk',
          icon: <Info className="size-5" />,
        }
      : {
          band: 'border-line bg-accent/[0.06]',
          chip: 'bg-accent/15 text-accent-fg',
          box: 'border-accent/30 bg-accent/[0.05]',
          text: 'text-accent-fg',
          tag: 'Write · gated',
          icon: <AlertTriangle className="size-5" />,
        }

  const resolve = (r: 'once' | 'session' | 'deny') => {
    const demo = a.id.startsWith('DEMO-')
    if (!demo) s.resolveApproval(a.id, r, a)
    a.onResolve?.(r)
    if (!demo)
      s.toast(
        r === 'deny' ? `Denied · ${a.action}` : `Approved ${r === 'once' ? 'once' : 'for session'} · ${a.action}`,
        r === 'deny' ? 'danger' : 'success'
      )
    close()
  }

  return (
    <Modal open onClose={close} width={560} label="Approval required">
      <div className={cx('flex items-start gap-3 border-b px-5 py-4', tone.band)}>
        <div className={cx('flex size-9 shrink-0 items-center justify-center rounded-lg', tone.chip)}>{tone.icon}</div>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold">{a.action}</h2>
            <span className={cx('rounded px-1.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide', tone.chip)}>
              {tone.tag}
            </span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-muted">
            Requested by {a.agent}
            {a.planId ? ` · ${a.planId}` : ''}
          </p>
        </div>
      </div>
      <div className="space-y-4 px-5 py-4">
        <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-[12.5px]">
          <dt className="text-muted">Target</dt>
          <dd className="font-mono">{a.target}</dd>
          <dt className="text-muted">Project</dt>
          <dd>
            {a.project} <span className="font-mono text-[11px] text-muted">· {s.project.root}</span>
          </dd>
          <dt className="text-muted">Tool</dt>
          <dd className="font-mono">{a.tool}</dd>
          <dt className="text-muted">Git identity</dt>
          <dd className="font-mono">{s.project.identity}</dd>
        </dl>
        {a.why && (
          <div className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-[12px]">
            <div className="font-semibold text-fg">Why & How</div>
            <p className="mt-0.5 text-muted">{a.why}</p>
            {a.how && <p className="mt-1 text-muted">{a.how}</p>}
          </div>
        )}
        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">Exact arguments</div>
          <pre className="overflow-x-auto rounded-lg border border-line bg-bg p-3 font-mono text-[12px] leading-relaxed">
            <span className="text-muted">$ </span>
            {a.command}
          </pre>
        </div>
        <div className={cx('rounded-lg border p-3 text-[12.5px] leading-relaxed', tone.box)}>
          <div className={cx('mb-0.5 font-semibold', tone.text)}>Risk{a.rollbackPlan ? ' & Rollback' : ''}</div>
          {riskText(a)}
          {a.rollbackPlan && <p className="mt-1 text-[11.5px] text-muted">Rollback: {a.rollbackPlan}</p>}
        </div>
      </div>
      <div className="flex items-center gap-2 border-t border-line px-5 py-3.5">
        <Button variant={critical ? 'primary' : 'secondary'} onClick={() => resolve('deny')} autoFocus={!normal}>
          <XCircle className="size-4" /> Deny
        </Button>
        <div className="flex-1" />
        <Button
          variant="ghost"
          onClick={() => resolve('session')}
          disabled={critical}
          title={critical ? 'Destructive actions cannot be approved for a whole session' : undefined}
        >
          Allow for session
        </Button>
        <Button variant={critical ? 'danger' : 'primary'} onClick={() => resolve('once')} autoFocus={normal}>
          <CheckCircle2 className="size-4" /> Allow once
        </Button>
      </div>
    </Modal>
  )
}

function riskText(a: LiveApproval) {
  if (a.tool === 'terminal.exec' && /migrate/.test(a.command))
    return 'Applies schema changes to the invoices table. Existing primary keys will be rewritten; this cannot be undone without a backup restore.'
  if (/rm -rf/.test(a.command))
    return 'Permanently deletes files outside version control. They cannot be recovered from Git.'
  if (a.tool === 'git.push')
    return 'Publishes local commits to the shared remote. Collaborators and CI will see these changes.'
  if (a.risk === 'normal')
    return 'Read-only access inside the project root. Nothing is modified and no data leaves this machine.'
  return 'Modifies local project state, memory, or runs a command inside the verified repository root.'
}

export function Toasts() {
  const { toasts } = useStore()
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex flex-col gap-2" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="animate-forge-in pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-[12.5px] shadow-2xl"
        >
          {t.tone === 'success' ? (
            <CheckCircle2 className="size-4 text-success-fg" />
          ) : t.tone === 'danger' ? (
            <XCircle className="size-4 text-danger-fg" />
          ) : (
            <span className="size-1.5 rounded-full bg-accent" />
          )}
          {t.title}
        </div>
      ))}
    </div>
  )
}
