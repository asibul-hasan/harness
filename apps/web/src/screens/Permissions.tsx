import { useEffect, useMemo, useState } from 'react'
import { Download, Eye, FileEdit, Globe, HardDrive, Lock, MonitorSmartphone, Plug, Rocket, Shield, ShieldAlert, ShieldCheck, SquareTerminal, Trash2, Database, GitBranch, Sliders } from 'lucide-react'
import type { Risk } from '../data'
import type { LiveApproval, PermLevel, ResourceCategory } from '../lib/api'
import { useStore, type PermMode } from '../store'
import { Badge, Button, Card, cx, Tabs } from '../ui'

type Klass = 'read' | 'write' | 'execute' | 'destructive'

const CATEGORIES: { id: ResourceCategory; label: string; klass: Klass; icon: React.ReactNode; desc: string }[] = [
  { id: 'file_read', label: 'File read', klass: 'read', icon: <Eye />, desc: 'Read files inside the project root' },
  { id: 'file_write', label: 'File write', klass: 'write', icon: <FileEdit />, desc: 'Create or modify files in the project root' },
  { id: 'terminal', label: 'Terminal', klass: 'execute', icon: <SquareTerminal />, desc: 'Run shell commands' },
  { id: 'git', label: 'Git', klass: 'write', icon: <GitBranch />, desc: 'Commit, branch, push to remotes' },
  { id: 'database', label: 'Database', klass: 'write', icon: <Database />, desc: 'Queries and schema changes' },
  { id: 'network', label: 'Network', klass: 'execute', icon: <Globe />, desc: 'Outbound HTTP requests' },
  { id: 'browser', label: 'Browser', klass: 'execute', icon: <MonitorSmartphone />, desc: 'Drive a headless browser' },
  { id: 'mcp', label: 'MCP', klass: 'execute', icon: <Plug />, desc: 'Call tools on connected MCP servers' },
  { id: 'deployment', label: 'Deployment', klass: 'destructive', icon: <Rocket />, desc: 'Deploy or roll back environments' },
  { id: 'destructive', label: 'Destructive actions', klass: 'destructive', icon: <Trash2 />, desc: 'rm -rf, force-push, DROP, data deletion' },
]

const KLASS_STYLE: Record<Klass, string> = {
  read: 'bg-action/10 text-action-fg',
  write: 'bg-accent/12 text-accent-fg',
  execute: 'bg-violet-500/12 text-violet-700 dark:text-violet-300',
  destructive: 'bg-danger/10 text-danger-fg',
}

type Matrix = Record<ResourceCategory, PermLevel>

const PRESETS: Record<Exclude<PermMode, 'Custom'>, Matrix> = {
  'Ask every time': { file_read: 'allow', file_write: 'ask', terminal: 'ask', git: 'ask', database: 'ask', network: 'ask', browser: 'ask', mcp: 'ask', deployment: 'ask', destructive: 'ask' },
  'Allow approved': { file_read: 'allow', file_write: 'allow', terminal: 'ask', git: 'ask', database: 'ask', network: 'allow', browser: 'ask', mcp: 'allow', deployment: 'ask', destructive: 'ask' },
  Restricted: { file_read: 'allow', file_write: 'deny', terminal: 'deny', git: 'deny', database: 'deny', network: 'deny', browser: 'deny', mcp: 'deny', deployment: 'deny', destructive: 'deny' },
}

const MODES: { id: PermMode; icon: React.ReactNode; desc: string }[] = [
  { id: 'Ask every time', icon: <Shield />, desc: 'Reads are allowed in scope; every write and command asks first.' },
  { id: 'Allow approved', icon: <ShieldCheck />, desc: 'Routine writes run; commands, Git and deploys still ask.' },
  { id: 'Restricted', icon: <Lock />, desc: 'Read-only. Agents can plan and explain but not change anything.' },
  { id: 'Custom', icon: <Sliders />, desc: 'Your own per-resource rules.' },
]

const riskToKlass = (r: Risk): Klass => (r === 'critical' ? 'destructive' : r === 'warning' ? 'write' : 'read')
const DECISION: Record<string, { label: string; tone: 'success' | 'danger' | 'neutral' | 'action' }> = {
  once: { label: 'Allowed once', tone: 'success' },
  session: { label: 'Allowed · session', tone: 'action' },
  deny: { label: 'Denied', tone: 'danger' },
  auto: { label: 'Auto (policy)', tone: 'neutral' },
}

export function Permissions() {
  const s = useStore()
  const [scope, setScope] = useState(s.project.id || 'default')
  const [klassFilter, setKlassFilter] = useState<'all' | Klass>('all')

  useEffect(() => {
    if (s.project.id && scope === 'default') setScope(s.project.id)
  }, [s.project.id, scope])

  const matrix: Matrix =
    s.permMode === 'Custom'
      ? (s.livePermissions.matrices[scope] ?? PRESETS['Ask every time'])
      : PRESETS[s.permMode]

  const setLevel = (id: ResourceCategory, lv: PermLevel) => {
    const nextMatrix: Matrix = { ...matrix, [id]: lv }
    void s.updatePermissionsPolicy('Custom', scope, nextMatrix)
  }

  const audit = useMemo(() => s.audit.filter((a) => klassFilter === 'all' || riskToKlass(a.risk) === klassFilter), [s.audit, klassFilter])

  const previewSamples: LiveApproval[] = [
    { id: 'DEMO-N', action: 'Read project file preview', target: 'AGENTS.md', tool: 'workspace.read_file', project: s.project.name, risk: 'normal', command: 'read_file { "path": "AGENTS.md" }', agent: 'Preview' },
    { id: 'DEMO-W', action: 'Write or git push preview', target: `origin/${s.project.branch}`, tool: 'git.push', project: s.project.name, risk: 'warning', command: `git push origin ${s.project.branch}`, agent: 'Preview' },
    { id: 'DEMO-C', action: 'Destructive command preview', target: `${s.project.root}/dist`, tool: 'terminal.exec', project: s.project.name, risk: 'critical', command: 'rm -rf ./dist', agent: 'Preview' },
  ]

  const exportCsv = () => {
    const rows = [['id', 'when', 'actor', 'action', 'target', 'tool', 'risk', 'decision'], ...s.audit.map((a) => [a.id, a.at, a.actor, a.action, a.target, a.tool, a.risk, a.decision])]
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: 'aidly-audit-log.csv' })
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] space-y-5 px-8 py-7">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Security &amp; Permissions</h1>
          <p className="mt-0.5 text-[13.5px] text-muted">What agents may do, what needs your approval, and a complete record of every decision.</p>
        </div>

        <div role="radiogroup" aria-label="Permission mode" className="grid grid-cols-4 gap-3">
          {MODES.map((m) => {
            const on = s.permMode === m.id
            return (
              <button
                key={m.id}
                role="radio"
                aria-checked={on}
                onClick={() => void s.updatePermissionsPolicy(m.id, scope, m.id === 'Custom' ? matrix : undefined)}
                className={cx('rounded-xl border bg-surface p-4 text-left shadow-card transition-colors', on ? 'border-accent ring-1 ring-accent/40' : 'border-line hover:border-muted/40')}
              >
                <div className="flex items-center gap-2"><span className={cx('[&>svg]:size-4', on ? 'text-accent-fg' : 'text-muted')}>{m.icon}</span><span className="text-[13.5px] font-semibold">{m.id}</span></div>
                <p className="mt-1.5 text-[12px] leading-relaxed text-muted">{m.desc}</p>
              </button>
            )
          })}
        </div>

        <div className="grid grid-cols-[1fr_360px] gap-4">
          <Card
            padded={false}
            title="Resource access"
            action={
              <label className="flex items-center gap-2 text-[12px] text-muted">
                Scope
                <select value={scope} onChange={(e) => setScope(e.target.value)} aria-label="Permission scope" className="h-7 rounded-md border border-line bg-bg px-2 text-[12px] text-fg">
                  {(s.projects.length > 0 ? s.projects : [s.project]).map((p) => <option key={p.id || 'default'} value={p.id || 'default'}>{p.name}</option>)}
                </select>
              </label>
            }
          >
            <div className="divide-y divide-line">
              {CATEGORIES.map((c) => (
                <div key={c.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span className="text-muted [&>svg]:size-4">{c.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-[13px] font-medium">{c.label}<span className={cx('rounded px-1.5 py-px text-[10.5px] font-semibold uppercase tracking-wide', KLASS_STYLE[c.klass])}>{c.klass}</span></div>
                    <div className="text-[11.5px] text-muted">{c.desc}</div>
                  </div>
                  <div role="radiogroup" aria-label={`${c.label} access`} className="flex rounded-lg bg-surface-2 p-0.5">
                    {(['allow', 'ask', 'deny'] as PermLevel[]).map((lv) => {
                      const blocked = lv === 'allow' && c.klass === 'destructive'
                      const on = matrix[c.id] === lv
                      return (
                        <button
                          key={lv}
                          role="radio"
                          aria-checked={on}
                          aria-label={`${c.label}: ${lv}`}
                          disabled={blocked}
                          title={blocked ? 'Destructive actions always require approval' : undefined}
                          onClick={() => setLevel(c.id, lv)}
                          className={cx('h-6 w-14 rounded-md text-[11.5px] font-medium capitalize disabled:cursor-not-allowed disabled:opacity-35', on ? (lv === 'allow' ? 'bg-success/15 text-success-fg' : lv === 'deny' ? 'bg-danger/15 text-danger-fg dark:text-red-300' : 'bg-surface text-fg shadow-sm') : 'text-muted hover:text-fg')}
                        >
                          {lv}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div className="border-t border-line px-4 py-2 text-[11.5px] text-muted">Editing any rule switches to Custom mode and persists on the daemon. Destructive categories can never be set to Allow.</div>
          </Card>

          <div className="space-y-4">
            <Card padded={false} title={<span className="flex items-center gap-2">Approval queue {s.pending.length > 0 && <Badge tone="accent">{s.pending.length}</Badge>}</span>}>
              {s.pending.length === 0 ? (
                <div className="flex flex-col items-center py-8 text-center"><ShieldCheck className="size-5 text-success-fg" /><div className="mt-2 text-[13px] font-medium">Queue is clear</div><div className="text-[12px] text-muted">New requests from agents appear here.</div></div>
              ) : (
                s.pending.map((a) => (
                  <div key={a.id} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-0">
                    <span className={cx('rounded px-1.5 py-px text-[10.5px] font-semibold uppercase', KLASS_STYLE[riskToKlass(a.risk)])}>{riskToKlass(a.risk)}</span>
                    <div className="min-w-0 flex-1"><div className="truncate text-[13px] font-medium">{a.action}</div><div className="truncate text-[11.5px] text-muted">{a.agent}</div></div>
                    <Button size="sm" variant="secondary" onClick={() => s.setApproval(a)}>Review</Button>
                  </div>
                ))
              )}
            </Card>
            <Card title="Approval dialog variants">
              <p className="mb-3 text-[12px] text-muted">Preview how each risk level is presented. Previews don’t change any real state.</p>
              <div className="grid grid-cols-3 gap-2">
                {previewSamples.map((a) => (
                  <Button key={a.id} size="sm" variant={a.risk === 'critical' ? 'danger' : 'secondary'} icon={a.risk === 'critical' ? <ShieldAlert className="size-3.5" /> : undefined} onClick={() => s.setApproval(a)}>
                    {a.risk === 'normal' ? 'Normal' : a.risk === 'warning' ? 'Warning' : 'Critical'}
                  </Button>
                ))}
              </div>
            </Card>
          </div>
        </div>

        <Card
          padded={false}
          title={<span className="flex items-center gap-2"><HardDrive className="size-4 text-muted" />Audit log</span>}
          action={
            <div className="flex items-center gap-2">
              <Tabs size="sm" value={klassFilter} onChange={setKlassFilter} tabs={[{ id: 'all', label: 'All' }, { id: 'read', label: 'Read' }, { id: 'write', label: 'Write' }, { id: 'destructive', label: 'Destructive' }]} />
              <Button size="sm" icon={<Download className="size-3.5" />} onClick={exportCsv}>Export CSV</Button>
            </div>
          }
        >
          {audit.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-muted">No approval or execution audit events recorded yet.</div>
          ) : (
            <table className="w-full text-[12.5px]">
              <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr>{['When', 'Actor', 'Action', 'Target', 'Tool', 'Class', 'Decision'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {audit.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2.5 whitespace-nowrap text-muted">{a.at}</td>
                    <td className="px-3">{a.actor}</td>
                    <td className="px-3 font-medium">{a.action}</td>
                    <td className="max-w-56 truncate px-3 font-mono text-[11.5px] text-muted">{a.target}</td>
                    <td className="px-3 font-mono text-[11.5px]">{a.tool}</td>
                    <td className="px-3"><span className={cx('rounded px-1.5 py-px text-[10.5px] font-semibold uppercase', KLASS_STYLE[riskToKlass(a.risk)])}>{riskToKlass(a.risk)}</span></td>
                    <td className="px-3"><Badge tone={DECISION[a.decision].tone}>{DECISION[a.decision].label}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>
    </div>
  )
}
