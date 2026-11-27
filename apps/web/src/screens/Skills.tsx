import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, ChevronDown, Download, FileCode2, FileText, Folder, Pencil, Search, Sparkles, Wrench } from 'lucide-react'
import { useStore } from '../store'
import { Badge, Button, Card, cx, SectionLabel, Switch, Tabs } from '../ui'
import { Markdown } from './chat/Markdown'

const CATS = ['Development', 'Database', 'DevOps', 'Testing', 'Code review', 'Documentation', 'Research', 'Productivity'] as const

type Skill = {
  id: string
  name: string
  cat: (typeof CATS)[number]
  desc: string
  version: string
  installed: boolean
  scope: 'global' | 'project'
  projects: string[]
  enabled: boolean
  tools: string[]
  runs: number
  author: string
}

const SKILLS: Skill[] = [
  { id: 's1', name: 'api-endpoint', cat: 'Development', desc: 'Scaffold a typed REST endpoint with handler, validation and tests.', version: '2.3.0', installed: true, scope: 'global', projects: ['All'], enabled: true, tools: ['filesystem.write_file', 'filesystem.read_file'], runs: 48, author: 'you' },
  { id: 's2', name: 'db-migration', cat: 'Database', desc: 'Plan and write reversible migrations with a rollback script.', version: '1.4.1', installed: true, scope: 'project', projects: ['PrideERP'], enabled: true, tools: ['postgres.query', 'filesystem.write_file'], runs: 17, author: 'you' },
  { id: 's3', name: 'code-review', cat: 'Code review', desc: 'Structured review of a diff against project rules and AGENTS.md.', version: '3.0.0', installed: true, scope: 'global', projects: ['All'], enabled: true, tools: ['github.get_pull_request'], runs: 132, author: 'forge' },
  { id: 's4', name: 'test-writer', cat: 'Testing', desc: 'Generate focused unit tests for the files touched in a diff.', version: '1.9.2', installed: true, scope: 'global', projects: ['All'], enabled: true, tools: ['filesystem.read_file', 'filesystem.write_file'], runs: 64, author: 'forge' },
  { id: 's5', name: 'release-notes', cat: 'Documentation', desc: 'Draft release notes from merged PRs since the last tag.', version: '1.1.0', installed: true, scope: 'project', projects: ['forge-harness'], enabled: false, tools: ['github.search_issues'], runs: 6, author: 'you' },
  { id: 's6', name: 'k8s-rollout', cat: 'DevOps', desc: 'Canary a deployment and watch error budgets before promoting.', version: '0.8.0', installed: false, scope: 'global', projects: [], enabled: false, tools: ['terminal.exec', 'browser.open'], runs: 0, author: 'community' },
  { id: 's7', name: 'paper-digest', cat: 'Research', desc: 'Summarize papers into claims, methods and open questions.', version: '1.2.0', installed: false, scope: 'global', projects: [], enabled: false, tools: ['browser.open'], runs: 0, author: 'community' },
  { id: 's8', name: 'standup-notes', cat: 'Productivity', desc: 'Turn yesterday’s sessions and commits into a standup update.', version: '1.0.3', installed: false, scope: 'global', projects: [], enabled: false, tools: ['github.search_issues'], runs: 0, author: 'forge' },
  { id: 's9', name: 'sql-explain', cat: 'Database', desc: 'Explain slow queries and propose indexes with trade-offs.', version: '0.5.1', installed: false, scope: 'global', projects: [], enabled: false, tools: ['postgres.query'], runs: 0, author: 'community' },
]

const AVAILABLE_TOOLS = ['filesystem.read_file', 'filesystem.write_file', 'github.search_issues', 'github.get_pull_request', 'postgres.query']

const DEFAULT_MD = `# db-migration

Plan and write **reversible** database migrations.

### When to use
- Schema changes to tables with production data
- Any change to primary or foreign keys

### Steps
1. Read \`db/schema.prisma\` and recent migrations
2. Write \`up\` and \`down\` scripts side by side
3. Run \`postgres.query\` with EXPLAIN on affected queries
4. Never run the migration — request approval instead

\`\`\`sql
-- template
BEGIN;
ALTER TABLE invoices ADD COLUMN uuid uuid DEFAULT gen_random_uuid();
COMMIT;
\`\`\``

function SkillEditor({ skill, onBack }: { skill: Skill; onBack: () => void }) {
  const s = useStore()
  const [md, setMd] = useState(DEFAULT_MD.replace(/db-migration/g, skill.name))
  const [file, setFile] = useState('SKILL.md')
  const [version, setVersion] = useState(skill.version)
  const tree = [
    { name: 'SKILL.md', icon: <FileText /> },
    { name: 'resources/', icon: <Folder /> },
    { name: '  checklist.md', icon: <FileText /> },
    { name: 'scripts/', icon: <Folder /> },
    { name: '  rollback.sh', icon: <FileCode2 /> },
  ]
  const missing = skill.tools.filter((t) => !AVAILABLE_TOOLS.includes(t))
  const checks = [
    { ok: /^# /.test(md), t: 'Has a title heading' },
    { ok: md.includes('### When to use'), t: 'Describes when to use' },
    { ok: missing.length === 0, t: missing.length ? `Missing tools: ${missing.join(', ')}` : 'All required tools available' },
    { ok: md.length < 8000, t: `Size ${(md.length / 1000).toFixed(1)}K chars (< 8K)` },
  ]

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-5">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onBack}>Skills</Button>
        <span className="h-4 w-px bg-line" />
        <Sparkles className="size-4 text-accent-fg" />
        <span className="font-mono text-[13px] font-medium">{skill.name}</span>
        <select value={version} onChange={(e) => setVersion(e.target.value)} aria-label="Version" className="h-7 rounded-md border border-line bg-surface px-2 font-mono text-[11.5px]">
          {[skill.version, '1.4.0', '1.3.2'].map((v) => <option key={v}>{v}</option>)}
        </select>
        <Badge tone="accent">unsaved changes</Badge>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" onClick={onBack}>Discard</Button>
        <Button size="sm" variant="primary" disabled={checks.some((c) => !c.ok)} onClick={() => (s.toast(`${skill.name} saved as ${bump(version)}`, 'success'), onBack())}>Save as {bump(version)}</Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[200px_1fr_1fr]">
        <div className="border-r border-line bg-sidebar p-2">
          <SectionLabel className="px-2 pt-1 pb-2">Files</SectionLabel>
          {tree.map((f) => (
            <button key={f.name} onClick={() => !f.name.endsWith('/') && setFile(f.name.trim())} className={cx('flex w-full items-center gap-2 rounded-md px-2 py-1 text-left font-mono text-[12px] whitespace-pre [&>svg]:size-3.5 [&>svg]:text-muted', file === f.name.trim() ? 'bg-surface-2' : 'hover:bg-hover')}>
              {f.icon}{f.name}
            </button>
          ))}
        </div>
        <div className="flex min-h-0 flex-col border-r border-line">
          <div className="flex h-9 items-center border-b border-line px-4 font-mono text-[11.5px] text-muted">{file}</div>
          <textarea value={md} onChange={(e) => setMd(e.target.value)} spellCheck={false} aria-label="Skill instructions" className="min-h-0 flex-1 resize-none bg-bg p-4 font-mono text-[12.5px] leading-[1.7] outline-none" />
        </div>
        <div className="min-h-0 overflow-y-auto">
          <div className="flex h-9 items-center border-b border-line px-4 text-[11.5px] text-muted">Preview</div>
          <div className="p-5"><Markdown text={md.replace(/^# .*\n/, '')} /></div>
          <div className="space-y-2 border-t border-line p-5 text-[12.5px]">
            <SectionLabel className="mb-2">Metadata</SectionLabel>
            <div className="flex justify-between"><span className="text-muted">Category</span><span>{skill.cat}</span></div>
            <div className="flex justify-between"><span className="text-muted">Scope</span><span>{skill.scope === 'global' ? 'Global' : skill.projects.join(', ')}</span></div>
            <div className="flex justify-between"><span className="text-muted">Author</span><span>{skill.author}</span></div>
          </div>
        </div>
      </div>
      <div className="grid shrink-0 grid-cols-2 gap-6 border-t border-line bg-sidebar px-5 py-3">
        <div>
          <SectionLabel className="mb-1.5">Required MCP tools</SectionLabel>
          <div className="flex flex-wrap gap-1.5">
            {skill.tools.map((t) => <Badge key={t} tone={AVAILABLE_TOOLS.includes(t) ? 'neutral' : 'danger'}><Wrench className="size-3" />{t}</Badge>)}
          </div>
        </div>
        <div>
          <SectionLabel className="mb-1.5">Validation</SectionLabel>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1">
            {checks.map((c) => (
              <div key={c.t} className={cx('flex items-center gap-1.5 text-[12px]', c.ok ? 'text-fg' : 'text-danger-fg')}>
                {c.ok ? <CheckCircle2 className="size-3.5 text-success-fg" /> : <AlertTriangle className="size-3.5" />}{c.t}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const bump = (v: string) => v.replace(/(\d+)$/, (n) => String(Number(n) + 1))

type Filter = 'installed' | 'available' | 'project' | 'global'

export function Skills() {
  const s = useStore()
  const [skills, setSkills] = useState(SKILLS)
  const [filter, setFilter] = useState<Filter>('installed')
  const [cat, setCat] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>('s2')
  const [editing, setEditing] = useState<string | null>(null)

  const list = useMemo(
    () =>
      skills.filter((k) => {
        if (filter === 'installed' && !k.installed) return false
        if (filter === 'available' && k.installed) return false
        if (filter === 'project' && !(k.installed && k.scope === 'project')) return false
        if (filter === 'global' && !(k.installed && k.scope === 'global' && k.enabled)) return false
        if (cat && k.cat !== cat) return false
        return (k.name + k.desc).toLowerCase().includes(q.toLowerCase())
      }),
    [skills, filter, cat, q],
  )
  const detail = skills.find((k) => k.id === sel)
  const edit = skills.find((k) => k.id === editing)
  if (edit) return <SkillEditor skill={edit} onBack={() => setEditing(null)} />

  const update = (id: string, p: Partial<Skill>) => setSkills((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)))

  return (
    <div className="flex h-full">
      <div className="w-[200px] shrink-0 overflow-y-auto border-r border-line p-3">
        <SectionLabel className="mb-1.5 px-2 pt-1">Categories</SectionLabel>
        {[null, ...CATS].map((c) => {
          const n = skills.filter((k) => !c || k.cat === c).length
          return (
            <button key={c ?? 'all'} onClick={() => setCat(c)} className={cx('flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px]', cat === c ? 'bg-surface-2 font-medium' : 'text-muted hover:bg-hover hover:text-fg')}>
              {c ?? 'All skills'}<span className="font-mono text-[11px] text-muted">{n}</span>
            </button>
          )
        })}
      </div>

      <div className="min-w-0 flex-1 overflow-y-auto px-7 py-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Skills</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">Reusable capabilities agents can invoke with <span className="font-mono">/name</span>.</p>
          </div>
          <label className="flex h-9 w-64 items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:border-action">
            <Search className="size-3.5 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search skills" className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted" aria-label="Search skills" />
          </label>
        </div>
        <div className="mt-4">
          <Tabs value={filter} onChange={setFilter} tabs={[{ id: 'installed', label: 'Installed' }, { id: 'available', label: 'Available' }, { id: 'project', label: 'Project-specific' }, { id: 'global', label: 'Globally enabled' }]} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 2xl:grid-cols-3">
          {list.map((k) => (
            <div key={k.id} onClick={() => setSel(k.id)} className={cx('cursor-pointer rounded-xl border bg-surface p-4 shadow-card transition-colors', sel === k.id ? 'border-accent/60' : 'border-line hover:border-muted/40', k.installed && !k.enabled && 'opacity-70')}>
              <div className="flex items-start gap-2.5">
                <span className={cx('flex size-8 items-center justify-center rounded-lg', k.installed ? 'bg-accent/12 text-accent-fg' : 'bg-surface-2 text-muted')}><Sparkles className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <button onClick={() => setSel(k.id)} aria-pressed={sel === k.id} className="font-mono text-[13px] font-medium hover:underline">/{k.name}</button>
                  <div className="text-[11px] text-muted">{k.cat} · v{k.version}</div>
                </div>
                {k.installed ? (
                  <span onClick={(e) => e.stopPropagation()}><Switch checked={k.enabled} onChange={(v) => update(k.id, { enabled: v })} label={`Enable ${k.name}`} /></span>
                ) : (
                  <Button size="sm" icon={<Download className="size-3.5" />} onClick={(e) => (e.stopPropagation(), update(k.id, { installed: true, enabled: true, projects: ['All'] }), s.toast(`Installed /${k.name}`, 'success'))}>Install</Button>
                )}
              </div>
              <p className="mt-2.5 line-clamp-2 text-[12.5px] text-muted">{k.desc}</p>
              <div className="mt-3 flex flex-wrap gap-1">
                {!k.installed ? <Badge>available</Badge> : !k.enabled ? <Badge>disabled</Badge> : <Badge tone="success">installed</Badge>}
                {k.installed && <Badge tone={k.scope === 'project' ? 'action' : 'neutral'}>{k.scope === 'project' ? k.projects.join(', ') : 'global'}</Badge>}
              </div>
            </div>
          ))}
          {list.length === 0 && <div className="col-span-full rounded-xl border border-dashed border-line py-12 text-center text-[13px] text-muted">No skills match these filters.</div>}
        </div>
      </div>

      {detail && (
        <aside className="w-[340px] shrink-0 overflow-y-auto border-l border-line bg-sidebar p-5" aria-label="Skill detail">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[15px] font-semibold">/{detail.name}</span>
            <button className="flex items-center gap-0.5 rounded-md border border-line px-1.5 py-0.5 font-mono text-[11px] text-muted">v{detail.version}<ChevronDown className="size-3" /></button>
          </div>
          <p className="mt-1.5 text-[13px] text-fg/85">{detail.desc}</p>
          <div className="mt-4 flex gap-2">
            {detail.installed ? (
              <>
                <Button size="sm" variant="primary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(detail.id)}>Edit</Button>
                <Button size="sm" onClick={() => (s.setRoute('chat'), s.toast(`/${detail.name} ready in composer`))}>Use in chat</Button>
              </>
            ) : (
              <Button size="sm" variant="primary" icon={<Download className="size-3.5" />} onClick={() => update(detail.id, { installed: true, enabled: true, projects: ['All'] })}>Install</Button>
            )}
          </div>
          <div className="mt-5 space-y-4 text-[12.5px]">
            <div>
              <SectionLabel className="mb-1.5">Required MCP tools</SectionLabel>
              {detail.tools.map((t) => (
                <div key={t} className="flex items-center gap-2 py-0.5 font-mono text-[12px]">
                  {AVAILABLE_TOOLS.includes(t) ? <Check className="size-3.5 text-success-fg" /> : <AlertTriangle className="size-3.5 text-danger-fg" />}{t}
                </div>
              ))}
            </div>
            <div>
              <SectionLabel className="mb-1.5">Allowed projects</SectionLabel>
              <div className="flex flex-wrap gap-1">{detail.projects.length ? detail.projects.map((p) => <Badge key={p}>{p}</Badge>) : <span className="text-muted">Not installed</span>}</div>
            </div>
            <div>
              <SectionLabel className="mb-1.5">Supporting files</SectionLabel>
              {['SKILL.md', 'resources/checklist.md', 'scripts/rollback.sh'].map((f) => <div key={f} className="py-0.5 font-mono text-[12px] text-muted">{f}</div>)}
            </div>
            <Card title="Execution history" padded={false}>
              {detail.runs ? (
                [['TSK-217', 'ok', '2 h ago'], ['TSK-209', 'ok', 'Mon'], ['SES-000115', 'failed', 'Mon']].map(([w, st, t]) => (
                  <div key={w} className="flex items-center gap-2 border-b border-line px-3 py-2 last:border-0">
                    <span className={cx('size-1.5 rounded-full', st === 'ok' ? 'bg-success' : 'bg-danger')} /><span className="flex-1 font-mono text-[11.5px]">{w}</span><span className="text-[11px] text-muted">{t}</span>
                  </div>
                ))
              ) : (
                <div className="px-3 py-4 text-center text-[12px] text-muted">Never run</div>
              )}
            </Card>
            <div className="text-[11.5px] text-muted">{detail.runs} runs · by {detail.author}</div>
          </div>
        </aside>
      )}
    </div>
  )
}
