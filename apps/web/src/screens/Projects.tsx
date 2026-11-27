import { useState } from 'react'
import {
  AlertTriangle, ArrowLeft, Brain, Check, Cpu, FileCode2, Folder, FolderGit2, GitBranch, Lock, MessageSquare, Plug, Plus, ShieldCheck, User,
} from 'lucide-react'
import { MCP_SERVERS, MODELS, PROJECTS, SESSIONS, TASKS, fmt } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Modal, SectionLabel, StatusBadge, Tabs } from '../ui'

type Project = (typeof PROJECTS)[number]

// What the harness observes on disk right now, vs. what the project is configured for.
const OBSERVED: Record<string, { identity: string; remote: string }> = {
  'prj-pride': { identity: 'dev@pride.io', remote: 'git@github.com:pride/erp.git' },
  'prj-harness': { identity: 'me@personal.dev', remote: 'git@github.com:me/forge-harness.git' },
  'prj-site': { identity: 'me@personal.dev', remote: 'git@github.com:atlas/site.git' },
}

const EXTRA: Record<string, { model: string; memory: string; memEntries: number; scope: string[]; profile: string }> = {
  'prj-pride': { model: 'Claude Sonnet 4.5', memory: 'mem://prj-pride', memEntries: 148, scope: ['github', 'fs', 'postgres'], profile: 'work-pride' },
  'prj-harness': { model: 'GPT-5', memory: 'mem://prj-harness', memEntries: 62, scope: ['github', 'fs'], profile: 'personal' },
  'prj-site': { model: 'Gemini 2.5 Pro', memory: 'mem://prj-site', memEntries: 19, scope: ['github', 'fs', 'browser'], profile: 'work-atlas' },
}

export const REPOS = [
  { project: 'prj-pride', name: 'pride/erp', path: '~/work/pride-erp', branch: 'feat/invoice-ledger', ahead: 3, behind: 0, dirty: 4, lang: 'TypeScript', last: '4 min ago' },
  { project: 'prj-pride', name: 'pride/erp-mobile', path: '~/work/pride-erp-mobile', branch: 'main', ahead: 0, behind: 2, dirty: 0, lang: 'Kotlin', last: '3 d ago' },
  { project: 'prj-harness', name: 'me/forge-harness', path: '~/oss/forge-harness', branch: 'main', ahead: 1, behind: 0, dirty: 0, lang: 'Rust', last: '2 h ago' },
  { project: 'prj-site', name: 'atlas/site', path: '~/work/atlas-site', branch: 'main', ahead: 0, behind: 0, dirty: 1, lang: 'Astro', last: 'Yesterday' },
]

const mismatch = (p: Project) => OBSERVED[p.id].identity !== p.identity || OBSERVED[p.id].remote !== p.remote

function IsolationWarning({ p }: { p: Project }) {
  const o = OBSERVED[p.id]
  if (!mismatch(p)) return null
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-accent/40 bg-accent/[0.06] px-3.5 py-3 text-[12.5px]">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-accent-fg" />
      <div className="flex-1">
        <div className="font-medium">Git identity differs from project configuration</div>
        <div className="mt-0.5 text-muted">
          Configured <span className="font-mono text-fg">{p.identity}</span>, but the working copy commits as <span className="font-mono text-fg">{o.identity}</span>. Agents will not write until this is resolved.
        </div>
      </div>
      <Button size="sm" variant="secondary">Fix identity</Button>
    </div>
  )
}

function RepoTable({ repos }: { repos: typeof REPOS }) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <table className="w-full text-[12.5px]">
        <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted">
          <tr>{['Repository', 'Project', 'Path', 'Branch', 'Sync', 'Working tree', 'Last activity'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {repos.map((r) => {
            const p = PROJECTS.find((x) => x.id === r.project)!
            return (
              <tr key={r.name} className="hover:bg-hover">
                <td className="px-3 py-2.5"><div className="flex items-center gap-2 font-medium"><FolderGit2 className="size-3.5 text-muted" />{r.name}</div><div className="pl-5.5 text-[11px] text-muted">{r.lang}</div></td>
                <td className="px-3"><span className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: p.color }} />{p.name}</span></td>
                <td className="px-3 font-mono text-[11.5px] text-muted">{r.path}</td>
                <td className="px-3 font-mono text-[11.5px]"><span className="flex items-center gap-1"><GitBranch className="size-3 text-muted" />{r.branch}</span></td>
                <td className="px-3 font-mono text-[11.5px]"><span className={r.ahead ? 'text-success-fg' : 'text-muted'}>↑{r.ahead}</span> <span className={r.behind ? 'text-accent-fg' : 'text-muted'}>↓{r.behind}</span></td>
                <td className="px-3">{r.dirty ? <Badge tone="accent">{r.dirty} changed</Badge> : <Badge tone="success">clean</Badge>}</td>
                <td className="px-3 text-muted">{r.last}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function Repositories() {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-7">
        <h1 className="text-[24px] font-semibold tracking-tight">Repositories</h1>
        <p className="mt-0.5 text-[13.5px] text-muted">Every working copy Aidly AI can touch, grouped by the project that owns it.</p>
        <div className="mt-5"><RepoTable repos={REPOS} /></div>
      </div>
    </div>
  )
}

function NewProjectWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore()
  const [step, setStep] = useState(0)
  const [name, setName] = useState('billing-service')
  const [root, setRoot] = useState('~/work/billing-service')
  const [identity, setIdentity] = useState('dev@pride.io')
  const [scope, setScope] = useState<string[]>(['github', 'fs'])
  const steps = ['Location', 'Identity', 'Scope', 'Review']
  const close = () => (setStep(0), onClose())
  const id = 'prj-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-')

  return (
    <Modal open={open} onClose={close} width={560} label="New project">
      <div className="border-b border-line px-5 pt-4 pb-3">
        <h2 className="text-[15px] font-semibold">New project</h2>
        <ol className="mt-3 flex items-center gap-2">
          {steps.map((t, i) => (
            <li key={t} className="flex flex-1 items-center gap-2">
              <span className={cx('flex size-5 items-center justify-center rounded-full text-[10.5px] font-semibold', i < step ? 'bg-success text-white' : i === step ? 'bg-accent text-[#111827]' : 'bg-surface-2 text-muted')}>{i < step ? <Check className="size-3" /> : i + 1}</span>
              <span className={cx('text-[12px]', i === step ? 'font-medium' : 'text-muted')}>{t}</span>
              {i < steps.length - 1 && <span className="h-px flex-1 bg-line" />}
            </li>
          ))}
        </ol>
      </div>
      <div className="min-h-[220px] space-y-3.5 px-5 py-4">
        {step === 0 && (
          <>
            <Field label="Project name"><input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></Field>
            <Field label="Local root path"><input value={root} onChange={(e) => setRoot(e.target.value)} className={cx(inputCls, 'font-mono')} /></Field>
            <div className="rounded-lg bg-surface-2 px-3 py-2 text-[12px] text-muted">Detected Git remote <span className="font-mono text-fg">git@github.com:pride/billing.git</span> on <span className="font-mono text-fg">main</span></div>
          </>
        )}
        {step === 1 && (
          <>
            <Field label="Git identity (user.email)"><input value={identity} onChange={(e) => setIdentity(e.target.value)} className={cx(inputCls, 'font-mono')} /></Field>
            <Field label="Workspace profile">
              <select className={inputCls} defaultValue="work-pride"><option>work-pride</option><option>personal</option><option>work-atlas</option></select>
            </Field>
            <Field label="Default model">
              <select className={inputCls}>{MODELS.map((m) => <option key={m.id}>{m.label}</option>)}</select>
            </Field>
          </>
        )}
        {step === 2 && (
          <>
            <SectionLabel>MCP access scope</SectionLabel>
            <div className="grid grid-cols-2 gap-2">
              {MCP_SERVERS.map((m) => {
                const on = scope.includes(m.id)
                return (
                  <button key={m.id} onClick={() => setScope(on ? scope.filter((x) => x !== m.id) : [...scope, m.id])} className={cx('flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-[13px]', on ? 'border-action bg-action/[0.06]' : 'border-line hover:bg-hover')}>
                    <span className={cx('flex size-4 items-center justify-center rounded border', on ? 'border-action bg-action text-white' : 'border-line')}>{on && <Check className="size-3" />}</span>
                    {m.name}
                  </button>
                )
              })}
            </div>
            <div className="text-[12px] text-muted">Memory namespace <span className="font-mono text-fg">mem://{id}</span> will be created empty and isolated.</div>
          </>
        )}
        {step === 3 && (
          <dl className="grid grid-cols-[140px_1fr] gap-y-2 text-[12.5px]">
            {[['Project ID', id], ['Root', root], ['Git remote', 'git@github.com:pride/billing.git'], ['Git identity', identity], ['Memory namespace', 'mem://' + id], ['MCP scope', scope.join(', ') || 'none']].map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd className="font-mono">{v}</dd></div>
            ))}
          </dl>
        )}
      </div>
      <div className="flex justify-between border-t border-line px-5 py-3.5">
        <Button variant="ghost" onClick={() => (step ? setStep(step - 1) : close())}>{step ? 'Back' : 'Cancel'}</Button>
        {step < 3 ? <Button variant="primary" onClick={() => setStep(step + 1)}>Continue</Button> : <Button variant="accent" onClick={() => (s.toast(`Project ${name} created`, 'success'), close())}>Create project</Button>}
      </div>
    </Modal>
  )
}

const inputCls = 'h-9 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-none focus:border-action'
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="block"><span className="mb-1 block text-[12px] font-medium text-muted">{label}</span>{children}</label>
)

type DTab = 'overview' | 'repos' | 'instructions' | 'memory' | 'sessions' | 'files' | 'agents' | 'activity'

function ProjectDetail({ p, onBack }: { p: Project; onBack: () => void }) {
  const s = useStore()
  const [tab, setTab] = useState<DTab>('overview')
  const x = EXTRA[p.id]
  const isActive = s.project.id === p.id

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-6">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onBack}>Projects</Button>
        <div className="mt-3 flex items-start gap-4">
          <span className="flex size-12 items-center justify-center rounded-xl text-[20px] font-bold text-[#111827]" style={{ background: p.color }}>{p.name[0]}</span>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h1 className="text-[22px] font-semibold tracking-tight">{p.name}</h1>
              {isActive && <Badge tone="accent">active scope</Badge>}
            </div>
            <p className="text-[13.5px] text-muted">{p.desc}</p>
          </div>
          {!isActive && <Button variant="accent" onClick={() => (s.setProjectId(p.id), s.toast(`Switched scope to ${p.name}`))}>Make active</Button>}
          <Button icon={<MessageSquare className="size-4" />} onClick={() => (s.setProjectId(p.id), s.setRoute('chat'))}>New chat here</Button>
        </div>

        <div className="mt-5 border-b border-line">
          <div role="tablist" className="flex gap-1">
            {(['overview', 'repos', 'instructions', 'memory', 'sessions', 'files', 'agents', 'activity'] as DTab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('relative h-10 px-3 text-[13px] font-medium capitalize', tab === t ? 'text-fg' : 'text-muted hover:text-fg')}>
                {t === 'repos' ? 'Repositories' : t}
                {tab === t && <span className="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-accent" />}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {tab === 'overview' && (
            <>
              <IsolationWarning p={p} />
              <div className="grid grid-cols-3 gap-4">
                <Card className="col-span-2" title={<span className="flex items-center gap-2"><ShieldCheck className="size-4 text-success-fg" />Isolation identity</span>} action={<span className="text-[11.5px] text-muted">Shown to agents before every write</span>}>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-[12.5px]">
                    {[
                      ['Project ID', p.id, <Lock key="i" />],
                      ['Project root', p.root, <Folder key="r" />],
                      ['Git remote', p.remote, <FolderGit2 key="g" />],
                      ['Branch', p.branch, <GitBranch key="b" />],
                      ['Git identity', p.identity, <User key="u" />],
                      ['Workspace profile', x.profile, <Cpu key="w" />],
                      ['Memory namespace', x.memory, <Brain key="m" />],
                      ['MCP access scope', x.scope.join(' · '), <Plug key="p" />],
                    ].map(([k, v, icon]) => (
                      <div key={k as string} className="flex gap-2.5">
                        <span className="mt-0.5 text-muted [&>svg]:size-3.5">{icon}</span>
                        <div className="min-w-0">
                          <dt className="text-[11px] text-muted">{k}</dt>
                          <dd className={cx('truncate font-mono text-[12px]', k === 'Git identity' && mismatch(p) && 'text-accent-fg')}>{v}</dd>
                        </div>
                      </div>
                    ))}
                  </dl>
                </Card>
                <Card title="Defaults">
                  <div className="space-y-2.5 text-[12.5px]">
                    <Row k="Default model" v={x.model} />
                    <Row k="Agent mode" v="Agent" />
                    <Row k="Permission mode" v="Ask every time" />
                    <Row k="Token budget / task" v="400K" />
                    <Row k="Memory entries" v={String(x.memEntries)} />
                    <Row k="Health" v={<span className={p.health === 'healthy' ? 'text-success-fg' : 'text-accent-fg'}>{p.health}</span>} />
                  </div>
                </Card>
              </div>
            </>
          )}
          {tab === 'repos' && <RepoTable repos={REPOS.filter((r) => r.project === p.id)} />}
          {tab === 'instructions' && (
            <Card title={<span className="font-mono text-[12.5px]">AGENTS.md</span>} action={<Badge>project · overrides global</Badge>}>
              <pre className="font-mono text-[12px] leading-relaxed whitespace-pre-wrap text-fg/85">{`# ${p.name}\n\n- Use pnpm, never npm.\n- All money values are integer cents.\n- Migrations must be reversible; run them only with approval.\n- Tests live next to sources as *.test.ts.`}</pre>
            </Card>
          )}
          {tab === 'memory' && (
            <Card padded={false} title={<span className="flex items-center gap-2">Project memory <span className="font-mono text-[11px] font-normal text-muted">{x.memory}</span></span>}>
              <div className="divide-y divide-line">
                {['Money values are stored as integer cents', 'Bank lines post 1–3 days late; never match by date window', 'FX tolerance defaults to 0.01, configurable per company', 'Payroll module owned by @maria — ask before refactoring'].map((m, i) => (
                  <div key={m} className="flex items-center gap-3 px-4 py-2.5 text-[13px]"><Brain className="size-3.5 text-success-fg" /><span className="flex-1">{m}</span><span className="font-mono text-[11px] text-muted">from SES-0001{18 + i}</span></div>
                ))}
              </div>
            </Card>
          )}
          {tab === 'sessions' && (
            <Card padded={false}>
              {SESSIONS.filter((x) => x.project === p.name).map((x) => (
                <button key={x.id} onClick={() => s.setRoute('chat')} className="flex w-full items-center gap-3 border-b border-line px-4 py-2.5 text-left last:border-0 hover:bg-hover">
                  <MessageSquare className="size-3.5 text-muted" /><span className="flex-1 text-[13px]">{x.title}</span><span className="text-[11.5px] text-muted">{x.model} · {x.when}</span><span className="w-14 text-right font-mono text-[11px] text-muted">{fmt(x.tokens)}</span>
                </button>
              ))}
              {SESSIONS.filter((x) => x.project === p.name).length === 0 && <div className="py-8 text-center text-[13px] text-muted">No sessions in this project yet.</div>}
            </Card>
          )}
          {tab === 'files' && (
            <Card padded={false}>
              {['src/ledger/reconcile.ts', 'src/ledger/post.ts', 'db/schema.prisma', 'AGENTS.md'].map((f) => (
                <div key={f} className="flex items-center gap-2.5 border-b border-line px-4 py-2 font-mono text-[12px] last:border-0"><FileCode2 className="size-3.5 text-muted" />{f}</div>
              ))}
            </Card>
          )}
          {tab === 'agents' && (
            <Card padded={false}>
              {TASKS.filter((t) => t.project === p.name).map((t) => (
                <div key={t.id} className="flex items-center gap-3 border-b border-line px-4 py-2.5 last:border-0"><span className="flex-1 text-[13px]">{t.name}</span><span className="text-[11.5px] text-muted">{t.agent} · {t.model}</span><StatusBadge status={t.status} /></div>
              ))}
            </Card>
          )}
          {tab === 'activity' && (
            <Card>
              <ol className="relative border-l border-line pl-4 text-[12.5px]">
                {['Build agent wrote src/ledger/reconcile.ts', 'You approved git push to origin', 'Compaction · 38 messages summarized', 'Memory entry added: FX tolerance'].map((a, i) => (
                  <li key={a} className="relative pb-3 last:pb-0"><span className="absolute top-1.5 -left-[20.5px] size-2 rounded-full bg-accent" />{a}<div className="text-[11px] text-muted">{[4, 12, 42, 60][i]} min ago</div></li>
                ))}
              </ol>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}

const Row = ({ k, v }: { k: string; v: React.ReactNode }) => (
  <div className="flex justify-between"><span className="text-muted">{k}</span><span className="font-medium">{v}</span></div>
)

export function Projects() {
  const s = useStore()
  const [open, setOpen] = useState<string | null>(null)
  const [wizard, setWizard] = useState(false)
  const [filter, setFilter] = useState<'all' | 'attention'>('all')
  const current = PROJECTS.find((p) => p.id === open)
  if (current) return <ProjectDetail p={current} onBack={() => setOpen(null)} />
  const list = filter === 'all' ? PROJECTS : PROJECTS.filter((p) => mismatch(p) || p.health !== 'healthy')

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-7">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Projects</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">Each project has its own root, Git identity, memory and tool scope.</p>
          </div>
          <div className="flex items-center gap-2">
            <Tabs size="sm" value={filter} onChange={setFilter} tabs={[{ id: 'all', label: 'All' }, { id: 'attention', label: 'Needs attention' }]} />
            <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setWizard(true)}>New project</Button>
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-4">
          {list.map((p) => {
            const x = EXTRA[p.id]
            const warn = mismatch(p)
            return (
              <button key={p.id} onClick={() => setOpen(p.id)} className={cx('rounded-xl border bg-surface p-4 text-left shadow-card transition-colors hover:border-muted/40', s.project.id === p.id ? 'border-accent/60' : warn ? 'border-accent/30' : 'border-line')}>
                <div className="flex items-start gap-3">
                  <span className="flex size-9 items-center justify-center rounded-lg text-[15px] font-bold text-[#111827]" style={{ background: p.color }}>{p.name[0]}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[14px] font-semibold">{p.name}{s.project.id === p.id && <Badge tone="accent">active</Badge>}</div>
                    <div className="truncate text-[12px] text-muted">{p.desc}</div>
                  </div>
                  <span className={cx('mt-1 size-2 rounded-full', p.health === 'healthy' ? 'bg-success' : 'bg-accent')} title={p.health} />
                </div>
                <dl className="mt-3.5 space-y-1.5 font-mono text-[11.5px]">
                  <div className="flex items-center gap-2 text-muted"><Folder className="size-3.5" /><span className="truncate">{p.root}</span></div>
                  <div className="flex items-center gap-2 text-muted"><FolderGit2 className="size-3.5" /><span className="truncate">{p.remote}</span></div>
                  <div className="flex items-center gap-2"><GitBranch className="size-3.5 text-muted" /><span className="truncate">{p.branch}</span></div>
                </dl>
                {warn && <div className="mt-3 flex items-center gap-1.5 rounded-md bg-accent/10 px-2 py-1 text-[11.5px] text-accent-fg"><AlertTriangle className="size-3.5" />Git identity mismatch</div>}
                <div className="mt-3.5 flex items-center gap-2 border-t border-line pt-3 text-[11.5px] text-muted">
                  <Cpu className="size-3.5" />{x.model}
                  <span className="flex-1" />
                  <Brain className="size-3.5" />{x.memEntries}
                  <span className="ml-2">{p.last}</span>
                </div>
              </button>
            )
          })}
          <button onClick={() => setWizard(true)} className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-line text-muted transition-colors hover:border-muted/50 hover:text-fg">
            <Plus className="size-5" />
            <span className="mt-1.5 text-[13px] font-medium">New project</span>
            <span className="text-[11.5px]">Isolated root, identity and memory</span>
          </button>
        </div>
      </div>
      <NewProjectWizard open={wizard} onClose={() => setWizard(false)} />
    </div>
  )
}
