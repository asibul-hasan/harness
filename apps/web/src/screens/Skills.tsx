import { useMemo, useState } from 'react'
import { ArrowLeft, Check, CheckCircle2, FileText, Pencil, Plus, Search, Sparkles } from 'lucide-react'
import type { LiveSkill } from '../lib/api'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Modal, SectionLabel, Tabs } from '../ui'
import { Markdown } from './chat/Markdown'

const CATS = ['Development', 'Database', 'DevOps', 'Testing', 'Code review', 'Documentation', 'Research', 'Productivity'] as const

const DEFAULT_MD = `---
name: my-skill
description: Describe what this skill helps the agent accomplish.
---

# my-skill

### When to use
- Describe triggers or scenarios where agents should invoke this skill

### Steps
1. Read relevant repository instructions and memory
2. Apply minimal, verified edits`

function SkillEditor({ skill, onBack }: { skill: LiveSkill; onBack: () => void }) {
  const s = useStore()
  const [md, setMd] = useState(skill.body || DEFAULT_MD.replace(/my-skill/g, skill.name))
  const [saving, setSaving] = useState(false)
  const checks = [
    { ok: /^#/m.test(md), t: 'Has a heading' },
    { ok: md.includes('### When to use'), t: 'Describes when to use' },
    { ok: md.length < 8000, t: `Size ${(md.length / 1000).toFixed(1)}K chars (< 8K)` },
  ]

  const handleSave = async () => {
    if (!s.daemonConnected) {
      s.toast(`Saved ${skill.name}`, 'success')
      onBack()
      return
    }
    setSaving(true)
    try {
      await s.saveWorkbenchSkill({ name: skill.name, body: md, scope: skill.scope })
      s.toast(`Saved /${skill.name} (${skill.scope}) to SKILL.md`, 'success')
      onBack()
    } catch (err: any) {
      s.toast(err?.message || 'Failed saving skill', 'danger')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-line px-5">
        <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onBack}>Skills</Button>
        <span className="h-4 w-px bg-line" />
        <Sparkles className="size-4 text-accent-fg" />
        <span className="font-mono text-[13px] font-medium">/{skill.name}</span>
        <Badge tone={skill.scope === 'project' ? 'action' : 'neutral'}>{skill.scope}</Badge>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" onClick={onBack}>Discard</Button>
        <Button size="sm" variant="primary" loading={saving} disabled={checks.some((c) => !c.ok)} onClick={() => void handleSave()}>Save</Button>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[1fr_1fr]">
        <div className="flex min-h-0 flex-col border-r border-line">
          <div className="flex h-9 items-center border-b border-line px-4 font-mono text-[11.5px] text-muted">{skill.path || 'SKILL.md'}</div>
          <textarea value={md} onChange={(e) => setMd(e.target.value)} spellCheck={false} aria-label="Skill instructions" className="min-h-0 flex-1 resize-none bg-bg p-4 font-mono text-[12.5px] leading-[1.7] outline-none" />
        </div>
        <div className="min-h-0 overflow-y-auto">
          <div className="flex h-9 items-center border-b border-line px-4 text-[11.5px] text-muted">Preview</div>
          <div className="p-5"><Markdown text={md.replace(/^---[\s\S]*?---\s*/, '')} /></div>
        </div>
      </div>
      <div className="grid shrink-0 grid-cols-3 gap-4 border-t border-line bg-sidebar px-5 py-3">
        {checks.map((c) => (
          <div key={c.t} className={cx('flex items-center gap-1.5 text-[12px]', c.ok ? 'text-fg' : 'text-danger-fg')}>
            <CheckCircle2 className={cx('size-3.5', c.ok ? 'text-success-fg' : 'text-danger-fg')} />
            {c.t}
          </div>
        ))}
      </div>
    </div>
  )
}

type Filter = 'all' | 'project' | 'global'

export function Skills() {
  const s = useStore()
  const skills = s.liveSkills
  const [filter, setFilter] = useState<Filter>('all')
  const [cat, setCat] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<string | null>(skills[0]?.id ?? null)
  const [editing, setEditing] = useState<LiveSkill | null>(null)
  const [newOpen, setNewOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newScope, setNewScope] = useState<'global' | 'project'>('project')

  const list = useMemo(
    () =>
      skills.filter((k) => {
        if (filter === 'project' && k.scope !== 'project') return false
        if (filter === 'global' && k.scope !== 'global') return false
        if (cat && k.cat !== cat) return false
        return (k.name + k.desc).toLowerCase().includes(q.toLowerCase())
      }),
    [skills, filter, cat, q]
  )
  const detail = skills.find((k) => k.id === sel) ?? list[0]
  if (editing) return <SkillEditor skill={editing} onBack={() => setEditing(null)} />

  const startCreate = () => {
    const slug = newName.trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-+|-+$/g, '')
    if (!slug) return
    setNewOpen(false)
    setNewName('')
    setEditing({
      id: `${newScope}:${slug}`,
      name: slug,
      cat: 'Development',
      desc: `${slug} skill`,
      scope: newScope,
      project: newScope === 'project' ? s.project.name : undefined,
      path: `${newScope === 'project' ? '.agent/skills' : 'skills'}/${slug}/SKILL.md`,
      body: DEFAULT_MD.replace(/my-skill/g, slug),
      enabled: true,
    })
  }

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
            <p className="mt-0.5 text-[13.5px] text-muted">Reusable <span className="font-mono">SKILL.md</span> capabilities agents can invoke with <span className="font-mono">/name</span>.</p>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex h-9 w-56 items-center gap-2 rounded-lg border border-line bg-surface px-3 focus-within:border-action">
              <Search className="size-3.5 text-muted" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search skills" className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted" aria-label="Search skills" />
            </label>
            <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setNewOpen(true)}>New skill</Button>
          </div>
        </div>
        <div className="mt-4">
          <Tabs value={filter} onChange={setFilter} tabs={[{ id: 'all', label: 'All installed' }, { id: 'project', label: 'Project-specific' }, { id: 'global', label: 'Global' }]} />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 2xl:grid-cols-3">
          {list.map((k) => (
            <div key={k.id} onClick={() => setSel(k.id)} className={cx('cursor-pointer rounded-xl border bg-surface p-4 shadow-card transition-colors', detail?.id === k.id ? 'border-accent/60' : 'border-line hover:border-muted/40')}>
              <div className="flex items-start gap-2.5">
                <span className="flex size-8 items-center justify-center rounded-lg bg-accent/12 text-accent-fg"><Sparkles className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <button onClick={() => setSel(k.id)} aria-pressed={detail?.id === k.id} className="font-mono text-[13px] font-medium hover:underline">/{k.name}</button>
                  <div className="text-[11px] text-muted">{k.cat} · {k.scope}</div>
                </div>
                <Badge tone={k.scope === 'project' ? 'action' : 'neutral'}>{k.scope}</Badge>
              </div>
              <p className="mt-2.5 line-clamp-2 text-[12.5px] text-muted">{k.desc}</p>
            </div>
          ))}
          {list.length === 0 && (
            <div className="col-span-full rounded-xl border border-dashed border-line py-12 text-center">
              <FileText className="mx-auto size-5 text-muted" />
              <div className="mt-2 text-[13px] font-medium">No skills configured yet</div>
              <div className="mt-0.5 text-[12px] text-muted">Click <strong>New skill</strong> to create a <span className="font-mono">SKILL.md</span> in <span className="font-mono">.agent/skills/</span> or global workbench skills.</div>
            </div>
          )}
        </div>
      </div>

      {detail && (
        <aside className="w-[340px] shrink-0 overflow-y-auto border-l border-line bg-sidebar p-5" aria-label="Skill detail">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[15px] font-semibold">/{detail.name}</span>
          </div>
          <p className="mt-1.5 text-[13px] text-fg/85">{detail.desc}</p>
          <div className="mt-4 flex gap-2">
            <Button size="sm" variant="primary" icon={<Pencil className="size-3.5" />} onClick={() => setEditing(detail)}>Edit</Button>
            <Button size="sm" onClick={() => (s.setRoute('chat'), s.toast(`/${detail.name} ready in composer`))}>Use in chat</Button>
          </div>
          <div className="mt-5 space-y-4 text-[12.5px]">
            <Card title="Location & scope" padded={false}>
              <div className="flex items-center gap-2 px-3 py-2.5 text-muted"><Check className="size-3.5 text-success-fg" />{detail.scope}{detail.project ? ` · ${detail.project}` : ''}</div>
              <div className="border-t border-line px-3 py-2 font-mono text-[11px] text-muted">{detail.path}</div>
            </Card>
          </div>
        </aside>
      )}

      <Modal open={newOpen} onClose={() => setNewOpen(false)} width={440} label="Create skill">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-[15px] font-semibold">Create skill</h2>
          <p className="mt-0.5 text-[12.5px] text-muted">Saves a real <span className="font-mono">SKILL.md</span> file on disk.</p>
        </div>
        <div className="space-y-3 px-5 py-4">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Skill slug</span>
            <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. code-review" className="h-9 w-full rounded-lg border border-line bg-bg px-3 font-mono text-[13px] outline-none focus:border-action" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Scope</span>
            <select value={newScope} onChange={(e) => setNewScope(e.target.value as 'global' | 'project')} className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-none focus:border-action">
              <option value="project">Active project (.agent/skills/)</option>
              <option value="global">Global workbench (skills/)</option>
            </select>
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-5 py-3.5">
          <Button variant="ghost" onClick={() => setNewOpen(false)}>Cancel</Button>
          <Button variant="primary" disabled={!newName.trim()} onClick={startCreate}>Create &amp; edit</Button>
        </div>
      </Modal>
    </div>
  )
}
