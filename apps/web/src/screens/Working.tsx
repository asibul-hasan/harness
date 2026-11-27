import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft, Bot, CheckCircle2, CircleDashed, Loader2, Pause, Play, Plus, RotateCw, Square, Terminal, XCircle,
} from 'lucide-react'
import { fmt, type Agent, type Status, type Task } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Modal, Progress, SectionLabel, StatusBadge, statusMeta, Tabs } from '../ui'

type View = 'board' | 'list' | 'timeline' | 'tree'
const COLS: Status[] = ['running', 'waiting', 'queued', 'completed', 'failed']

function TaskCard({ t, onOpen }: { t: Task; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="w-full rounded-xl border border-line bg-surface p-3 text-left shadow-card transition-colors hover:border-muted/40">
      <div className="flex items-center justify-between font-mono text-[10.5px] text-muted">
        <span>{t.id}</span>
        <span>{t.elapsed}</span>
      </div>
      <div className="mt-1 text-[13px] leading-snug font-medium">{t.name}</div>
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <Badge>{t.project}</Badge>
        <Badge>{t.agent}</Badge>
      </div>
      <div className="mt-2 truncate text-[11.5px] text-muted">{t.step}</div>
      {t.status !== 'queued' && <Progress className="mt-2" value={t.progress} tone={t.status === 'failed' ? 'danger' : t.status === 'completed' ? 'success' : t.status === 'waiting' ? 'accent' : 'action'} />}
      <div className="mt-2 flex items-center justify-between text-[11px] text-muted">
        <span className="truncate">{t.model}</span>
        <span className="font-mono">{t.tokens ? fmt(t.tokens) : '—'}</span>
      </div>
    </button>
  )
}

function TreeView({ a, depth = 0, last = true, onReview }: { a: Agent; depth?: number; last?: boolean; onReview?: (a: Agent) => void }) {
  const tone = a.status === 'running' ? 'border-action/50' : a.status === 'completed' ? 'border-success/40' : 'border-line'
  return (
    <div className="relative" style={{ paddingLeft: depth ? 28 : 0 }}>
      {depth > 0 && (
        <>
          <span className={cx('absolute top-0 left-[13px] w-px bg-line', last ? 'h-[26px]' : 'h-full')} />
          <span className="absolute top-[26px] left-[13px] h-px w-[15px] bg-line" />
        </>
      )}
      <div className={cx('mb-2 flex items-center gap-3 rounded-xl border bg-surface px-3 py-2.5', tone)}>
        <span className={cx('flex size-7 items-center justify-center rounded-lg', statusMeta[a.status].bg, statusMeta[a.status].text)}>
          {a.status === 'running' ? <Loader2 className="size-3.5 animate-spin" /> : a.status === 'completed' ? <CheckCircle2 className="size-3.5" /> : <CircleDashed className="size-3.5" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="font-medium">{a.name}</span>
            <span className="text-[11px] text-muted">{a.role}</span>
          </div>
          <div className="truncate text-[11.5px] text-muted">{a.step}</div>
        </div>
        {a.result && onReview && (
          <Button size="sm" variant="secondary" onClick={() => onReview(a)}>
            Review result
          </Button>
        )}
        <span className="hidden text-[11px] text-muted xl:inline">{a.model}</span>
        <div className="w-20"><Progress value={a.progress} tone={a.status === 'completed' ? 'success' : a.status === 'running' ? 'action' : 'muted'} /></div>
        <span className="w-12 text-right font-mono text-[11px] text-muted">{a.tokens ? fmt(a.tokens) : '—'}</span>
      </div>
      {a.children?.map((c, i) => <TreeView key={c.id} a={c} depth={depth + 1} last={i === a.children!.length - 1} onReview={onReview} />)}
    </div>
  )
}

function TaskDetail({ t, onBack, setStatus, tree, onReview }: { t: Task; onBack: () => void; setStatus: (s: Status) => void; tree: Agent | null; onReview: (a: Agent) => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-6 py-3">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onBack}>Tasks</Button>
        <span className="h-4 w-px bg-line" />
        <span className="font-mono text-[12px] text-muted">{t.id}</span>
        <h2 className="truncate text-[15px] font-semibold">{t.name}</h2>
        <StatusBadge status={t.status} />
        <div className="flex-1" />
        {t.status === 'running' && <Button size="sm" icon={<Pause className="size-3.5" />} onClick={() => setStatus('paused')}>Pause</Button>}
        {t.status === 'paused' && <Button size="sm" icon={<Play className="size-3.5" />} onClick={() => setStatus('running')}>Resume</Button>}
        {(t.status === 'failed' || t.status === 'completed') && <Button size="sm" icon={<RotateCw className="size-3.5" />} onClick={() => setStatus('running')}>Retry</Button>}
        {['running', 'waiting', 'paused', 'queued'].includes(t.status) && <Button size="sm" variant="danger" icon={<Square className="size-3 fill-current" />} onClick={() => setStatus('failed')}>Cancel</Button>}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[1fr_380px] overflow-hidden">
        <div className="space-y-5 overflow-y-auto px-6 py-5">
          <div>
            <SectionLabel className="mb-1.5">Scope & Status</SectionLabel>
            <p className="text-[13.5px] leading-relaxed text-fg/90">
              Scoped to <span className="font-mono text-[12px]">{t.project}</span> · Agent <span className="font-medium">{t.agent}</span> ({t.model}). Current step: {t.step}.
            </p>
          </div>
          {tree && (
            <div>
              <SectionLabel className="mb-2">Agent hierarchy</SectionLabel>
              <TreeView a={tree} onReview={onReview} />
            </div>
          )}
        </div>
        <div className="space-y-4 overflow-y-auto border-l border-line bg-sidebar/50 p-4">
          <Card title="Token budget">
            <div className="flex items-baseline justify-between">
              <span className="font-mono text-[20px] font-semibold">{fmt(t.tokens)}</span>
              <span className="font-mono text-[12px] text-muted">of {fmt(t.budget)}</span>
            </div>
            <Progress className="mt-2" value={(t.tokens / Math.max(1, t.budget)) * 100} tone={t.tokens / Math.max(1, t.budget) > 0.8 ? 'danger' : 'accent'} />
          </Card>
          <Card title="Execution summary">
            <dl className="space-y-1.5 text-[12.5px]">
              <div className="flex justify-between"><dt className="text-muted">Elapsed</dt><dd className="font-mono">{t.elapsed}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Progress</dt><dd className="font-mono">{t.progress}%</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Status</dt><dd>{t.status}</dd></div>
            </dl>
          </Card>
        </div>
      </div>
    </div>
  )
}

function NewTaskDialog({
  open,
  onClose,
  onCreate,
  tree,
}: {
  open: boolean
  onClose: () => void
  onCreate: (parent: string, name: string, model: string) => void
  tree: Agent | null
}) {
  const s = useStore()
  const parents = tree ? [tree, ...(tree.children ?? [])] : [{ id: 'a0', name: 'Orchestrator', role: 'Main agent' }]
  const [parent, setParent] = useState(parents[0]?.id ?? 'a0')
  const [name, setName] = useState('')
  const [model, setModel] = useState(s.model.label)
  const modelOptions = s.models.length > 0 ? s.models : [s.model]
  return (
    <Modal open={open} onClose={onClose} label="Create child agent" width={480}>
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-[15px] font-semibold">New child task</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Runs inside the active project scope. Results summarize back to the parent session.</p>
      </div>
      <div className="space-y-4 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">Task</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Describe the task to verify or implement" className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-none focus:border-action" />
        </label>
        <div>
          <span className="mb-1.5 block text-[12px] font-medium text-muted">Parent agent</span>
          <div className="grid grid-cols-2 gap-2">
            {parents.map((p) => (
              <button key={p.id} onClick={() => setParent(p.id)} className={cx('rounded-lg border px-3 py-2 text-left', parent === p.id ? 'border-action bg-action/[0.06]' : 'border-line hover:bg-hover')}>
                <div className="text-[13px] font-medium">{p.name}</div>
                <div className="text-[11px] text-muted">{p.role}</div>
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">Model</span>
          <select value={model} onChange={(e) => setModel(e.target.value)} className="h-9 w-full rounded-lg border border-line bg-bg px-2.5 text-[13px] outline-none focus:border-action">
            {modelOptions.map((m) => <option key={m.id}>{m.label}</option>)}
          </select>
        </label>
        <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-2 text-[12px] text-muted">
          <Terminal className="size-3.5" /> Scope: {s.project.name} · {s.project.branch}
        </div>
      </div>
      <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" icon={<Bot className="size-4" />} disabled={!name.trim()} onClick={() => (onCreate(parent, name.trim(), model), setName(''))}>Create child</Button>
      </div>
    </Modal>
  )
}

function addChild(tree: Agent | null, parentId: string, child: Agent): Agent {
  if (!tree) {
    return {
      id: 'a0',
      name: 'Orchestrator',
      role: 'Main agent',
      model: child.model,
      status: 'running',
      progress: 0,
      tokens: 0,
      step: 'Coordinating tasks',
      children: [child],
    }
  }
  if (tree.id === parentId) return { ...tree, children: [...(tree.children ?? []), child] }
  return { ...tree, children: tree.children?.map((c) => addChild(c, parentId, child)) }
}

export function Working() {
  const s = useStore()
  const [view, setView] = useState<View>('board')
  const { tasks, setTasks } = s
  const [filter, setFilter] = useState<Status | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [tree, setTree] = useState<Agent | null>(() => s.testSeed?.agentTree ?? null)
  const [dialog, setDialog] = useState(false)
  const [review, setReview] = useState<Agent | null>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearInterval), [])

  const counts = Object.fromEntries(COLS.map((c) => [c, tasks.filter((t) => t.status === c).length])) as Record<Status, number>
  const shown = filter ? tasks.filter((t) => t.status === filter) : tasks
  const current = tasks.find((t) => t.id === open)

  const create = (parent: string, name: string, model: string) => {
    const id = 'TSK-' + Date.now().toString().slice(-4)
    const newTask: Task = {
      id,
      name,
      project: s.project.name,
      agent: 'Child agent',
      model,
      step: 'Queued in workspace',
      progress: 0,
      tokens: 0,
      budget: 100_000,
      elapsed: '0m',
      status: 'queued',
      started: 0,
      duration: 0,
    }
    setTasks((prev) => [newTask, ...prev])
    setTree((t) =>
      addChild(t, parent, {
        id: 'n' + Date.now(),
        name,
        role: 'Child · new',
        model,
        status: 'queued',
        progress: 0,
        tokens: 0,
        step: 'Queued — launch an Agent chat to execute live tools',
      })
    )
    setDialog(false)
    setView('board')
    s.toast(`Task “${name}” queued`, 'success')
  }

  const reviewModal = (
    <Modal open={!!review} onClose={() => setReview(null)} label="Child agent result" width={520}>
      {review && (
        <div>
          <div className="border-b border-line px-5 py-4">
            <div className="text-[11px] text-muted">Result summarized to parent · {review.model}</div>
            <h2 className="text-[15px] font-semibold">{review.name}</h2>
          </div>
          <p className="px-5 py-4 text-[13.5px] leading-relaxed">{review.result}</p>
          <div className="flex items-center justify-between border-t border-line px-5 py-3.5">
            <span className="font-mono text-[11.5px] text-muted">{fmt(review.tokens)} tokens · own session + memory</span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setReview(null)}>Close</Button>
              <Button variant="primary" onClick={() => (setReview(null), s.toast('Result accepted into parent context', 'success'))}>Accept into parent</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )

  if (current)
    return (
      <>
        <TaskDetail t={current} tree={tree} onReview={setReview} onBack={() => setOpen(null)} setStatus={(st) => setTasks((ts) => ts.map((x) => (x.id === current.id ? { ...x, status: st } : x)))} />
        {reviewModal}
      </>
    )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="px-8 pt-7">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Working</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">Agents, tasks and execution across registered projects</p>
          </div>
          <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setDialog(true)}>New task</Button>
        </div>
        <div className="mt-5 grid grid-cols-5 gap-3">
          {COLS.map((c) => (
            <button
              key={c}
              onClick={() => setFilter(filter === c ? null : c)}
              aria-pressed={filter === c}
              className={cx('rounded-xl border bg-surface px-4 py-3 text-left shadow-card transition-colors', filter === c ? 'border-accent' : 'border-line hover:border-muted/40')}
            >
              <div className="flex items-center gap-1.5 text-[12px] text-muted">
                <span className={cx('size-1.5 rounded-full', statusMeta[c].dot)} />
                {c === 'waiting' ? 'Waiting for approval' : statusMeta[c].label}
              </div>
              <div className="mt-1 font-mono text-[24px] font-semibold">{counts[c]}</div>
            </button>
          ))}
        </div>
        <div className="mt-5 flex items-center justify-between">
          <Tabs value={view} onChange={setView} tabs={[{ id: 'board', label: 'Board' }, { id: 'list', label: 'List' }, { id: 'timeline', label: 'Timeline' }, { id: 'tree', label: 'Agent tree' }]} />
          {filter && <Button size="sm" variant="ghost" onClick={() => setFilter(null)}><XCircle className="size-3.5" /> Clear filter: {statusMeta[filter].label}</Button>}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-8 pt-4 pb-8">
        {view === 'board' && (
          <div className="grid min-w-[1000px] grid-cols-5 gap-3">
            {COLS.filter((c) => !filter || c === filter).map((c) => (
              <div key={c} className="rounded-xl bg-surface-2/50 p-2">
                <div className="mb-2 flex items-center gap-2 px-1.5 pt-1 text-[12px] font-medium">
                  <span className={cx('size-1.5 rounded-full', statusMeta[c].dot)} />
                  {statusMeta[c].label}
                  <span className="font-mono text-muted">{counts[c]}</span>
                </div>
                <div className="space-y-2">
                  {tasks.filter((t) => t.status === c).map((t) => <TaskCard key={t.id} t={t} onOpen={() => setOpen(t.id)} />)}
                  {counts[c] === 0 && <div className="rounded-lg border border-dashed border-line py-6 text-center text-[12px] text-muted">None</div>}
                </div>
              </div>
            ))}
          </div>
        )}

        {view === 'list' && (
          <div className="overflow-hidden rounded-xl border border-line bg-surface">
            {shown.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-muted">No tasks recorded yet.</div>
            ) : (
              <table className="w-full text-[12.5px]">
                <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-muted">
                  <tr>{['Task', 'Project', 'Agent', 'Model', 'Step', 'Progress', 'Tokens', 'Elapsed', 'Status'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shown.map((t) => (
                    <tr key={t.id} onClick={() => setOpen(t.id)} className="cursor-pointer hover:bg-hover">
                      <td className="px-3 py-2.5"><div className="font-medium">{t.name}</div><div className="font-mono text-[10.5px] text-muted">{t.id}</div></td>
                      <td className="px-3 text-muted">{t.project}</td>
                      <td className="px-3">{t.agent}</td>
                      <td className="px-3 text-muted">{t.model}</td>
                      <td className="max-w-48 truncate px-3 text-muted">{t.step}</td>
                      <td className="w-28 px-3"><Progress value={t.progress} tone={t.status === 'failed' ? 'danger' : t.status === 'completed' ? 'success' : 'action'} /></td>
                      <td className="px-3 font-mono">{t.tokens ? fmt(t.tokens) : '—'}</td>
                      <td className="px-3 font-mono text-muted">{t.elapsed}</td>
                      <td className="px-3"><StatusBadge status={t.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {view === 'timeline' && (
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="mb-2 ml-[260px] flex justify-between font-mono text-[10.5px] text-muted">
              {['−75m', '−60m', '−45m', '−30m', '−15m', 'now'].map((x) => <span key={x}>{x}</span>)}
            </div>
            {shown.filter((t) => t.status !== 'queued').length === 0 ? (
              <div className="py-10 text-center text-[13px] text-muted">No active timeline runs yet.</div>
            ) : (
              shown.filter((t) => t.status !== 'queued').map((t) => (
                <button key={t.id} onClick={() => setOpen(t.id)} className="flex w-full items-center gap-3 rounded-md py-1.5 hover:bg-hover">
                  <div className="w-[248px] shrink-0 truncate pl-1 text-left text-[12.5px]">{t.name}</div>
                  <div className="relative h-6 flex-1 rounded bg-surface-2/60">
                    <div
                      className={cx('absolute top-1 bottom-1 flex items-center rounded px-1.5 font-mono text-[10px] text-white', statusMeta[t.status].dot, t.status === 'running' && 'animate-forge-pulse')}
                      style={{ right: `${((t.started - t.duration > 0 ? t.started - t.duration : 0) / 75) * 100}%`, width: `${Math.max(3, (Math.min(t.duration, t.started) / 75) * 100)}%` }}
                    >
                      {t.elapsed}
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        )}

        {view === 'tree' && (
          <div className="rounded-xl border border-line bg-surface p-4">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-[13px] font-semibold">Agent execution hierarchy</div>
                <div className="text-[12px] text-muted">Subagent runs and delegated verification sessions appear here.</div>
              </div>
              <Button size="sm" icon={<Plus className="size-3.5" />} onClick={() => setDialog(true)}>New task</Button>
            </div>
            {tree ? (
              <TreeView a={tree} onReview={setReview} />
            ) : (
              <div className="rounded-lg border border-dashed border-line py-10 text-center text-[13px] text-muted">
                No agent hierarchy active yet.
              </div>
            )}
          </div>
        )}
      </div>
      <NewTaskDialog open={dialog} onClose={() => setDialog(false)} onCreate={create} tree={tree} />
      {reviewModal}
    </div>
  )
}
