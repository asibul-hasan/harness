import { useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Cpu, Eye, EyeOff, FileCode2, FileText, Layers, Wrench, X } from 'lucide-react'
import { fmt } from '../data'
import { CONTEXT_PARTS, TREE, type MemNode as Node } from '../memory'
import { useStore, type InspectorTab } from '../store'
import { Badge, cx, IconButton, Modal, SectionLabel, Switch } from '../ui'

function TreeNode({ n, depth, onOpen }: { n: Node; depth: number; onOpen: (n: Node) => void }) {
  const [open, setOpen] = useState(depth < 1)
  const isMsg = n.level === 'msg'
  return (
    <div>
      <div
        className="group flex items-center gap-1.5 rounded-md py-1 pr-1.5 hover:bg-hover"
        style={{ paddingLeft: depth * 14 + 4 }}
      >
        {isMsg ? (
          <span className="w-4" />
        ) : (
          <button
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={`${open ? 'Collapse' : 'Expand'} ${n.id}`}
            className="flex size-4 items-center justify-center text-muted"
          >
            {open ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
          </button>
        )}
        <span
          className={cx(
            'shrink-0 rounded px-1 font-mono text-[9.5px] font-semibold',
            isMsg ? 'bg-surface-2 text-muted' : 'bg-accent/15 text-accent-fg'
          )}
        >
          {isMsg ? n.id : n.level}
        </span>
        <button onClick={() => (isMsg ? onOpen(n) : setOpen(!open))} className="min-w-0 flex-1 truncate text-left text-[12px]" title={n.title}>
          {n.title}
        </button>
        <span title={n.inCtx ? 'In current context' : 'Not in context — retrievable'}>
          {n.inCtx ? <Eye className="size-3 text-success-fg" /> : <EyeOff className="size-3 text-muted/60" />}
        </span>
      </div>
      {open && n.children?.map((c) => <TreeNode key={c.id} n={c} depth={depth + 1} onOpen={onOpen} />)}
    </div>
  )
}

function ContextTab() {
  const s = useStore()
  const liveParts = s.daemonConnected ? s.activeSession?.contextParts : undefined
  const parts =
    liveParts && liveParts.length > 0
      ? liveParts
      : (() => {
          const base = CONTEXT_PARTS.reduce((a, b) => a + b.t, 0)
          const delta = s.usage.context - base
          return CONTEXT_PARTS.map((p) => ({
            ...p,
            t:
              p.k === 'Conversation history'
                ? p.t + Math.round(delta * 0.7)
                : p.k === 'Tool outputs'
                  ? p.t + (delta - Math.round(delta * 0.7))
                  : p.t,
          }))
        })()
  const total = Math.max(1, parts.reduce((a, b) => a + b.t, 0))
  const [sel, setSel] = useState<number | null>(null)
  const [msg, setMsg] = useState<Node | null>(null)

  return (
    <div className="space-y-5 p-4">
      <div>
        <div className="flex items-baseline justify-between">
          <SectionLabel>Request composition</SectionLabel>
          <span className="font-mono text-[11px] text-muted">
            {fmt(total)} / {fmt(s.model.ctx)}
          </span>
        </div>
        <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-surface-2">
          {parts.map((p, i) => (
            <button
              key={p.k}
              onClick={() => setSel(sel === i ? null : i)}
              aria-label={p.k}
              className={cx('h-full transition-opacity', sel !== null && sel !== i && 'opacity-30')}
              style={{ width: `${Math.max(1, (p.t / s.model.ctx) * 100)}%`, background: p.c }}
            />
          ))}
        </div>
        <div className="mt-3 space-y-px">
          {parts.map((p, i) => (
            <div key={p.k}>
              <button
                onClick={() => setSel(sel === i ? null : i)}
                className={cx(
                  'flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left text-[12px] hover:bg-hover',
                  sel === i && 'bg-surface-2'
                )}
              >
                <span className="size-2 shrink-0 rounded-sm ring-1 ring-line" style={{ background: p.c }} />
                <span className="flex-1 truncate">{p.k}</span>
                <span className="font-mono text-[11px] text-muted">{fmt(p.t)}</span>
                <span className="w-8 text-right font-mono text-[10.5px] text-muted">
                  {Math.round((p.t / total) * 100)}%
                </span>
              </button>
              {sel === i && (
                <div className="animate-forge-in mx-1.5 mb-1 rounded-md border border-line bg-bg px-2.5 py-1.5 font-mono text-[11px] text-muted">
                  source → <span className="text-fg">{p.src}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between">
          <SectionLabel>Summary tree</SectionLabel>
          <span className="flex items-center gap-2 text-[10.5px] text-muted">
            {s.daemonConnected && (s.activeSession?.messages.length || 0) > 2 && (
              <button
                onClick={() => void s.compactActiveSession()}
                className="font-medium text-accent-fg hover:underline"
              >
                Compact
              </button>
            )}
            <span className="flex items-center gap-1">
              <Eye className="size-3 text-success-fg" />
              in context
            </span>
          </span>
        </div>
        <div className="rounded-lg border border-line bg-surface p-1">
          {s.daemonConnected ? (
            (s.activeSession?.summaryTree || []).length > 0 ? (
              (s.activeSession?.summaryTree || []).map((n) => (
                <TreeNode key={n.id} n={n} depth={0} onOpen={setMsg} />
              ))
            ) : (
              <div className="px-2 py-2.5 text-[11.5px] text-muted">
                No compactions yet in this session.
              </div>
            )
          ) : (
            TREE.map((n) => <TreeNode key={n.id} n={n} depth={0} onOpen={setMsg} />)
          )}
        </div>
      </div>

      <div>
        <SectionLabel className="mb-1.5">Compaction events</SectionLabel>
        <div className="space-y-1.5 text-[12px]">
          {(s.daemonConnected
            ? (s.activeSession?.compactions || []).map((c) => ({
                t: c.at,
                d: `${c.summarizedCount} msgs → ${c.summaryId}`,
                saved: fmt(c.savedTokens),
              }))
            : [
                { t: '42 min ago', d: '38 msgs → S2.1, S2.2', saved: '61.4K' },
                { t: '1 h ago', d: '22 msgs → S1.1, S1.2', saved: '28.9K' },
              ]
          ).map((e) => (
            <div key={e.t + e.d} className="flex items-center gap-2 rounded-md bg-surface-2 px-2.5 py-1.5">
              <Layers className="size-3.5 text-accent-fg" />
              <span className="flex-1">{e.d}</span>
              <span className="font-mono text-[10.5px] text-muted">
                -{e.saved} · {e.t}
              </span>
            </div>
          ))}
          {s.daemonConnected && (s.activeSession?.compactions || []).length === 0 && (
            <div className="rounded-md bg-surface-2 px-2.5 py-1.5 text-[11.5px] text-muted">
              Compactions appear here when history is summarized.
            </div>
          )}
        </div>
      </div>

      <Modal open={!!msg} onClose={() => setMsg(null)} label="Original message" width={520}>
        {msg && (
          <div>
            <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
              <div>
                <div className="text-[11px] text-muted">Original message · {msg.id} · S3 &gt; S2 &gt; S1</div>
                <div className="text-[14px] font-semibold">{msg.who}</div>
              </div>
              <IconButton label="Close" onClick={() => setMsg(null)}>
                <X />
              </IconButton>
            </div>
            <p className="px-5 py-4 text-[14px] leading-relaxed">{msg.text}</p>
            <div className="flex items-center gap-2 border-t border-line px-5 py-3 text-[11.5px] text-muted">
              {msg.inCtx ? <Badge tone="success">In current context</Badge> : <Badge>Not in context</Badge>}
              <span className="font-mono">{msg.tokens} tokens</span>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

function ToolsTab() {
  const s = useStore()
  const [enabled, setEnabled] = useState<Record<string, boolean>>({})
  return (
    <div className="space-y-4 p-4">
      {s.liveMcpServers.map((sv) => (
        <div key={sv.id}>
          <div className="mb-1 flex items-center gap-2">
            <span
              className={cx(
                'size-1.5 rounded-full',
                sv.status === 'connected' ? 'bg-success' : sv.status === 'error' ? 'bg-danger' : 'bg-muted'
              )}
            />
            <span className="text-[12.5px] font-medium">{sv.name}</span>
            <span className="font-mono text-[10.5px] text-muted">
              {sv.transport}
              {sv.latency ? ` · ${sv.latency}ms` : ''}
            </span>
            <div className="flex-1" />
            {sv.status !== 'connected' && (
              <Badge tone={sv.status === 'error' ? 'danger' : 'neutral'}>{sv.status}</Badge>
            )}
          </div>
          {sv.tools.map((t) => {
            const k = sv.id + t.name
            const on = enabled[k] ?? t.perm === 'read'
            return (
              <div key={t.name} className="flex items-center gap-2 rounded-md py-1 pr-1 pl-3.5 hover:bg-hover">
                <Wrench className="size-3 text-muted" />
                <span className="flex-1 truncate font-mono text-[11.5px]">{t.name}</span>
                <Badge tone={t.perm === 'write' ? 'accent' : 'neutral'}>{t.perm}</Badge>
                <Switch checked={on} onChange={(v) => setEnabled({ ...enabled, [k]: v })} label={`Enable ${t.name}`} />
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function FilesTab() {
  const s = useStore()
  const liveFiles = s.daemonConnected
    ? [
        ...(s.activeSession?.files || []).map((f) => ({
          ...f,
          icon: f.kind === 'Attached' ? <FileText /> : <FileCode2 />,
        })),
        ...s.gitChanges
          .filter((g) => !(s.activeSession?.files || []).some((f) => f.p === g.path))
          .map((g) => ({ p: g.path, kind: g.kind, add: 0, del: 0, icon: <FileCode2 /> })),
      ]
    : [
        { p: 'ledger-spec.pdf', kind: 'Attached', add: 0, del: 0, icon: <FileText /> },
        { p: 'src/ledger/reconcile.ts', kind: 'Created', add: 41, del: 0, icon: <FileCode2 /> },
        { p: 'src/ledger/index.ts', kind: 'Modified', add: 1, del: 0, icon: <FileCode2 /> },
        { p: 'src/ledger/reconcile.test.ts', kind: 'Created', add: 96, del: 0, icon: <FileCode2 /> },
        { p: 'db/schema.prisma', kind: 'Referenced', add: 0, del: 0, icon: <FileCode2 /> },
      ]

  return (
    <div className="p-4">
      <div className="mb-3 rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-[11px] text-muted">
        scope · {s.project.root} · {s.project.branch}
      </div>
      {liveFiles.length === 0 && (
        <div className="py-6 text-center text-[12px] text-muted">Clean working tree and no files touched yet.</div>
      )}
      {liveFiles.map((f) => (
        <div
          key={f.p}
          className="flex items-center gap-2 rounded-md px-1.5 py-1.5 hover:bg-hover [&>svg]:size-3.5 [&>svg]:text-muted"
        >
          {f.icon}
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]">{f.p}</span>
          {f.add > 0 && <span className="font-mono text-[10.5px] text-success-fg">+{f.add}</span>}
          <Badge tone={f.kind === 'Created' ? 'success' : f.kind === 'Modified' ? 'action' : 'neutral'}>
            {f.kind}
          </Badge>
        </div>
      ))}
    </div>
  )
}

function ActivityTab() {
  const s = useStore()
  const ev =
    s.daemonConnected && s.activeSession
      ? s.activeSession.activity
      : [
          { t: '14:32:08', k: 'model', d: 'GPT-5 · turn 26', m: '3.1s · 2.4K in / 680 out' },
          { t: '14:32:04', k: 'tool', d: 'github.search_issues', m: '182ms' },
          { t: '14:32:03', k: 'tool', d: 'filesystem.read_file', m: '6ms' },
          { t: '14:31:40', k: 'agent', d: 'Spawned Build, Verify, Recon', m: '3 sessions' },
          { t: '14:29:12', k: 'compact', d: 'Compaction · 38 msgs', m: '-61.4K' },
          { t: '14:28:55', k: 'model', d: 'GPT-5 · turn 25', m: '2.2s · 1.9K in / 410 out' },
        ]
  const icon = { model: <Cpu />, tool: <Wrench />, agent: <Layers />, compact: <Layers />, approval: <Layers /> }
  return (
    <div className="p-4">
      {ev.length === 0 ? (
        <div className="py-6 text-center text-[12px] text-muted">No turns recorded in this session yet.</div>
      ) : (
        <ol className="relative border-l border-line pl-4">
          {ev.map((e, i) => (
            <li key={i} className="relative pb-3.5 last:pb-0">
              <span className="absolute top-0.5 -left-[25px] flex size-4.5 items-center justify-center rounded-full border border-line bg-surface text-muted [&>svg]:size-2.5">
                {icon[e.k as keyof typeof icon] || <Cpu />}
              </span>
              <div className="text-[12px] font-medium">{e.d}</div>
              <div className="font-mono text-[10.5px] text-muted">
                {e.t} · {e.m}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

const TABS: { id: InspectorTab; label: string }[] = [
  { id: 'context', label: 'Context' },
  { id: 'tools', label: 'Tools' },
  { id: 'files', label: 'Files' },
  { id: 'activity', label: 'Activity' },
]

export function Inspector({ overlay }: { overlay?: boolean }) {
  const s = useStore()
  const drag = useRef<{ x: number; w: number } | null>(null)

  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, w: s.inspectorWidth }
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onMove = (e: React.PointerEvent) => {
    if (!drag.current) return
    s.setInspectorWidth(Math.max(280, Math.min(520, drag.current.w + (drag.current.x - e.clientX))))
  }

  return (
    <aside
      aria-label="Inspector"
      className={cx(
        'flex h-full shrink-0 flex-col border-l border-line bg-sidebar',
        overlay ? 'absolute top-0 right-0 bottom-0 z-30 shadow-2xl' : 'relative'
      )}
      style={{ width: s.inspectorWidth }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize inspector"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') s.setInspectorWidth(Math.min(520, s.inspectorWidth + 16))
          if (e.key === 'ArrowRight') s.setInspectorWidth(Math.max(280, s.inspectorWidth - 16))
        }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        className="group absolute top-0 bottom-0 -left-1 z-10 w-2 cursor-col-resize"
      >
        <span className="absolute top-0 bottom-0 left-[3px] w-0.5 bg-transparent transition-colors group-hover:bg-action/60 group-focus-visible:bg-action" />
      </div>
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-2">
        <div role="tablist" className="flex flex-1 gap-0.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={s.inspectorTab === t.id}
              onClick={() => s.setInspectorTab(t.id)}
              className={cx(
                'relative h-11 px-2.5 text-[12.5px] font-medium transition-colors',
                s.inspectorTab === t.id ? 'text-fg' : 'text-muted hover:text-fg'
              )}
            >
              {t.label}
              {s.inspectorTab === t.id && (
                <span className="absolute right-2 bottom-0 left-2 h-0.5 rounded-full bg-accent" />
              )}
            </button>
          ))}
        </div>
        <IconButton label="Close inspector" onClick={() => s.setInspectorOpen(false)}>
          <X />
        </IconButton>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {s.inspectorTab === 'context' && <ContextTab />}
        {s.inspectorTab === 'tools' && <ToolsTab />}
        {s.inspectorTab === 'files' && <FilesTab />}
        {s.inspectorTab === 'activity' && <ActivityTab />}
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-line px-4 py-2 font-mono text-[10.5px] text-muted">
        <span className={cx('size-1.5 rounded-full', s.daemonConnected ? 'bg-success' : 'bg-accent')} />{' '}
        {s.activeSession?.id || 'SES-000124'} · {s.model.label}
      </div>
    </aside>
  )
}
