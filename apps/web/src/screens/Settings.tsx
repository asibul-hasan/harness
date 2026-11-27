import { useRef, useState, type ReactNode } from 'react'
import {
  Bell, Bot, Database, Download, Eye, EyeOff, HardDrive, KeyRound, Keyboard, Lock, Monitor, Moon, Palette, Plug, Server, Settings as SettingsIcon, Shield, Sparkles, Sun, Upload, Cpu, CheckCircle2, AlertCircle, Archive,
} from 'lucide-react'
import { api } from '../lib/api'
import { MODELS } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Kbd, Modal, SectionLabel, Switch, Tabs } from '../ui'

type Section = 'general' | 'appearance' | 'providers' | 'models' | 'agents' | 'mcp' | 'skills' | 'shortcuts' | 'notifications' | 'data' | 'security' | 'backup'

const SECTIONS: { id: Section; label: string; icon: ReactNode }[] = [
  { id: 'general', label: 'General', icon: <SettingsIcon /> },
  { id: 'appearance', label: 'Appearance', icon: <Palette /> },
  { id: 'providers', label: 'AI providers', icon: <Server /> },
  { id: 'models', label: 'Models', icon: <Cpu /> },
  { id: 'agents', label: 'Agent configuration', icon: <Bot /> },
  { id: 'mcp', label: 'MCP defaults', icon: <Plug /> },
  { id: 'skills', label: 'Skills defaults', icon: <Sparkles /> },
  { id: 'shortcuts', label: 'Keyboard shortcuts', icon: <Keyboard /> },
  { id: 'notifications', label: 'Notifications', icon: <Bell /> },
  { id: 'data', label: 'Data and storage', icon: <Database /> },
  { id: 'security', label: 'Security', icon: <Shield /> },
  { id: 'backup', label: 'Backup and portability', icon: <Archive /> },
]

type Provider = { id: string; name: string; status: 'connected' | 'error' | 'not_configured'; keyHint: string | null; endpoint: string; models: string[]; defaultModel: string; caps: string[]; ctx: string; local?: boolean; note?: string }

const PROVIDERS: Provider[] = [
  { id: 'openai', name: 'OpenAI', status: 'connected', keyHint: 'a91F', endpoint: 'api.openai.com', models: ['GPT-5', 'GPT-5 mini', 'o4-mini'], defaultModel: 'GPT-5', caps: ['tools', 'vision', 'reasoning', 'prompt cache'], ctx: '400K' },
  { id: 'anthropic', name: 'Anthropic', status: 'connected', keyHint: '7c2B', endpoint: 'api.anthropic.com', models: ['Claude Sonnet 4.5', 'Claude Haiku 4.5'], defaultModel: 'Claude Sonnet 4.5', caps: ['tools', 'vision', 'prompt cache'], ctx: '200K' },
  { id: 'google', name: 'Google', status: 'error', keyHint: 'Q0xd', endpoint: 'generativelanguage.googleapis.com', models: ['Gemini 2.5 Pro', 'Gemini 2.5 Flash'], defaultModel: 'Gemini 2.5 Pro', caps: ['tools', 'vision', 'reasoning'], ctx: '1M', note: 'Key rejected (403) — quota project disabled.' },
  { id: 'ollama', name: 'Ollama (local)', status: 'connected', keyHint: null, endpoint: 'http://localhost:11434', models: ['Qwen3 Coder', 'Llama 3.3 70B'], defaultModel: 'Qwen3 Coder', caps: ['tools'], ctx: '128K', local: true },
  { id: 'openrouter', name: 'OpenRouter', status: 'not_configured', keyHint: null, endpoint: 'openrouter.ai', models: [], defaultModel: '—', caps: [], ctx: '—' },
]

const CAPS: Record<string, { tools: boolean; vision: boolean; reasoning: boolean; cache: boolean }> = {
  'gpt-5': { tools: true, vision: true, reasoning: true, cache: true },
  'claude-sonnet': { tools: true, vision: true, reasoning: false, cache: true },
  'gemini-pro': { tools: true, vision: true, reasoning: true, cache: false },
  'qwen-local': { tools: true, vision: false, reasoning: false, cache: false },
}

const SHORTCUTS: [string, string[]][] = [
  ['Command palette', ['⌘', 'K']],
  ['Toggle sidebar', ['⌘', 'B']],
  ['Toggle inspector (Chats)', ['⌘', 'I']],
  ['Send message', ['↵']],
  ['New line in composer', ['⇧', '↵']],
  ['Close dialog / menu', ['Esc']],
  ['Navigate menu items', ['↑', '↓']],
  ['Switch tabs', ['←', '→']],
]

const Row = ({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) => (
  <div className="flex items-center gap-6 border-b border-line px-4 py-3.5 last:border-0">
    <div className="min-w-0 flex-1">
      <div className="text-[13px] font-medium">{title}</div>
      {desc && <div className="mt-0.5 text-[12px] text-muted">{desc}</div>}
    </div>
    <div className="shrink-0">{children}</div>
  </div>
)
const selectCls = 'h-8 rounded-lg border border-line bg-bg px-2.5 text-[12.5px] outline-none focus:border-action'

function ToggleRow({ title, desc, initial = true }: { title: string; desc?: string; initial?: boolean }) {
  const [v, setV] = useState(initial)
  return <Row title={title} desc={desc}><Switch checked={v} onChange={setV} label={title} /></Row>
}

function CredentialDialog({ provider, onClose, onSave }: { provider: Provider | null; onClose: () => void; onSave: (hint: string, rawKey: string) => void }) {
  const [value, setValue] = useState('')
  const [show, setShow] = useState(false)
  const [state, setState] = useState<'idle' | 'testing' | 'ok'>('idle')
  const close = () => (setValue(''), setShow(false), setState('idle'), onClose())
  if (!provider) return null
  return (
    <Modal open onClose={close} width={480} label={`API key for ${provider.name}`}>
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-[15px] font-semibold">{provider.keyHint ? 'Replace' : 'Add'} API key · {provider.name}</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Stored in your OS keychain. Aidly AI never shows it again and never writes it to project files.</p>
      </div>
      <div className="space-y-3 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">API key</span>
          <div className="flex items-center rounded-lg border border-line bg-bg focus-within:border-action">
            <input type={show ? 'text' : 'password'} value={value} onChange={(e) => (setValue(e.target.value), setState('idle'))} autoComplete="off" spellCheck={false} placeholder="Paste key" aria-label="API key" className="h-9 flex-1 bg-transparent px-3 font-mono text-[12.5px] outline-none" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide key' : 'Show key'} className="px-2.5 text-muted hover:text-fg">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
        </label>
        {state === 'ok' && <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-[12.5px] text-success-fg"><CheckCircle2 className="size-4" />Key works · {provider.models.length || 12} models available</div>}
      </div>
      <div className="flex justify-between border-t border-line px-5 py-3.5">
        <Button variant="secondary" disabled={value.length < 8} loading={state === 'testing'} onClick={() => (setState('testing'), setTimeout(() => setState('ok'), 800))}>Test key</Button>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={value.length < 8} onClick={() => { onSave(value.slice(-4), value); close() }}>Save to keychain</Button>
        </div>
      </div>
    </Modal>
  )
}

function Providers() {
  const s = useStore()
  const [providers, setProviders] = useState(PROVIDERS)
  const [editing, setEditing] = useState<Provider | null>(null)
  const shownProviders: Provider[] =
    s.daemonConnected && s.liveProviders.length > 0
      ? s.liveProviders.map((lp) => ({
          id: lp.id,
          name: lp.name,
          status: lp.status === 'ready' ? 'connected' : lp.status,
          keyHint: lp.keyHint,
          endpoint: lp.endpoint,
          models: lp.models.map((m) => m.label),
          defaultModel: lp.models[0]?.label || '—',
          caps: lp.models[0]?.caps || [],
          ctx: lp.models[0]?.ctx ? (lp.models[0].ctx >= 1e6 ? '1M' : Math.round(lp.models[0].ctx / 1000) + 'K') : '—',
          local: lp.local,
          note: lp.note,
        }))
      : providers
  return (
    <div className="grid grid-cols-2 gap-4">
      {shownProviders.map((p) => (
        <div key={p.id} className={cx('rounded-xl border bg-surface p-4 shadow-card', p.status === 'error' ? 'border-danger/40' : 'border-line')}>
          <div className="flex items-start gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-surface-2 text-[14px] font-bold">{p.name[0]}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[14px] font-semibold">{p.name}{p.local && <Badge>local</Badge>}</div>
              <div className="truncate font-mono text-[11px] text-muted">{p.endpoint}</div>
            </div>
            <Badge tone={p.status === 'connected' ? 'success' : p.status === 'error' ? 'danger' : 'neutral'}>{p.status === 'not_configured' ? 'not configured' : p.status}</Badge>
          </div>
          {p.note && <div className="mt-3 flex items-start gap-2 rounded-lg bg-danger/[0.06] px-2.5 py-2 text-[12px] text-danger-fg"><AlertCircle className="mt-px size-3.5 shrink-0" />{p.note}</div>}
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
            <dt className="text-muted">Models</dt><dd>{p.models.length ? `${p.models.length} available` : '—'}</dd>
            <dt className="text-muted">Default</dt><dd className="truncate">{p.defaultModel}</dd>
            <dt className="text-muted">Context window</dt><dd className="font-mono">{p.ctx}</dd>
            <dt className="text-muted">API key</dt>
            <dd className="flex items-center gap-1.5 font-mono">
              {p.local ? <span className="font-sans text-muted">Not required</span> : p.keyHint ? <><Lock className="size-3 text-success-fg" />••••••••{p.keyHint}</> : <span className="font-sans text-muted">Not set</span>}
            </dd>
          </dl>
          {p.caps.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{p.caps.map((c) => <Badge key={c}>{c}</Badge>)}</div>}
          <div className="mt-3 flex gap-2 border-t border-line pt-3">
            {!p.local && <Button size="sm" variant={p.keyHint ? 'secondary' : 'primary'} icon={<KeyRound className="size-3.5" />} onClick={() => setEditing(p)}>{p.keyHint ? 'Replace key' : 'Add key'}</Button>}
            {p.status !== 'not_configured' && <Button size="sm" variant="ghost" onClick={() => s.toast(p.status === 'error' ? `${p.name}: still failing (403)` : `${p.name}: connection ok`, p.status === 'error' ? 'danger' : 'success')}>Test connection</Button>}
          </div>
        </div>
      ))}
      <CredentialDialog
        provider={editing}
        onClose={() => setEditing(null)}
        onSave={(hint, rawKey) => {
          const id = editing!.id
          if (s.daemonConnected && (id === 'openai' || id === 'anthropic' || id === 'google')) {
            void api.saveProviderKey(id, rawKey).then(() => s.refreshWorkbench())
          }
          setProviders((xs) => xs.map((x) => (x.id === id ? { ...x, keyHint: hint, status: 'connected', note: undefined } : x)))
          s.toast(`${editing!.name} key saved to keychain`, 'success')
        }}
      />
    </div>
  )
}

function Models() {
  const s = useStore()
  const [roles, setRoles] = useState({ agent: 'claude-sonnet', child: 'gemini-pro', compaction: 'qwen-local' })
  const pick = (label: string, value: string, onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={selectCls}>{s.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>
  )
  return (
    <div className="space-y-4">
      <Card padded={false} title="Default model per role">
        <Row title="Chat" desc="Used for new conversations. Same as the header model selector.">{pick("Chat default model", s.model.id, (v) => s.setModelId(v))}</Row>
        <Row title="Agent (orchestrator)" desc="Plans work and coordinates child agents.">{pick("Agent default model", roles.agent, (v) => setRoles({ ...roles, agent: v }))}</Row>
        <Row title="Child agents" desc="Recon, build and verification children.">{pick("Child agent default model", roles.child, (v) => setRoles({ ...roles, child: v }))}</Row>
        <Row title="Compaction & summaries" desc="Builds the summary tree. A cheap or local model is usually enough.">{pick("Compaction model", roles.compaction, (v) => setRoles({ ...roles, compaction: v }))}</Row>
      </Card>
      <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <table className="w-full text-[12.5px]">
          <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr>{['Model', 'Provider', 'Context', 'Tools', 'Vision', 'Reasoning', 'Prompt cache', 'Input $/M', 'Output $/M'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
          <tbody className="divide-y divide-line">
            {MODELS.map((m) => {
              const c = CAPS[m.id]
              const cell = (v: boolean) => (v ? <CheckCircle2 className="size-3.5 text-success-fg" aria-label="yes" /> : <span className="text-muted" aria-label="no">—</span>)
              return (
                <tr key={m.id}>
                  <td className="px-3 py-2.5 font-medium">{m.label}{m.id === s.model.id && <Badge tone="accent" className="ml-2">chat default</Badge>}</td>
                  <td className="px-3 text-muted">{m.provider}</td>
                  <td className="px-3 font-mono">{m.ctx >= 1e6 ? '1M' : m.ctx / 1000 + 'K'}</td>
                  <td className="px-3">{cell(c.tools)}</td><td className="px-3">{cell(c.vision)}</td><td className="px-3">{cell(c.reasoning)}</td><td className="px-3">{cell(c.cache)}</td>
                  <td className="px-3 font-mono">{m.inRate ? `$${m.inRate}` : 'local'}</td>
                  <td className="px-3 font-mono">{m.outRate ? `$${m.outRate}` : 'local'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function Appearance() {
  const s = useStore()
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable')
  return (
    <Card padded={false}>
      <Row title="Theme" desc="System follows your OS setting.">
        <div role="radiogroup" aria-label="Theme" className="flex gap-2">
          {([['dark', 'Dark', <Moon key="d" />], ['light', 'Light', <Sun key="l" />], ['system', 'System', <Monitor key="s" />]] as const).map(([id, label, icon]) => (
            <button key={id} role="radio" aria-checked={s.themePref === id} onClick={() => s.setTheme(id)} className={cx('flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] [&>svg]:size-3.5', s.themePref === id ? 'border-accent bg-accent/[0.08] font-medium' : 'border-line hover:bg-hover')}>
              {icon}{label}
            </button>
          ))}
        </div>
      </Row>
      <Row title="Density"><Tabs size="sm" value={density} onChange={setDensity} tabs={[{ id: 'comfortable', label: 'Comfortable' }, { id: 'compact', label: 'Compact' }]} /></Row>
      <Row title="Sidebar" desc="Collapsed shows icons only (68px)."><Switch checked={!s.collapsed} onChange={(v) => s.setCollapsed(!v)} label="Expanded sidebar" /></Row>
      <ToggleRow title="Show token widget in header" desc="Always on by design — usage should never be hidden." />
      <ToggleRow title="Reduce motion" initial={false} />
    </Card>
  )
}

function Backup() {
  const s = useStore()
  const file = useRef<HTMLInputElement>(null)
  const [imported, setImported] = useState<string | null>(null)
  const exportJson = () => {
    // Settings only — credentials stay in the keychain and are never exported.
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      appearance: { theme: s.themePref, sidebarCollapsed: s.collapsed },
      defaults: { model: s.model.id, agentMode: s.agentMode, permissionMode: s.permMode, project: s.project.id },
      automations: s.automations.map(({ id, name, status, trigger, nodes, retry, writeNeedsApproval, budget, project }) => ({ id, name, status, trigger, nodes, retry, writeNeedsApproval, budget, project })),
      credentials: 'excluded',
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'forge-settings.json' }).click()
    URL.revokeObjectURL(url)
    s.toast('Settings exported (credentials excluded)', 'success')
  }
  return (
    <div className="space-y-4">
      <Card padded={false}>
        <Row title="Export settings" desc="Appearance, defaults, permission mode and automations as JSON. API keys are never included.">
          <Button icon={<Download className="size-4" />} onClick={exportJson}>Export JSON</Button>
        </Row>
        <Row title="Import settings" desc="Validated before anything is applied.">
          <>
            <input ref={file} type="file" accept="application/json" className="hidden" aria-label="Import settings file" onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                const d = JSON.parse(await f.text())
                if (d.defaults?.model) s.setModelId(d.defaults.model)
                if (d.appearance?.theme) s.setTheme(d.appearance.theme)
                setImported(`Imported ${f.name} · ${d.automations?.length ?? 0} automations reviewed`)
              } catch {
                setImported(`Could not read ${f.name} — not valid JSON`)
              }
            }} />
            <Button icon={<Upload className="size-4" />} onClick={() => file.current?.click()}>Import…</Button>
          </>
        </Row>
        <ToggleRow title="Nightly local backup" desc="~/.forge/backups · keeps 14 days" />
      </Card>
      {imported && <div className="rounded-lg bg-surface-2 px-3 py-2 text-[12.5px]">{imported}</div>}
      <p className="text-[12px] text-muted">Portability: the harness core stores sessions, memory and automations in a client-independent format, so another client can open the same workspace.</p>
    </div>
  )
}

export function Settings() {
  const s = useStore()
  const [section, setSection] = useState<Section>('providers')
  const cur = SECTIONS.find((x) => x.id === section)!
  return (
    <div className="flex h-full">
      <nav aria-label="Settings sections" className="w-[230px] shrink-0 overflow-y-auto border-r border-line p-3">
        <SectionLabel className="mb-2 px-2 pt-1">Settings</SectionLabel>
        {SECTIONS.map((x) => (
          <button key={x.id} onClick={() => setSection(x.id)} aria-current={section === x.id ? 'page' : undefined} className={cx('mb-px flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] [&>svg]:size-4', section === x.id ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:bg-hover hover:text-fg')}>
            {x.icon}{x.label}
          </button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[920px] px-8 py-7">
          <h1 className="text-[22px] font-semibold tracking-tight">{cur.label}</h1>
          <div className="mt-5">
            {section === 'general' && (
              <Card padded={false}>
                <Row title="Workspace name"><input defaultValue="Personal" aria-label="Workspace name" className={cx(selectCls, 'w-56')} /></Row>
                <Row title="Default project" desc="Opened when Aidly AI starts."><span className="text-[12.5px]">{s.project.name}</span></Row>
                <Row title="Language"><select className={selectCls} aria-label="Language"><option>English</option><option>日本語</option><option>中文</option></select></Row>
                <ToggleRow title="Restore last session on launch" />
                <ToggleRow title="Send anonymous crash reports" initial={false} />
              </Card>
            )}
            {section === 'appearance' && <Appearance />}
            {section === 'providers' && <Providers />}
            {section === 'models' && <Models />}
            {section === 'agents' && (
              <Card padded={false}>
                <Row title="Default agent mode"><Tabs size="sm" value={s.agentMode} onChange={s.setAgentMode} tabs={[{ id: 'Chat', label: 'Chat' }, { id: 'Plan', label: 'Plan' }, { id: 'Agent', label: 'Agent' }]} /></Row>
                <Row title="Max parallel child agents"><select className={selectCls} aria-label="Max parallel child agents" defaultValue="3">{[1, 2, 3, 4, 6].map((n) => <option key={n}>{n}</option>)}</select></Row>
                <Row title="Default token budget per task"><select className={selectCls} aria-label="Default token budget" defaultValue="400K">{['100K', '200K', '400K', '1M'].map((n) => <option key={n}>{n}</option>)}</select></Row>
                <Row title="Compact history at" desc="Older messages are summarized into the tree; originals stay retrievable."><select className={selectCls} aria-label="Compaction threshold" defaultValue="70%">{['50%', '60%', '70%', '80%'].map((n) => <option key={n}>{n}</option>)}</select></Row>
                <ToggleRow title="Require verification child before delivery" desc="Runs tests/typecheck before any push or PR." />
              </Card>
            )}
            {section === 'mcp' && (
              <Card padded={false}>
                <Row title="New tools are" desc="Applies when a server exposes tools for the first time."><select className={selectCls} aria-label="New tool default" defaultValue="disabled"><option value="disabled">Disabled until enabled</option><option>Enabled (read only)</option></select></Row>
                <Row title="Tool call timeout"><select className={selectCls} aria-label="Tool timeout" defaultValue="30s"><option>10s</option><option>30s</option><option>120s</option></select></Row>
                <ToggleRow title="Auto-reconnect failed servers" />
                <ToggleRow title="Log full tool arguments" desc="Secrets are redacted automatically." />
              </Card>
            )}
            {section === 'skills' && (
              <Card padded={false}>
                <Row title="Skill install scope"><select className={selectCls} aria-label="Install scope"><option>Global</option><option>Active project only</option></select></Row>
                <ToggleRow title="Allow community skills" initial={false} />
                <ToggleRow title="Validate skills before saving" />
              </Card>
            )}
            {section === 'shortcuts' && (
              <Card padded={false}>
                {SHORTCUTS.map(([k, keys]) => <Row key={k} title={k}><span className="flex gap-1">{keys.map((x) => <Kbd key={x}>{x}</Kbd>)}</span></Row>)}
              </Card>
            )}
            {section === 'notifications' && (
              <Card padded={false}>
                <ToggleRow title="Approval requests" desc="Always notify — agents wait for you." />
                <ToggleRow title="Task completed" />
                <ToggleRow title="Task or automation failed" />
                <ToggleRow title="Budget alerts at 80%" />
                <ToggleRow title="Weekly usage summary" initial={false} />
              </Card>
            )}
            {section === 'data' && (
              <div className="space-y-4">
                <Card title="Local storage">
                  {[['Sessions & logs', 1.8], ['Memory & summaries', 0.4], ['Knowledge index', 1.1], ['Caches', 0.6]].map(([k, v]) => (
                    <div key={k as string} className="mb-2 last:mb-0">
                      <div className="mb-1 flex justify-between text-[12.5px]"><span>{k}</span><span className="font-mono text-muted">{v} GB</span></div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-action" style={{ width: `${((v as number) / 4) * 100}%` }} /></div>
                    </div>
                  ))}
                </Card>
                <Card padded={false}>
                  <Row title="Keep session logs for"><select className={selectCls} aria-label="Log retention" defaultValue="Forever"><option>90 days</option><option>1 year</option><option>Forever</option></select></Row>
                  <Row title="Clear caches" desc="Frees 0.6 GB. Sessions and memory are kept."><Button size="sm" onClick={() => s.toast('Caches cleared · 0.6 GB freed', 'success')}>Clear</Button></Row>
                </Card>
              </div>
            )}
            {section === 'security' && (
              <Card padded={false}>
                <Row title="Credential storage" desc="API keys live in the OS keychain, never in project or settings files."><Badge tone="success"><Lock className="size-3" />Keychain</Badge></Row>
                <Row title="Permission mode" desc="Manage resource rules, approvals and the audit log."><Button size="sm" onClick={() => s.setRoute('permissions')}>Open Security & Permissions</Button></Row>
                <ToggleRow title="Lock Aidly AI when idle for 15 min" initial={false} />
                <ToggleRow title="Redact secrets in logs and context" />
                <Row title="Local data encryption"><Badge tone="success"><HardDrive className="size-3" />AES-256 at rest</Badge></Row>
              </Card>
            )}
            {section === 'backup' && <Backup />}
          </div>
        </div>
      </div>
    </div>
  )
}
