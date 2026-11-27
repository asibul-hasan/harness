import { useState } from 'react'
import {
  AlertOctagon, Bot, CheckCircle2, ChevronDown, ChevronRight, CircleDashed, Layers, Loader2, OctagonX, RotateCw, Shield, Wrench, XCircle,
} from 'lucide-react'
import { fmt, type Agent } from '../../data'
import { useStore } from '../../store'
import { Badge, Button, cx, Progress } from '../../ui'
import type { ExecState, ToolCall } from './types'

export function ToolCard({ call, defaultOpen = false }: { call: ToolCall; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const err = call.status === 'error'
  return (
    <div className={cx('my-2 overflow-hidden rounded-xl border bg-surface', err ? 'border-danger/40' : 'border-line')}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-hover">
        <span className={cx('flex size-6 items-center justify-center rounded-md', err ? 'bg-danger/10 text-danger-fg' : 'bg-surface-2 text-muted')}>
          {call.status === 'running' ? <Loader2 className="size-3.5 animate-spin text-action-fg" /> : <Wrench className="size-3.5" />}
        </span>
        <span className="font-mono text-[12.5px]">
          <span className="text-muted">{call.server}.</span>
          <span className="font-medium">{call.tool}</span>
        </span>
        <Badge tone={call.perm === 'write' ? 'accent' : 'neutral'}>{call.perm}</Badge>
        <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-muted">{Object.values(call.args).map(String).join(' · ')}</span>
        {call.status === 'done' && <span className="font-mono text-[11px] text-muted">{call.ms}ms</span>}
        {call.status === 'done' && <CheckCircle2 className="size-3.5 text-success-fg" />}
        {err && <XCircle className="size-3.5 text-danger-fg" />}
        {open ? <ChevronDown className="size-3.5 text-muted" /> : <ChevronRight className="size-3.5 text-muted" />}
      </button>
      {open && (
        <div className="grid grid-cols-2 gap-px border-t border-line bg-line">
          <div className="bg-bg p-3">
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">Arguments</div>
            <pre className="overflow-x-auto font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap">{JSON.stringify(call.args, null, 2)}</pre>
          </div>
          <div className="bg-bg p-3">
            <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">{err ? 'Error' : 'Result'}</div>
            <pre className={cx('max-h-48 overflow-auto font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap', err && 'text-danger-fg')}>
              {call.status === 'running' ? 'Waiting for response…' : call.result}
            </pre>
          </div>
        </div>
      )}
    </div>
  )
}

function AgentRow({ a, depth = 0 }: { a: Agent; depth?: number }) {
  return (
    <>
      <div className="flex items-center gap-2.5 py-1.5" style={{ paddingLeft: depth * 20 }}>
        {depth > 0 && <span className="-ml-3 h-px w-2.5 bg-line" />}
        <span className={cx('flex size-6 items-center justify-center rounded-md', a.status === 'running' ? 'bg-action/10 text-action-fg' : a.status === 'completed' ? 'bg-success/10 text-success-fg' : 'bg-surface-2 text-muted')}>
          {a.status === 'running' ? <Loader2 className="size-3.5 animate-spin" /> : a.status === 'completed' ? <CheckCircle2 className="size-3.5" /> : <CircleDashed className="size-3.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[12.5px]">
            <span className="font-medium">{a.name}</span>
            <span className="text-[11px] text-muted">{a.model}</span>
          </div>
          <div className="truncate text-[11.5px] text-muted">{a.step}</div>
        </div>
        <div className="w-20">
          <Progress value={a.progress} tone={a.status === 'completed' ? 'success' : a.status === 'running' ? 'action' : 'muted'} />
        </div>
        <span className="w-12 text-right font-mono text-[11px] text-muted">{a.tokens ? fmt(a.tokens) : '—'}</span>
      </div>
      {a.children?.map((c) => <AgentRow key={c.id} a={c} depth={depth + 1} />)}
    </>
  )
}

export function AgentsCard() {
  const s = useStore()
  const children = s.testSeed?.agentTree?.children ?? []
  return (
    <div className="my-2 rounded-xl border border-line bg-surface">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <Bot className="size-4 text-action-fg" />
        <span className="text-[12.5px] font-medium">Child agents ({children.length})</span>
        <span className="text-[11.5px] text-muted">· independent sessions, results summarized to parent</span>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => s.setRoute('working')}>
          Open in Working
        </Button>
      </div>
      <div className="px-3 py-1.5">
        {children.length === 0 ? (
          <div className="py-2 text-[12px] text-muted">No active child agents recorded.</div>
        ) : (
          children.map((c) => <AgentRow key={c.id} a={c} />)
        )}
      </div>
    </div>
  )
}

export function ApprovalCard({ approvalId }: { approvalId: string }) {
  const s = useStore()
  const a = s.approvals.find((x) => x.id === approvalId)
  if (!a) return null
  const resolved = s.decisions[approvalId]
  return (
    <div className={cx('my-2 rounded-xl border p-3', resolved ? 'border-line bg-surface' : 'border-accent/40 bg-accent/[0.05]')}>
      <div className="flex items-center gap-2.5">
        <span className={cx('flex size-7 items-center justify-center rounded-lg', resolved ? 'bg-surface-2 text-muted' : 'bg-accent/15 text-accent-fg')}>
          <Shield className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium">{resolved ? `${a.action} — ${resolved === 'deny' ? 'denied' : 'approved'}` : `Approval required · ${a.action}`}</div>
          <div className="truncate font-mono text-[11.5px] text-muted">{a.command}</div>
        </div>
        {resolved ? (
          <Badge tone={resolved === 'deny' ? 'danger' : 'success'}>{resolved === 'deny' ? 'Denied' : resolved === 'once' ? 'Allowed once' : 'Allowed for session'}</Badge>
        ) : (
          <Button size="sm" variant="accent" onClick={() => s.setApproval(a)}>
            Review
          </Button>
        )}
      </div>
    </div>
  )
}

export function CompactionCard({ summarized, saved }: { summarized: number; saved: number }) {
  const s = useStore()
  return (
    <div className="my-4 flex items-center gap-3 text-[12px] text-muted">
      <span className="h-px flex-1 bg-line" />
      <button onClick={() => s.openInspector('context')} className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 hover:text-fg">
        <Layers className="size-3.5 text-accent-fg" />
        {summarized} earlier messages compacted into summary tree · saved {fmt(saved)} tokens
        <ChevronRight className="size-3" />
      </button>
      <span className="h-px flex-1 bg-line" />
    </div>
  )
}

/** Tail element that previews each execution state at the end of the timeline. */
export function StateTail({ state, onRetry }: { state: ExecState; onRetry: () => void }) {
  if (state === 'generating')
    return (
      <div className="my-3 space-y-2">
        <div className="flex items-center gap-2 text-[12px] text-muted">
          <span className="flex gap-1">
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1.5 animate-forge-pulse rounded-full bg-action" style={{ animationDelay: `${i * 0.18}s` }} />
            ))}
          </span>
          Thinking…
        </div>
        <div className="skeleton h-3 w-[85%]" />
        <div className="skeleton h-3 w-[70%]" />
      </div>
    )
  if (state === 'tool') return <ToolCard defaultOpen call={{ server: 'agent-workspace', tool: 'get_active_project', args: { scope: 'active' }, status: 'running', perm: 'read' }} />
  if (state === 'agents') return <AgentsCard />
  if (state === 'compaction')
    return (
      <div className="my-3 rounded-xl border border-accent/30 bg-accent/[0.05] p-3">
        <div className="flex items-center gap-2 text-[12.5px] font-medium">
          <Loader2 className="size-3.5 animate-spin text-accent-fg" /> Compacting history
          <span className="font-normal text-muted">· building summary tree</span>
        </div>
        <Progress value={62} tone="accent" className="mt-2.5" />
        <div className="mt-1.5 text-[11.5px] text-muted">Originals stay retrievable from the summary tree.</div>
      </div>
    )
  if (state === 'interrupted')
    return (
      <div className="my-3 flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3 py-2.5 text-[12.5px]">
        <OctagonX className="size-4 text-muted" />
        <span className="flex-1">Generation stopped by you. Partial response kept.</span>
        <Button size="sm" variant="secondary" icon={<RotateCw className="size-3.5" />} onClick={onRetry}>
          Continue
        </Button>
      </div>
    )
  if (state === 'failed')
    return (
      <div className="my-3 flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/[0.06] px-3 py-2.5 text-[12.5px]">
        <AlertOctagon className="mt-0.5 size-4 text-danger-fg" />
        <div className="flex-1">
          <div className="font-medium text-danger-fg">Request failed</div>
          <div className="mt-0.5 text-muted">Your message and context are preserved — retry or switch model.</div>
        </div>
        <Button size="sm" variant="secondary" icon={<RotateCw className="size-3.5" />} onClick={onRetry}>
          Retry
        </Button>
      </div>
    )
  if (state === 'completed')
    return (
      <div className="my-3 flex items-center gap-2 text-[11.5px] text-muted">
        <CheckCircle2 className="size-3.5 text-success-fg" /> Turn completed
      </div>
    )
  return null
}
