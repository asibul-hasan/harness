import { ArrowRight, Bot, Calendar, CheckCircle2, Clock, Coins, FolderPlus, GitBranch, Inbox, MessageSquarePlus, Plug, Plus, Shield, Workflow, Zap } from 'lucide-react'
import { fmt } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Progress, StatusBadge } from '../ui'

function Empty({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center py-6 text-center">
      <div className="mb-2.5 flex size-10 items-center justify-center rounded-xl bg-surface-2 text-muted [&>svg]:size-5">{icon}</div>
      <div className="text-[13px] font-medium">{title}</div>
      <p className="mt-0.5 max-w-[240px] text-[12px] text-muted">{body}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function Overview() {
  const s = useStore()
  const running = s.tasks.filter((t) => t.status === 'running' || t.status === 'waiting')
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })
  const attentionCount = s.projects.filter((p) => p.health !== 'healthy').length
  const connectedMcpCount = s.liveMcpServers.filter((m) => m.status === 'connected').length
  const connectedModelsCount = s.liveProviders.reduce(
    (acc, p) => (p.status === 'connected' || p.status === 'ready' ? acc + p.models.length : acc),
    0
  )

  const gitName = s.activeLiveProject?.verification.activeGitName
  const greetingName = gitName && gitName !== 'UNSET' ? gitName : null

  const kpis = [
    {
      k: 'Active tasks',
      v: String(running.length),
      sub: running.length === 0 ? 'Nothing running' : `${s.tasks.filter((t) => t.status === 'running').length} running · ${s.tasks.filter((t) => t.status === 'waiting').length} waiting`,
      icon: <Bot />,
      tone: 'text-action-fg',
      onClick: () => s.setRoute('working'),
    },
    {
      k: 'Pending approvals',
      v: String(s.pending.length),
      sub: s.pending.length === 0 ? 'All clear' : 'Needs your decision',
      icon: <Shield />,
      tone: 'text-accent-fg',
      onClick: s.pending[0] ? () => s.setApproval(s.pending[0]) : () => s.setRoute('permissions'),
    },
    {
      k: 'Projects',
      v: String(s.projects.length),
      sub: s.projects.length === 0 ? 'Add or register a project' : attentionCount > 0 ? `${attentionCount} needs attention` : 'All verified',
      icon: <GitBranch />,
      tone: 'text-success-fg',
      onClick: () => s.setRoute('projects'),
    },
    {
      k: 'Session lifetime tokens',
      v: fmt(s.usage.lifetime),
      sub: `$${s.cost.toFixed(4)} current session est.`,
      icon: <Coins />,
      tone: 'text-fg',
      onClick: () => s.setRoute('analytics'),
    },
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-7">
        <div className="flex items-end justify-between gap-6">
          <div>
            <div className="text-[12px] font-medium text-muted">{today}</div>
            <h1 className="mt-1 text-[26px] font-semibold tracking-tight">
              {greetingName ? `Welcome back, ${greetingName}` : 'Aidly AI Workspace'}
            </h1>
            <p className="mt-1 text-[14px] text-muted">
              {s.projects.length === 0 ? (
                'Register or create a project to begin building with project-isolated agents.'
              ) : (
                <>
                  Active scope <span className="font-medium text-fg">{s.project.name}</span> · {s.pending.length} decisions waiting · {connectedMcpCount} MCP server{connectedMcpCount === 1 ? '' : 's'} connected
                </>
              )}
            </p>
          </div>
          <Badge tone={s.daemonConnected ? 'success' : 'neutral'}>
            {s.daemonConnected ? 'Daemon connected' : s.testSeed ? 'Test harness' : 'Daemon offline'}
          </Badge>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="accent" icon={<MessageSquarePlus className="size-4" />} onClick={() => void s.createNewChat()}>
            New chat
          </Button>
          <Button icon={<FolderPlus className="size-4" />} onClick={() => s.setRoute('projects')}>
            Projects
          </Button>
          <Button icon={<Workflow className="size-4" />} onClick={() => s.setRoute('automations')}>
            Automations
          </Button>
          <Button icon={<Plug className="size-4" />} onClick={() => s.setRoute('mcp')}>
            MCP Servers
          </Button>
        </div>

        <div className="mt-6 grid grid-cols-4 gap-3">
          {kpis.map((k) => (
            <button key={k.k} onClick={k.onClick} className="group rounded-xl border border-line bg-surface p-4 text-left shadow-card transition-colors hover:border-muted/40">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-muted">{k.k}</span>
                <span className={cx('[&>svg]:size-4', k.tone)}>{k.icon}</span>
              </div>
              <div className="mt-2 font-mono text-[26px] font-semibold tracking-tight">{k.v}</div>
              <div className="mt-0.5 text-[12px] text-muted">{k.sub}</div>
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-3 gap-4">
          <Card className="col-span-2" padded={false} title="Active work" action={<Button size="sm" variant="ghost" onClick={() => s.setRoute('working')}>Open Working <ArrowRight className="size-3" /></Button>}>
            <div className="p-2">
              {running.length === 0 ? (
                <Empty
                  icon={<Bot />}
                  title="No tasks running"
                  body="Start a conversation in Agent mode or create a task in Working."
                  action={<Button size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => s.setRoute('working')}>Open Working</Button>}
                />
              ) : (
                running.map((t) => (
                  <button key={t.id} onClick={() => s.setRoute('working')} className="flex w-full items-center gap-4 rounded-lg px-2.5 py-2.5 text-left hover:bg-hover">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[13.5px] font-medium">{t.name}</span>
                        <span className="font-mono text-[11px] text-muted">{t.id}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[12px] text-muted">{t.project} · {t.agent} · {t.model} — {t.step}</div>
                    </div>
                    <div className="w-28">
                      <Progress value={t.progress} tone={t.status === 'waiting' ? 'accent' : 'action'} />
                      <div className="mt-1 flex justify-between font-mono text-[10.5px] text-muted"><span>{t.progress}%</span><span>{fmt(t.tokens)}</span></div>
                    </div>
                    <StatusBadge status={t.status} className="w-[88px]" />
                  </button>
                ))
              )}
            </div>
          </Card>

          <Card padded={false} title={<span className="flex items-center gap-2">Approvals {s.pending.length > 0 && <Badge tone="accent">{s.pending.length}</Badge>}</span>}>
            <div className="p-2">
              {s.pending.length === 0 ? (
                <Empty icon={<CheckCircle2 />} title="Nothing to approve" body="Sensitive actions from agents will wait here for you." />
              ) : (
                s.pending.map((a) => (
                  <div key={a.id} className="rounded-lg px-2.5 py-2.5 hover:bg-hover">
                    <div className="flex items-center gap-2">
                      <span className={cx('size-1.5 rounded-full', a.risk === 'critical' ? 'bg-danger' : 'bg-accent')} />
                      <span className="flex-1 text-[13px] font-medium">{a.action}</span>
                      <Badge tone={a.risk === 'critical' ? 'danger' : 'accent'}>{a.risk}</Badge>
                    </div>
                    <div className="mt-1 truncate pl-3.5 font-mono text-[11px] text-muted">{a.command}</div>
                    <div className="mt-2 flex gap-1.5 pl-3.5">
                      <Button size="sm" variant="secondary" onClick={() => s.setApproval(a)}>Review</Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <Card padded={false} title="Recent sessions" action={<Button size="sm" variant="ghost" onClick={() => s.setPaletteOpen(true)}>Search</Button>}>
            <div className="p-2">
              {s.sessionsForUi.length === 0 ? (
                <Empty icon={<Inbox />} title="No conversations yet" body="Your project-isolated sessions persist here." />
              ) : (
                s.sessionsForUi.slice(0, 4).map((x) => (
                  <button
                    key={x.id}
                    onClick={() => {
                      if (s.daemonConnected) void s.selectChat(x.id)
                      s.setRoute('chat')
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-hover"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px]">{x.title}</div>
                      <div className="text-[11.5px] text-muted">{x.project} · {x.model}</div>
                    </div>
                    <span className="text-[11px] text-muted">{x.when}</span>
                  </button>
                ))
              )}
            </div>
          </Card>

          <Card padded={false} title="Projects" action={<Button size="sm" variant="ghost" onClick={() => s.setRoute('projects')}>All</Button>}>
            <div className="p-2">
              {s.projects.length === 0 ? (
                <Empty
                  icon={<FolderPlus />}
                  title="No projects registered"
                  body="Each project gets its own memory, identity and tool scope."
                  action={<Button size="sm" variant="primary" onClick={() => s.setRoute('projects')}>Add project</Button>}
                />
              ) : (
                s.projects.map((p) => (
                  <button key={p.id} onClick={() => void s.setProjectId(p.id)} className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-hover">
                    <span className="flex size-7 items-center justify-center rounded-md text-[12px] font-bold text-[#111827]" style={{ background: p.color }}>{p.name[0]}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[13px]">{p.name} {p.id === s.project.id && <Badge tone="accent">active</Badge>}</div>
                      <div className="truncate font-mono text-[11px] text-muted">{p.branch}</div>
                    </div>
                    <span className={cx('size-1.5 rounded-full', p.health === 'healthy' ? 'bg-success' : 'bg-accent')} title={p.health} />
                  </button>
                ))
              )}
            </div>
          </Card>

          <div className="flex flex-col gap-4">
            <Card padded={false} title="Automations">
              <div className="p-2">
                {s.automations.length === 0 ? (
                  <Empty icon={<Calendar />} title="No automations" body="Create scheduled or event-driven workflows." />
                ) : (
                  s.automations.slice(0, 3).map((a) => (
                    <div key={a.name} className="flex items-center gap-3 rounded-lg px-2.5 py-1.5">
                      {a.status === 'active' ? <Zap className="size-3.5 text-accent-fg" /> : <Clock className="size-3.5 text-muted" />}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12.5px]">{a.name}</div>
                        <div className="text-[11px] text-muted">{a.trigger}</div>
                      </div>
                      <span className={cx('text-[11px]', a.status === 'paused' ? 'text-muted' : 'text-fg')}>{a.status === 'paused' ? 'Paused' : a.next}</span>
                    </div>
                  ))
                )}
              </div>
            </Card>
            <Card title="System health">
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[12px]">
                {[
                  { k: 'Daemon', v: s.daemonConnected ? 'online' : 'offline', ok: s.daemonConnected },
                  { k: 'Ready models', v: `${connectedModelsCount} / ${s.models.length}`, ok: connectedModelsCount > 0 },
                  ...s.liveMcpServers.slice(0, 4).map((m) => ({
                    k: m.name,
                    v: m.status === 'connected' ? `${m.latency}ms` : m.status,
                    ok: m.status === 'connected',
                  })),
                ].map((h) => (
                  <div key={h.k} className="flex items-center gap-2">
                    <span className={cx('size-1.5 rounded-full', h.ok ? 'bg-success' : 'bg-danger')} />
                    <span className="flex-1 truncate text-muted">{h.k}</span>
                    <span className={cx('font-mono text-[11px]', !h.ok && 'text-danger-fg')}>{h.v}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  )
}
