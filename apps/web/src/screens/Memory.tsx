import { Fragment, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowUpRight, Brain, ChevronDown, ChevronRight, Eye, EyeOff, FileText, Globe, Layers, Link2, Pin, PinOff, Plus, RefreshCw, Search, Trash2, Upload,
} from 'lucide-react'
import { fmt } from '../data'
import { CONTEXT_PARTS, INSTRUCTION_LAYERS, KNOWLEDGE, MEMORY_SEED, SESSION_LOGS, TREE, type ContextPart, type MemNode, type MemoryEntry } from '../memory'
import { useStore, type MemoryTab } from '../store'
import { Badge, Button, Card, cx, IconButton, Modal, Progress, SectionLabel } from '../ui'

const TABS: { id: MemoryTab; label: string }[] = [
  { id: 'project', label: 'Project Memory' },
  { id: 'global', label: 'Global Instructions' },
  { id: 'knowledge', label: 'Knowledge' },
  { id: 'logs', label: 'Session Logs' },
  { id: 'tree', label: 'Summary Tree' },
  { id: 'context', label: 'Context Inspector' },
]

const KIND_TONE = { fact: 'neutral', decision: 'action', preference: 'success', constraint: 'accent' } as const

function ProjectMemory() {
  const s = useStore()
  const [items, setItems] = useState<MemoryEntry[]>(MEMORY_SEED)
  const [q, setQ] = useState('')
  const [draft, setDraft] = useState('')
  const list = items.filter((m) => m.project === s.project.id && m.text.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(b.pinned) - Number(a.pinned))

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 rounded-lg bg-surface-2 px-3 py-1.5 font-mono text-[12px]">
          <Brain className="size-3.5 text-success-fg" /> mem://{s.project.id}
        </div>
        <span className="text-[12.5px] text-muted">Isolated to {s.project.name}. Other projects can’t read these entries.</span>
        <div className="flex-1" />
        <label className="flex h-8 w-56 items-center gap-2 rounded-lg border border-line bg-surface px-2.5 focus-within:border-action">
          <Search className="size-3.5 text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search memory" aria-label="Search memory" className="flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-muted" />
        </label>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim()) return
          setItems((xs) => [{ id: `MEM-${80 + xs.length}`, text: draft.trim(), project: s.project.id, source: 'Added manually', kind: 'fact', pinned: false, uses: 0, added: 'Just now' }, ...xs])
          setDraft('')
          s.toast('Memory entry added', 'success')
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add something the agent should always remember about this project…" aria-label="New memory entry" className="h-9 flex-1 rounded-lg border border-line bg-surface px-3 text-[13px] outline-none placeholder:text-muted focus:border-action" />
        <Button type="submit" variant="primary" icon={<Plus className="size-4" />} disabled={!draft.trim()}>Add</Button>
      </form>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {list.length === 0 && <div className="py-10 text-center text-[13px] text-muted">{q ? 'No entries match your search.' : 'No memory for this project yet.'}</div>}
        {list.map((m) => (
          <div key={m.id} className="flex items-start gap-3 border-b border-line px-4 py-3 last:border-0">
            <button onClick={() => setItems((xs) => xs.map((x) => (x.id === m.id ? { ...x, pinned: !x.pinned } : x)))} aria-label={m.pinned ? `Unpin ${m.id}` : `Pin ${m.id}`} className={cx('mt-0.5', m.pinned ? 'text-accent-fg' : 'text-muted hover:text-fg')}>
              {m.pinned ? <Pin className="size-4" /> : <PinOff className="size-4" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="text-[13.5px]">{m.text}</div>
              <div className="mt-1 flex items-center gap-2 text-[11.5px] text-muted">
                <Badge tone={KIND_TONE[m.kind]}>{m.kind}</Badge>
                <button onClick={() => s.setMemoryTab('logs')} className="flex items-center gap-1 font-mono hover:text-fg"><Link2 className="size-3" />{m.source}</button>
                <span>· used in {m.uses} requests · {m.added}</span>
              </div>
            </div>
            <IconButton label={`Delete ${m.id}`} onClick={() => setItems((xs) => xs.filter((x) => x.id !== m.id))}><Trash2 /></IconButton>
          </div>
        ))}
      </div>
    </div>
  )
}

function GlobalInstructions() {
  const s = useStore()
  const g = INSTRUCTION_LAYERS[0]
  return (
    <Card title={<span className="flex items-center gap-2"><Globe className="size-4 text-muted" />Global instructions <span className="font-mono text-[11px] font-normal text-muted">{g.file}</span></span>} action={<Button size="sm" icon={<ArrowUpRight className="size-3.5" />} onClick={() => (s.setInstrLayer('global'), s.setRoute('instructions'))}>Edit in Instructions & Rules</Button>}>
      <pre className="font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap">{g.body}</pre>
      <p className="mt-3 text-[12px] text-muted">Applied to every project. Project, path and session layers take precedence where they conflict.</p>
    </Card>
  )
}

function Knowledge() {
  const s = useStore()
  const [items, setItems] = useState(KNOWLEDGE)
  const reindex = (id: string) => {
    setItems((xs) => xs.map((k) => (k.id === id ? { ...k, status: 'indexing', updated: 'Now' } : k)))
    setTimeout(() => setItems((xs) => xs.map((k) => (k.id === id ? { ...k, status: 'indexed', chunks: k.chunks || 31 } : k))), 1500)
  }
  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" icon={<Upload className="size-4" />} onClick={() => { const id = 'K' + (items.length + 1); setItems((xs) => [{ id, name: 'runbook-oncall.md', kind: 'Markdown', size: '12 KB', chunks: 0, status: 'indexing', updated: 'Now', project: s.project.name }, ...xs]); setTimeout(() => setItems((xs) => xs.map((k) => (k.id === id ? { ...k, status: 'indexed', chunks: 9 } : k))), 1500) }}>
          Add knowledge
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <table className="w-full text-[12.5px]">
          <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr>{['Source', 'Type', 'Scope', 'Chunks', 'Status', 'Updated', ''].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {items.map((k) => (
              <tr key={k.id}>
                <td className="px-3 py-2.5"><span className="flex items-center gap-2 font-medium"><FileText className="size-3.5 text-muted" />{k.name}</span></td>
                <td className="px-3 text-muted">{k.kind} · {k.size}</td>
                <td className="px-3"><Badge tone={k.project === 'Global' ? 'action' : 'neutral'}>{k.project}</Badge></td>
                <td className="px-3 font-mono">{k.chunks || '—'}</td>
                <td className="w-36 px-3">
                  {k.status === 'indexing' ? <div><span className="text-[11.5px] text-action-fg">Indexing…</span><Progress value={60} className="mt-1" /></div> : <Badge tone={k.status === 'stale' ? 'accent' : 'success'}>{k.status}</Badge>}
                </td>
                <td className="px-3 text-muted">{k.updated}</td>
                <td className="px-3 text-right">{k.status !== 'indexing' && <Button size="sm" variant="ghost" icon={<RefreshCw className="size-3" />} onClick={() => reindex(k.id)}>Re-index</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SessionLogs() {
  const [sel, setSel] = useState(SESSION_LOGS[0].id)
  const cur = SESSION_LOGS.find((x) => x.id === sel)!
  const lines: [string, string, string][] = [
    ['13:02:11', 'user', 'Add a reconciliation endpoint to the ledger module…'],
    ['13:02:14', 'model', 'GPT-5 · 2.1K in / 380 out · plan proposed'],
    ['13:02:15', 'tool', 'filesystem.read_file src/ledger/index.ts (6ms)'],
    ['13:31:40', 'compact', '22 messages → S1.1, S1.2 (−28.9K tokens)'],
    ['13:44:02', 'agent', 'spawn Recon, Build, Verify'],
    ['13:50:09', 'compact', '38 messages → S2.1, S2.2 (−61.4K tokens)'],
    ['14:32:08', 'approval', 'git.push requested · waiting'],
  ]
  const tone: Record<string, string> = { user: 'text-fg', model: 'text-action-fg', tool: 'text-muted', compact: 'text-accent-fg', agent: 'text-success-fg', approval: 'text-danger-fg' }
  return (
    <div className="grid grid-cols-[300px_1fr] gap-4">
      <div className="space-y-1">
        {SESSION_LOGS.map((x) => (
          <button key={x.id} onClick={() => setSel(x.id)} className={cx('w-full rounded-lg border px-3 py-2.5 text-left', sel === x.id ? 'border-line bg-surface shadow-card' : 'border-transparent hover:bg-hover')}>
            <div className="truncate text-[13px] font-medium">{x.title}</div>
            <div className="font-mono text-[10.5px] text-muted">{x.id} · {x.msgs} msgs · {x.compactions} compactions</div>
          </button>
        ))}
      </div>
      <Card title={<span>{cur.title} <span className="font-mono text-[11px] font-normal text-muted">{cur.id}</span></span>} action={<span className="text-[11.5px] text-muted">{cur.tools} tool calls · {cur.children} child agents · started {cur.started}</span>} padded={false}>
        <pre className="max-h-[420px] overflow-auto bg-bg p-4 font-mono text-[11.5px] leading-[1.8]">
          {lines.map(([t, k, m], i) => (
            <div key={i}><span className="text-muted">{t}</span> <span className={cx('inline-block w-16', tone[k])}>{k}</span> {m}</div>
          ))}
        </pre>
        <div className="border-t border-line px-4 py-2 text-[11px] text-muted">Full log retained — compaction never deletes originals; they remain reachable through the summary tree.</div>
      </Card>
    </div>
  )
}

function flatten(nodes: MemNode[]): MemNode[] {
  return nodes.flatMap((n) => [n, ...flatten(n.children ?? [])])
}

function SummaryTree() {
  const [sel, setSel] = useState<string>('S2.1')
  const [openIds, setOpenIds] = useState<Set<string>>(new Set(['S3', 'S2.1']))
  const [msg, setMsg] = useState<MemNode | null>(null)
  const all = useMemo(() => flatten(TREE), [])
  const node = all.find((n) => n.id === sel)!
  const msgs = flatten(node.children ?? []).filter((n) => n.level === 'msg')
  const toggle = (id: string) => setOpenIds((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })

  // A render function (not a nested component) so rows aren't remounted on every toggle.
  const row = (n: MemNode, depth: number): ReactNode => {
    const isMsg = n.level === 'msg'
    const open = openIds.has(n.id)
    return (
      <Fragment key={n.id}>
        <div className={cx('flex items-center gap-1.5 rounded-md py-1.5 pr-2', sel === n.id ? 'bg-surface-2' : 'hover:bg-hover')} style={{ paddingLeft: depth * 16 + 6 }}>
          {isMsg ? <span className="w-4" /> : (
            <button onClick={() => toggle(n.id)} aria-label={`${open ? 'Collapse' : 'Expand'} ${n.id}`} aria-expanded={open} className="flex size-4 items-center justify-center text-muted">
              {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            </button>
          )}
          <span className={cx('rounded px-1 font-mono text-[10px] font-semibold', isMsg ? 'bg-surface-2 text-muted' : 'bg-accent/15 text-accent-fg')}>{isMsg ? n.id : n.level}</span>
          <button onClick={() => (isMsg ? setMsg(n) : setSel(n.id))} className="min-w-0 flex-1 truncate text-left text-[12.5px]">{n.title}</button>
          {n.inCtx ? <Eye className="size-3.5 text-success-fg" aria-label="In current context" /> : <EyeOff className="size-3.5 text-muted" aria-label="Not in context" />}
          <span className="w-10 text-right font-mono text-[10.5px] text-muted">{fmt(n.tokens)}</span>
        </div>
        {open && n.children?.map((c) => row(c, depth + 1))}
      </Fragment>
    )
  }

  return (
    <div className="grid grid-cols-[1fr_1fr] gap-4">
      <Card title="SES-000124 · hierarchy" action={<span className="flex items-center gap-1 text-[11px] text-muted"><Eye className="size-3 text-success-fg" />in model context</span>} padded={false}>
        <div className="p-2">{TREE.map((n) => row(n, 0))}</div>
      </Card>
      <Card title={<span className="flex items-center gap-2"><span className="rounded bg-accent/15 px-1 font-mono text-[10px] font-semibold text-accent-fg">{node.level}</span>{node.id}</span>} action={node.inCtx ? <Badge tone="success">In context</Badge> : <Badge>Retrievable</Badge>}>
        <div className="text-[13.5px] font-medium">{node.title}</div>
        {node.summary && <p className="mt-2 text-[13px] leading-relaxed text-fg/85">{node.summary}</p>}
        <dl className="mt-3 grid grid-cols-3 gap-2 text-[12px]">
          {[['Tokens', fmt(node.tokens)], ['Covers', `${msgs.length} messages`], ['Compacted', node.compacted ?? '—']].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-surface-2 px-2.5 py-2"><dt className="text-[10.5px] text-muted">{k}</dt><dd className="font-mono">{v}</dd></div>
          ))}
        </dl>
        <SectionLabel className="mt-4 mb-1.5">Underlying messages</SectionLabel>
        <div className="space-y-1">
          {msgs.map((m) => (
            <button key={m.id} onClick={() => setMsg(m)} className="flex w-full items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-left hover:bg-hover">
              <span className="font-mono text-[10.5px] text-muted">{m.id}</span>
              <span className="flex-1 truncate text-[12.5px]">{m.text}</span>
              {m.inCtx ? <Eye className="size-3.5 text-success-fg" /> : <EyeOff className="size-3.5 text-muted" />}
            </button>
          ))}
        </div>
      </Card>
      <Modal open={!!msg} onClose={() => setMsg(null)} label="Original message" width={520}>
        {msg && (
          <div>
            <div className="border-b border-line px-5 py-3.5"><div className="text-[11px] text-muted">Original message · {msg.id}</div><div className="text-[14px] font-semibold">{msg.who}</div></div>
            <p className="px-5 py-4 text-[14px] leading-relaxed">{msg.text}</p>
            <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-[11.5px] text-muted">{msg.inCtx ? <Badge tone="success">In current context</Badge> : <Badge>Not in context</Badge>}<span className="font-mono">{msg.tokens} tokens</span></div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function ContextInspector() {
  const s = useStore()
  const [open, setOpen] = useState<string | null>('Project instructions')
  const base = CONTEXT_PARTS.reduce((a, b) => a + b.t, 0)
  const delta = s.usage.context - base
  const parts = CONTEXT_PARTS.map((p) => ({ ...p, t: p.k === 'Conversation history' ? p.t + Math.round(delta * 0.7) : p.k === 'Tool outputs' ? p.t + (delta - Math.round(delta * 0.7)) : p.t }))
  const total = parts.reduce((a, b) => a + b.t, 0)

  const trace = (p: ContextPart) => {
    const { route, ref } = p.origin
    if (route === 'instructions') s.setInstrLayer(ref as 'global' | 'project')
    if (route === 'memory') s.setMemoryTab(ref as MemoryTab)
    s.setRoute(route)
  }

  return (
    <div className="space-y-4">
      <Card title={`Next request · ${s.model.label}`} action={<span className="font-mono text-[12px] text-muted">{fmt(total)} / {fmt(s.model.ctx)} · {s.ctxPct}%</span>}>
        <div className="flex h-4 overflow-hidden rounded-md bg-surface-2">
          {parts.map((p) => <button key={p.k} aria-label={p.k} onClick={() => setOpen(p.k)} className={cx('h-full', open && open !== p.k && 'opacity-40')} style={{ width: `${(p.t / s.model.ctx) * 100}%`, background: p.c }} />)}
        </div>
        <p className="mt-2 text-[11.5px] text-muted">Ordered as sent to the model. Remaining {fmt(s.model.ctx - total)} tokens are free for the response and tool results.</p>
      </Card>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        {parts.map((p, i) => (
          <div key={p.k} className="border-b border-line last:border-0">
            <button onClick={() => setOpen(open === p.k ? null : p.k)} aria-expanded={open === p.k} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-hover">
              <span className="w-5 font-mono text-[11px] text-muted">{i + 1}</span>
              <span className="size-2.5 rounded-sm ring-1 ring-line" style={{ background: p.c }} />
              <span className="flex-1 text-[13px] font-medium">{p.k}</span>
              <span className="font-mono text-[11.5px] text-muted">{p.src}</span>
              <span className="w-14 text-right font-mono text-[12px]">{fmt(p.t)}</span>
              {open === p.k ? <ChevronDown className="size-3.5 text-muted" /> : <ChevronRight className="size-3.5 text-muted" />}
            </button>
            {open === p.k && (
              <div className="flex items-start gap-3 bg-bg px-4 py-3">
                <pre className="flex-1 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-fg/85">{p.sample}</pre>
                <Button size="sm" icon={<ArrowUpRight className="size-3.5" />} onClick={() => trace(p)}>Trace to source</Button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

export function Memory() {
  const s = useStore()
  const tab = s.memoryTab
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-7">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Memory & Context</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">What Aidly AI remembers, and exactly what the model receives — every item traceable to its source.</p>
          </div>
          <span className="flex items-center gap-1.5 text-[12px] text-muted"><Layers className="size-3.5 text-accent-fg" />Persists across sessions and model switches</span>
        </div>
        <div className="mt-5 border-b border-line">
          <div role="tablist" className="flex gap-1">
            {TABS.map((t) => (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => s.setMemoryTab(t.id)} className={cx('relative h-10 px-3 text-[13px] font-medium', tab === t.id ? 'text-fg' : 'text-muted hover:text-fg')}>
                {t.label}
                {tab === t.id && <span className="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-accent" />}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-5">
          {tab === 'project' && <ProjectMemory />}
          {tab === 'global' && <GlobalInstructions />}
          {tab === 'knowledge' && <Knowledge />}
          {tab === 'logs' && <SessionLogs />}
          {tab === 'tree' && <SummaryTree />}
          {tab === 'context' && <ContextInspector />}
        </div>
      </div>
    </div>
  )
}
