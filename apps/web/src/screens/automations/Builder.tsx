import { useState, type ReactNode } from 'react'
import {
  ArrowDown, ArrowLeft, ArrowUp, Bell, Bot, Calendar, CheckCircle2, FileSearch, GitPullRequest, Hand, Plug, Plus, Sparkles, Split, Trash2, Wand2, Webhook, XCircle, Zap,
} from 'lucide-react'
import type { Automation, FlowNode } from '../../data'
import { useStore } from '../../store'
import { Badge, Button, cx, IconButton, SectionLabel, Switch } from '../../ui'
import { ACTIONS, TRIGGERS, countActions, draftFromText, find, insert, make, move, remove, update, type Target } from './flow'

const ICON: Record<string, ReactNode> = {
  schedule: <Calendar />, webhook: <Webhook />, github: <GitPullRequest />, file: <FileSearch />, manual: <Hand />,
  agent: <Bot />, skill: <Sparkles />, mcp: <Plug />, notify: <Bell />, condition: <Split />,
}
const KIND_STYLE = { trigger: 'border-accent/50 bg-accent/[0.06]', action: 'border-line bg-surface', condition: 'border-violet-500/40 bg-violet-500/[0.05]' }

const inputCls = 'h-8 w-full rounded-lg border border-line bg-bg px-2.5 text-[12.5px] outline-none focus:border-action'
const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block"><span className="mb-1 block text-[11.5px] font-medium text-muted">{label}</span>{children}</label>
)

export function Builder({ initial, onCancel, onSave }: { initial?: Automation; onCancel: () => void; onSave: (a: Automation, enable: boolean) => void }) {
  const s = useStore()
  const mcpToolNames = s.liveMcpServers.flatMap((sv) => sv.tools.map((t) => `${sv.id}.${t.name}`))
  const optionsByType: Record<string, string[]> = {
    schedule: ['Every day at 02:00', 'Every hour', 'Mondays at 09:00', 'Weekdays at 18:00'],
    github: ['pull_request.opened', 'pull_request.merged', 'push · main', 'issues.labeled · bug'],
    skill: ['/code-review', '/dependency-audit', '/test-writer', '/release-notes', '/usage-report'],
    mcp: mcpToolNames.length > 0 ? mcpToolNames : ['agent-workspace.get_active_project', 'workspace.read_file'],
    notify: ['Desktop notification', 'Email', 'Slack · #eng'],
    agent: (s.models.length > 0 ? s.models : [s.model]).map((m) => `General agent · ${m.label}`),
  }
  const projectOptions = s.projects.length > 0 ? s.projects : [s.project]
  const [name, setName] = useState(initial?.name ?? '')
  const [project, setProject] = useState(initial?.project ?? s.project.name)
  const [nodes, setNodes] = useState<FlowNode[]>(initial?.nodes ?? [])
  const [sel, setSel] = useState<string | null>(initial?.nodes[0]?.id ?? null)
  const [target, setTarget] = useState<Target>(null)
  const [retry, setRetry] = useState(initial?.retry ?? { attempts: 3, backoff: 'exponential' as const })
  const [approval, setApproval] = useState(initial?.writeNeedsApproval ?? true)
  const [budget, setBudget] = useState(initial?.budget ?? 50_000)
  const [prompt, setPrompt] = useState('')

  const trigger = nodes.find((n) => n.kind === 'trigger')
  const selected = find(nodes, sel)
  const actions = countActions(nodes)
  const issues = [!trigger && 'Add a trigger', actions === 0 && 'Add at least one action', !name.trim() && 'Name the automation'].filter(Boolean) as string[]
  const writes = JSON.stringify(nodes).match(/create_|write_|terminal|push/g)?.length ?? 0

  const setTrigger = (t: (typeof TRIGGERS)[number]) => {
    const n = make('trigger', t.type, t.label, t.detail)
    setNodes((xs) => [n, ...xs.filter((x) => x.kind !== 'trigger')])
    setSel(n.id)
  }
  const add = (n: FlowNode) => {
    setNodes((xs) => insert(xs, target, n))
    setSel(n.id)
  }
  const generate = () => {
    const d = draftFromText(prompt)
    setNodes(d.nodes)
    if (!name.trim()) setName(d.name)
    setSel(d.nodes[0].id)
    setTarget(null)
    s.toast('Draft workflow generated — review each step before saving', 'success')
  }
  const build = (): Automation => ({
    id: initial?.id ?? `AUT-${Date.now().toString(36)}`,
    name: name.trim(),
    project,
    status: initial?.status ?? 'paused',
    trigger: trigger ? `${trigger.label} · ${trigger.detail}` : '',
    next: trigger?.type === 'schedule' ? 'Scheduled' : trigger?.type === 'manual' ? 'Manual' : 'On event',
    lastRun: initial?.lastRun ?? 'Never',
    runs: initial?.runs ?? 0,
    successRate: initial?.successRate ?? 100,
    nodes,
    retry,
    writeNeedsApproval: approval,
    budget,
  })

  // Render functions (not nested components) so canvas nodes keep focus across re-renders.
  const nodeCard = (n: FlowNode, list: FlowNode[]) => {
    const i = list.indexOf(n)
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={`${n.label}: ${n.detail}`}
        aria-pressed={sel === n.id}
        onClick={() => setSel(n.id)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSel(n.id))}
        className={cx('group relative w-[280px] cursor-pointer rounded-xl border px-3 py-2.5 shadow-card transition-shadow', KIND_STYLE[n.kind], sel === n.id && 'ring-2 ring-action')}
      >
        <div className="flex items-center gap-2">
          <span className="flex size-6 items-center justify-center rounded-md bg-surface-2 text-muted [&>svg]:size-3.5">{ICON[n.type]}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-muted">{n.kind}</div>
            <div className="truncate text-[12.5px] font-medium">{n.label}</div>
          </div>
          {n.kind !== 'trigger' && (
            <div className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
              <IconButton label={`Move ${n.label} up`} className="size-6" disabled={i <= 0 || list[i - 1]?.kind === 'trigger'} onClick={(e) => (e.stopPropagation(), setNodes((xs) => move(xs, n.id, -1)))}><ArrowUp /></IconButton>
              <IconButton label={`Move ${n.label} down`} className="size-6" disabled={i === list.length - 1} onClick={(e) => (e.stopPropagation(), setNodes((xs) => move(xs, n.id, 1)))}><ArrowDown /></IconButton>
              <IconButton label={`Remove ${n.label}`} className="size-6" onClick={(e) => (e.stopPropagation(), setNodes((xs) => remove(xs, n.id)), sel === n.id && setSel(null))}><Trash2 /></IconButton>
            </div>
          )}
        </div>
        <div className="mt-1.5 truncate font-mono text-[11px] text-muted">{n.detail}</div>
      </div>
    )
  }

  const connector = () => <div className="mx-auto h-5 w-px bg-line" aria-hidden />
  const addHere = (t: Target, label: string) => {
    const on = JSON.stringify(t) === JSON.stringify(target)
    return (
      <button onClick={() => setTarget(t)} aria-pressed={on} className={cx('flex h-7 w-[280px] items-center justify-center gap-1 rounded-lg border border-dashed text-[11.5px]', on ? 'border-action bg-action/[0.06] text-action-fg' : 'border-line text-muted hover:text-fg')}>
        <Plus className="size-3" /> {on ? `Adding to ${label}` : `Add to ${label}`}
      </button>
    )
  }

  const chain = (list: FlowNode[], depth: number): ReactNode => (
    <>
      {list.map((n, i) => (
        <div key={n.id} className="flex flex-col items-center">
          {i > 0 && connector()}
          {nodeCard(n, list)}
          {n.kind === 'condition' && (
            <div className="mt-3 flex gap-4 rounded-xl border border-dashed border-violet-500/30 p-3">
              {(['yes', 'no'] as const).map((b) => (
                <div key={b} className="flex flex-col items-center">
                  <Badge tone={b === 'yes' ? 'success' : 'neutral'} className="mb-2">{b === 'yes' ? 'If true' : 'Otherwise'}</Badge>
                  {chain(n[b] ?? [], depth + 1)}
                  {(n[b]?.length ?? 0) > 0 && connector()}
                  {addHere({ cond: n.id, branch: b }, b === 'yes' ? '“true” branch' : '“otherwise” branch')}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </>
  )

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-13 shrink-0 items-center gap-3 border-b border-line px-5">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onCancel}>Automations</Button>
        <span className="h-4 w-px bg-line" />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Untitled automation" aria-label="Automation name" className="h-8 w-72 rounded-md bg-transparent px-2 text-[15px] font-semibold outline-none placeholder:text-muted hover:bg-hover focus:bg-hover" />
        <div className="flex-1" />
        {issues.length > 0 ? <span className="flex items-center gap-1.5 text-[12px] text-muted"><XCircle className="size-3.5 text-danger-fg" />{issues[0]}</span> : <span className="flex items-center gap-1.5 text-[12px] text-success-fg"><CheckCircle2 className="size-3.5" />Ready to save</span>}
        <Button size="sm" disabled={issues.length > 0} onClick={() => onSave(build(), false)}>Save</Button>
        <Button size="sm" variant="accent" icon={<Zap className="size-3.5" />} disabled={issues.length > 0} onClick={() => onSave(build(), true)}>Save & enable</Button>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-[230px_1fr_320px]">
        {/* Library */}
        <div className="overflow-y-auto border-r border-line bg-sidebar p-3">
          <SectionLabel className="mb-1.5 px-1">Triggers</SectionLabel>
          {TRIGGERS.map((t) => (
            <button key={t.type} onClick={() => setTrigger(t)} className={cx('mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-hover [&>svg]:size-3.5 [&>svg]:text-muted', trigger?.type === t.type && 'bg-surface-2')}>
              {ICON[t.type]}{t.label}
            </button>
          ))}
          <SectionLabel className="mt-4 mb-1.5 px-1">Actions</SectionLabel>
          {ACTIONS.map((a) => (
            <button key={a.type} onClick={() => add(make('action', a.type, a.label, a.detail))} className="mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-hover [&>svg]:size-3.5 [&>svg]:text-muted">
              {ICON[a.type]}{a.label}
            </button>
          ))}
          <SectionLabel className="mt-4 mb-1.5 px-1">Logic</SectionLabel>
          <button onClick={() => add(make('condition', 'condition', 'Condition', 'result.ok === true'))} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] hover:bg-hover [&>svg]:size-3.5 [&>svg]:text-muted">
            {ICON.condition}Conditional branch
          </button>
          <SectionLabel className="mt-4 mb-1.5 px-1">MCP tools</SectionLabel>
          {optionsByType.mcp.slice(0, 7).map((t) => (
            <button key={t} onClick={() => add(make('action', 'mcp', 'MCP tool', t))} className="mb-0.5 block w-full truncate rounded-lg px-2 py-1 text-left font-mono text-[11px] text-muted hover:bg-hover hover:text-fg">
              {t}
            </button>
          ))}
        </div>

        {/* Canvas */}
        <div className="flex min-h-0 flex-col">
          <form onSubmit={(e) => (e.preventDefault(), prompt.trim() && generate())} className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2.5">
            <Wand2 className="size-4 text-accent-fg" />
            <input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Describe it: “Every night audit dependencies and if critical, open an issue”" aria-label="Describe automation" className="h-8 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted" />
            <Button type="submit" size="sm" variant="secondary" disabled={!prompt.trim()}>Generate draft</Button>
          </form>
          <div className="min-h-0 flex-1 overflow-auto bg-[radial-gradient(var(--forge-line)_1px,transparent_1px)] [background-size:18px_18px] p-8">
            <div className="flex min-w-max flex-col items-center">
              {!trigger && (
                <div className="flex w-[280px] flex-col items-center rounded-xl border-2 border-dashed border-accent/50 bg-surface px-4 py-5 text-center">
                  <Zap className="size-5 text-accent-fg" />
                  <div className="mt-1.5 text-[13px] font-medium">Select a trigger</div>
                  <div className="text-[11.5px] text-muted">Pick one from the library, or describe the automation above.</div>
                </div>
              )}
              {chain(nodes, 0)}
              {connector()}
              {addHere(null, 'main flow')}
            </div>
          </div>
        </div>

        {/* Configuration */}
        <div className="overflow-y-auto border-l border-line bg-sidebar/60 p-4">
          <SectionLabel className="mb-2">Step configuration</SectionLabel>
          {selected ? (
            <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
              <div className="flex items-center gap-2 text-[13px] font-medium [&>svg]:size-4 [&>svg]:text-muted">{ICON[selected.type]}{selected.label}</div>
              {selected.type === 'condition' || selected.type === 'file' || selected.type === 'webhook' ? (
                <Field label={selected.type === 'condition' ? 'Expression' : selected.type === 'file' ? 'Glob pattern' : 'Endpoint'}>
                  <input value={selected.detail} readOnly={selected.type === 'webhook'} onChange={(e) => setNodes((xs) => update(xs, selected.id, { detail: e.target.value }))} className={cx(inputCls, 'font-mono')} />
                </Field>
              ) : optionsByType[selected.type] ? (
                <Field label={selected.type === 'schedule' ? 'Schedule' : selected.type === 'github' ? 'Event' : selected.type === 'agent' ? 'Agent & model' : selected.type === 'notify' ? 'Channel' : selected.type === 'skill' ? 'Skill' : 'Tool'}>
                  <select value={selected.detail} onChange={(e) => setNodes((xs) => update(xs, selected.id, { detail: e.target.value }))} className={inputCls}>
                    {[...new Set([selected.detail, ...optionsByType[selected.type]])].map((o) => <option key={o}>{o}</option>)}
                  </select>
                </Field>
              ) : (
                <p className="text-[12px] text-muted">Runs when you trigger it from Aidly AI or the command palette.</p>
              )}
              {selected.type === 'webhook' && <p className="text-[11.5px] text-muted">Requests must be signed with the secret stored in your keychain.</p>}
              {selected.type === 'mcp' && /create_|write_/.test(selected.detail) && <Badge tone="accent">write · {approval ? 'needs approval' : 'auto-approved'}</Badge>}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-line p-4 text-[12px] text-muted">Select a step on the canvas to configure it.</p>
          )}

          <SectionLabel className="mt-5 mb-2">Execution settings</SectionLabel>
          <div className="space-y-3 rounded-xl border border-line bg-surface p-3">
            <Field label="Project scope">
              <select value={project} onChange={(e) => setProject(e.target.value)} className={inputCls}>{projectOptions.map((p) => <option key={p.id || p.name}>{p.name}</option>)}</select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Retry attempts">
                <select value={retry.attempts} onChange={(e) => setRetry({ ...retry, attempts: +e.target.value })} className={inputCls}>{[0, 1, 2, 3, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </Field>
              <Field label="Backoff">
                <select value={retry.backoff} onChange={(e) => setRetry({ ...retry, backoff: e.target.value as 'fixed' | 'exponential' })} className={inputCls}><option value="fixed">Fixed</option><option value="exponential">Exponential</option></select>
              </Field>
            </div>
            <Field label={`Token budget per run · ${(budget / 1000).toFixed(0)}K`}>
              <input type="range" min={10_000} max={200_000} step={10_000} value={budget} onChange={(e) => setBudget(+e.target.value)} className="w-full accent-[var(--forge-accent)]" />
            </Field>
          </div>

          <SectionLabel className="mt-5 mb-2">Permissions</SectionLabel>
          <div className="space-y-3 rounded-xl border border-line bg-surface p-3 text-[12.5px]">
            <div className="flex items-center justify-between gap-3">
              <div><div className="font-medium">Write actions need approval</div><div className="text-[11.5px] text-muted">{writes} write step{writes === 1 ? '' : 's'} in this flow</div></div>
              <Switch checked={approval} onChange={setApproval} label="Write actions need approval" />
            </div>
            <div className="text-[11.5px] text-muted">Runs as <span className="font-mono text-fg">{projectOptions.find((p) => p.name === project)?.identity ?? s.project.identity}</span> inside <span className="font-mono text-fg">{projectOptions.find((p) => p.name === project)?.root ?? s.project.root}</span>. Destructive actions always ask.</div>
          </div>
        </div>
      </div>
    </div>
  )
}
