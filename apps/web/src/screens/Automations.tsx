import { useState } from 'react'
import { AlertOctagon, CheckCircle2, ChevronDown, ChevronRight, Clock, Loader2, Pencil, Play, Plus, RotateCw, Wand2, Workflow, Zap } from 'lucide-react'
import type { Automation } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Switch, Tabs } from '../ui'
import { Builder } from './automations/Builder'
import { countActions } from './automations/flow'

type Run = { id: string; automation: string; status: 'running' | 'ok' | 'failed'; started: string; duration: string; tokens: string; log: string[] }

const RUN_SEED: Run[] = [
  { id: 'RUN-904', automation: 'Rebuild docs on change', status: 'failed', started: '38 min ago', duration: '41s', tokens: '6.2K', log: ['trigger file.change docs/guide/setup.md', 'terminal.exec pnpm docs:build', 'error: MDX parse failed at docs/guide/setup.md:42', 'retry 1/3 in 30s … failed', 'retry 2/3 in 60s … failed', 'gave up after 3 attempts'] },
  { id: 'RUN-903', automation: 'PR review on open', status: 'ok', started: '2 h ago', duration: '1m 12s', tokens: '38.4K', log: ['trigger github pull_request.opened #488', 'agent Reviewer · 3 findings', 'github.create_review (comment) ok'] },
  { id: 'RUN-902', automation: 'Nightly dependency audit', status: 'ok', started: 'Today 02:00', duration: '2m 03s', tokens: '21.7K', log: ['trigger schedule 02:00', 'skill /dependency-audit · 0 critical, 2 moderate', 'condition false → notify desktop'] },
]

const STATUS = {
  active: { label: 'Active', tone: 'success' as const, icon: <Zap className="size-3" /> },
  paused: { label: 'Paused', tone: 'neutral' as const, icon: <Clock className="size-3" /> },
  failed: { label: 'Failed', tone: 'danger' as const, icon: <AlertOctagon className="size-3" /> },
}
const RUN_TONE = { ok: 'success', failed: 'danger', running: 'action' } as const
const RUN_LABEL = { ok: 'Succeeded', failed: 'Failed', running: 'Running' }
const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'paused', label: 'Paused' },
  { id: 'failed', label: 'Failed' },
] as const
type Filter = (typeof FILTERS)[number]['id']

const scheduled = (a: Automation) => a.trigger.startsWith('Schedule')
const KPIS: { k: string; f: (a: Automation) => boolean; c: string }[] = [
  { k: 'Active', f: (a) => a.status === 'active', c: 'bg-success' },
  { k: 'Scheduled', f: scheduled, c: 'bg-action' },
  { k: 'Failed', f: (a) => a.status === 'failed', c: 'bg-danger' },
  { k: 'Upcoming · 24 h', f: (a) => a.status === 'active' && scheduled(a), c: 'bg-accent' },
]
let runSeq = 905

export function Automations() {
  const s = useStore()
  const [mode, setMode] = useState<{ kind: 'list' } | { kind: 'build'; id?: string }>({ kind: 'list' })
  const [runs, setRuns] = useState<Run[]>(RUN_SEED)
  const [openRun, setOpenRun] = useState<string | null>('RUN-904')
  const [filter, setFilter] = useState<Filter>('all')
  const list = s.automations.filter((a) => filter === 'all' || a.status === filter)

  const setStatus = (id: string, status: Automation['status']) =>
    s.setAutomations((xs) => xs.map((a) => (a.id === id ? { ...a, status, next: status === 'paused' ? 'Paused' : scheduled(a) ? 'Scheduled' : 'On event' } : a)))

  const runNow = (a: Automation, retry = false) => {
    const id = `RUN-${runSeq++}`
    setRuns((r) => [{ id, automation: a.name, status: 'running', started: 'Just now', duration: '…', tokens: '…', log: [`trigger ${retry ? 'retry' : 'manual'} · ${a.trigger}`, ...a.nodes.slice(1).map((n) => `${n.label.toLowerCase()} · ${n.detail} …`)] }, ...r])
    setOpenRun(id)
    setTimeout(() => {
      setRuns((r) => r.map((x) => (x.id === id ? { ...x, status: 'ok', duration: '14s', tokens: '4.8K', log: [...x.log.map((l) => l.replace(' …', ' ok')), 'completed · within budget'] } : x)))
      s.setAutomations((xs) => xs.map((x) => (x.id === a.id ? { ...x, runs: x.runs + 1, lastRun: 'Just now · ok', status: x.status === 'failed' ? 'active' : x.status } : x)))
      s.toast(`${a.name} ${retry ? 'retried' : 'ran'} successfully`, 'success')
    }, 1500)
  }

  if (mode.kind === 'build') {
    const initial = s.automations.find((a) => a.id === mode.id)
    return (
      <Builder
        initial={initial}
        onCancel={() => setMode({ kind: 'list' })}
        onSave={(a, enable) => {
          const next = { ...a, status: enable ? ('active' as const) : a.status }
          s.setAutomations((xs) => (xs.some((x) => x.id === a.id) ? xs.map((x) => (x.id === a.id ? next : x)) : [next, ...xs]))
          setMode({ kind: 'list' })
          s.toast(enable ? `“${a.name}” saved and enabled` : `“${a.name}” saved — enable it to start`, 'success')
        }}
      />
    )
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-7">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Automations</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">Scheduled and event-driven workflows that run agents, skills and tools — under the same permissions.</p>
          </div>
          <div className="flex gap-2">
            <Button icon={<Wand2 className="size-4" />} onClick={() => setMode({ kind: 'build' })}>Describe one</Button>
            <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setMode({ kind: 'build' })}>Create automation</Button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-4 gap-3">
          {KPIS.map((k) => (
            <div key={k.k} className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
              <div className="flex items-center gap-1.5 text-[12px] text-muted"><span className={cx('size-1.5 rounded-full', k.c)} />{k.k}</div>
              <div className="mt-1 font-mono text-[22px] font-semibold">{s.automations.filter(k.f).length}</div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex items-center justify-between">
          <Tabs size="sm" value={filter} onChange={setFilter} tabs={[...FILTERS]} />
          <span className="text-[12px] text-muted">{s.automations.length} automations</span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 2xl:grid-cols-3">
          {list.map((a) => {
            const st = STATUS[a.status]
            return (
              <div key={a.id} className={cx('rounded-xl border bg-surface p-4 shadow-card', a.status === 'failed' ? 'border-danger/40' : 'border-line')}>
                <div className="flex items-start gap-3">
                  <span className={cx('flex size-8 items-center justify-center rounded-lg', a.status === 'active' ? 'bg-accent/12 text-accent-fg' : a.status === 'failed' ? 'bg-danger/10 text-danger-fg' : 'bg-surface-2 text-muted')}>
                    <Workflow className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[14px] font-semibold">{a.name}</div>
                    <div className="truncate text-[12px] text-muted">{a.trigger}</div>
                  </div>
                  {a.status === 'failed' ? (
                    <Button size="sm" variant="danger" icon={<RotateCw className="size-3.5" />} onClick={() => runNow(a, true)}>Retry</Button>
                  ) : (
                    <Switch checked={a.status === 'active'} onChange={(v) => setStatus(a.id, v ? 'active' : 'paused')} label={`Enable ${a.name}`} />
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  <Badge tone={st.tone}>{st.icon}{st.label}</Badge>
                  <Badge>{a.project}</Badge>
                  <Badge>{countActions(a.nodes)} steps</Badge>
                  {a.writeNeedsApproval && <Badge tone="accent">writes need approval</Badge>}
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-[11.5px]">
                  <div><dt className="text-muted">Next</dt><dd className="font-medium">{a.next}</dd></div>
                  <div><dt className="text-muted">Last run</dt><dd className={cx('truncate font-medium', a.status === 'failed' && 'text-danger-fg')}>{a.lastRun}</dd></div>
                  <div><dt className="text-muted">Success</dt><dd className={cx('font-mono font-medium', a.successRate >= 95 ? 'text-success-fg' : a.successRate >= 85 ? 'text-accent-fg' : 'text-danger-fg')}>{a.successRate}% · {a.runs}</dd></div>
                </dl>
                <div className="mt-3 flex gap-2 border-t border-line pt-3">
                  <Button size="sm" variant="ghost" icon={<Play className="size-3.5" />} onClick={() => runNow(a)}>Run now</Button>
                  <Button size="sm" variant="ghost" icon={<Pencil className="size-3.5" />} onClick={() => setMode({ kind: 'build', id: a.id })}>Edit</Button>
                </div>
              </div>
            )
          })}
          {list.length === 0 && (
            <div className="col-span-full flex flex-col items-center rounded-xl border border-dashed border-line py-12 text-center">
              <Workflow className="size-5 text-muted" />
              <div className="mt-2 text-[13px] font-medium">No {filter === 'all' ? '' : filter} automations</div>
              <Button className="mt-3" size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setMode({ kind: 'build' })}>Create automation</Button>
            </div>
          )}
        </div>

        <Card className="mt-5" padded={false} title="Execution history">
          {runs.map((r) => (
            <div key={r.id} className="border-b border-line last:border-0">
              <button onClick={() => setOpenRun(openRun === r.id ? null : r.id)} aria-expanded={openRun === r.id} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-hover">
                {r.status === 'running' ? <Loader2 className="size-4 animate-spin text-action-fg" /> : r.status === 'ok' ? <CheckCircle2 className="size-4 text-success-fg" /> : <AlertOctagon className="size-4 text-danger-fg" />}
                <span className="font-mono text-[11.5px] text-muted">{r.id}</span>
                <span className="flex-1 truncate text-[13px] font-medium">{r.automation}</span>
                <Badge tone={RUN_TONE[r.status]}>{RUN_LABEL[r.status]}</Badge>
                <span className="w-24 text-right text-[11.5px] text-muted">{r.started}</span>
                <span className="w-16 text-right font-mono text-[11.5px] text-muted">{r.duration}</span>
                <span className="w-14 text-right font-mono text-[11.5px] text-muted">{r.tokens}</span>
                {openRun === r.id ? <ChevronDown className="size-3.5 text-muted" /> : <ChevronRight className="size-3.5 text-muted" />}
              </button>
              {openRun === r.id && (
                <div className="flex items-start gap-3 bg-bg px-4 py-3">
                  <pre className="flex-1 font-mono text-[11.5px] leading-[1.8]">
                    {r.log.map((l, i) => (
                      <div key={i} className={/error|failed|gave up/.test(l) ? 'text-danger-fg' : 'text-muted'}>{l}</div>
                    ))}
                  </pre>
                  {r.status === 'failed' && (
                    <Button size="sm" icon={<RotateCw className="size-3.5" />} onClick={() => { const a = s.automations.find((x) => x.name === r.automation); if (a) runNow(a, true) }}>
                      Retry run
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </Card>
      </div>
    </div>
  )
}
