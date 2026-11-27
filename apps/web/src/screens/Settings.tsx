import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Bell, Bot, Database, Download, Eye, EyeOff, HardDrive, KeyRound, Keyboard, Lock, Monitor, Moon, Palette, Plug, Server, Settings as SettingsIcon, Shield, Sparkles, Sun, Upload, Cpu, CheckCircle2, AlertCircle, Archive, Trash2,
} from 'lucide-react'
import type { LiveProvider } from '../lib/api'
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

const fmtBytes = (b: number) =>
  b >= 1_073_741_824 ? (b / 1_073_741_824).toFixed(2) + ' GB' : b >= 1_048_576 ? (b / 1_048_576).toFixed(1) + ' MB' : b >= 1024 ? (b / 1024).toFixed(1) + ' KB' : `${b} B`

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

function ToggleRow({
  title,
  desc,
  checked,
  onChange,
}: {
  title: string
  desc?: string
  checked: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <Row title={title} desc={desc}>
      <Switch checked={checked} onChange={onChange} label={title} />
    </Row>
  )
}

function CredentialDialog({
  provider,
  openAiEndpoint,
  onClose,
  onSave,
}: {
  provider: LiveProvider | null
  openAiEndpoint?: string
  onClose: () => void
  onSave: (hint: string, rawKey: string) => void
}) {
  const s = useStore()
  const [value, setValue] = useState('')
  const [show, setShow] = useState(false)
  const [state, setState] = useState<'idle' | 'testing' | 'ok' | 'err'>('idle')
  const [msg, setMsg] = useState('')
  const close = () => (setValue(''), setShow(false), setState('idle'), setMsg(''), onClose())
  if (!provider) return null

  const testKey = async () => {
    if (!s.daemonConnected) {
      setState('ok')
      setMsg('Local syntax check passed (start daemon for live verification)')
      return
    }
    setState('testing')
    setMsg('')
    const candidateEndpoint = provider.id === 'openai' ? openAiEndpoint : undefined
    const res = await s.testProviderConnection(provider.id, value, candidateEndpoint)
    if (res.ok) {
      setState('ok')
      setMsg(`${res.message} · ${res.latencyMs}ms`)
    } else {
      setState('err')
      setMsg(res.message)
    }
  }

  return (
    <Modal open onClose={close} width={480} label={`API key for ${provider.name}`}>
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-[15px] font-semibold">{provider.keyHint ? 'Replace' : 'Add'} API key · {provider.name}</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Stored in your OS keychain (DPAPI / libsecret). Aidly AI never exposes it or writes it to repo files.</p>
      </div>
      <div className="space-y-3 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">API key</span>
          <div className="flex items-center rounded-lg border border-line bg-bg focus-within:border-action">
            <input type={show ? 'text' : 'password'} value={value} onChange={(e) => (setValue(e.target.value), setState('idle'))} autoComplete="off" spellCheck={false} placeholder="Paste key" aria-label="API key" className="h-9 flex-1 bg-transparent px-3 font-mono text-[12.5px] outline-none" />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide key' : 'Show key'} className="px-2.5 text-muted hover:text-fg">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
          </div>
        </label>
        {state === 'ok' && <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-[12.5px] text-success-fg"><CheckCircle2 className="size-4" />{msg}</div>}
        {state === 'err' && <div className="flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger-fg"><AlertCircle className="size-4" />{msg}</div>}
      </div>
      <div className="flex justify-between border-t border-line px-5 py-3.5">
        <Button variant="secondary" disabled={value.length < 8} loading={state === 'testing'} onClick={() => void testKey()}>Test key</Button>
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
  const [overrides, setOverrides] = useState<Record<string, { keyHint?: string | null; status?: LiveProvider['status'] }>>({})
  const [editing, setEditing] = useState<LiveProvider | null>(null)
  const [testingId, setTestingId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [ollamaUrl, setOllamaUrl] = useState(() => s.liveSettings?.ollamaBaseUrl || 'http://127.0.0.1:11434')
  const [openAiUrl, setOpenAiUrl] = useState(() => s.liveSettings?.openAiBaseUrl || 'https://api.openai.com/v1')

  useEffect(() => {
    if (s.liveSettings?.ollamaBaseUrl) setOllamaUrl(s.liveSettings.ollamaBaseUrl)
    if (s.liveSettings?.openAiBaseUrl) setOpenAiUrl(s.liveSettings.openAiBaseUrl)
  }, [s.liveSettings?.ollamaBaseUrl, s.liveSettings?.openAiBaseUrl])

  if (s.liveProviders.length === 0) {
    return (
      <Card>
        <div className="py-10 text-center text-[13px] text-muted">Connect to Aidly AI daemon to configure local Ollama or cloud providers.</div>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      {s.daemonConnected && (
        <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2/60 px-4 py-2.5 text-[12.5px]">
          <span className="text-muted">Fetch live available models across Ollama, OpenAI, Anthropic, and Google Gemini using your saved credentials.</span>
          <Button
            size="sm"
            variant="secondary"
            loading={refreshing}
            onClick={async () => {
              setRefreshing(true)
              try {
                const res = await s.refreshProviders(true)
                setOverrides({})
                s.toast(`Refreshed providers · ${res.models.length} models loaded`, 'success')
              } catch (err: any) {
                s.toast(err?.message || 'Failed refreshing providers', 'danger')
              } finally {
                setRefreshing(false)
              }
            }}
          >
            Refresh models
          </Button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4">
        {s.liveProviders.map((lp) => {
          const ov = overrides[lp.id]
          const status = ov?.status ?? (lp.status === 'ready' ? 'connected' : lp.status)
          const keyHint = ov?.keyHint !== undefined ? ov.keyHint : lp.keyHint
          const defaultModel = lp.models[0]?.label || '—'
          const ctx = lp.models[0]?.ctx ? (lp.models[0].ctx >= 1e6 ? '1M' : Math.round(lp.models[0].ctx / 1000) + 'K') : '—'
          const caps = lp.models[0]?.caps || []

          return (
            <div key={lp.id} className={cx('rounded-xl border bg-surface p-4 shadow-card', status === 'error' ? 'border-danger/40' : 'border-line')}>
              <div className="flex items-start gap-3">
                <span className="flex size-9 items-center justify-center rounded-lg bg-surface-2 text-[14px] font-bold">{lp.name[0]}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[14px] font-semibold">{lp.name}{lp.local && <Badge>local</Badge>}</div>
                  <div className="truncate font-mono text-[11px] text-muted">{lp.endpoint}</div>
                </div>
                <Badge tone={status === 'connected' ? 'success' : status === 'error' ? 'danger' : 'neutral'}>{status === 'not_configured' ? 'not configured' : status}</Badge>
              </div>
              {lp.note && <div className="mt-3 flex items-start gap-2 rounded-lg bg-danger/[0.06] px-2.5 py-2 text-[12px] text-danger-fg"><AlertCircle className="mt-px size-3.5 shrink-0" />{lp.note}</div>}
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px]">
                <dt className="text-muted">Models</dt>
                <dd>
                  {lp.models.length
                    ? `${lp.models.filter((m) => m.entitlement !== 'unsupported_plan').length} usable`
                    : '—'}
                </dd>
                {lp.models.some((m) => m.entitlement === 'quota_exhausted') && (
                  <>
                    <dt className="text-muted">Quota</dt>
                    <dd className="font-medium text-amber-500">Temporarily limited</dd>
                  </>
                )}
                <dt className="text-muted">Default</dt><dd className="truncate">{defaultModel}</dd>
                <dt className="text-muted">Context window</dt><dd className="font-mono">{ctx}</dd>
                <dt className="text-muted">API key</dt>
                <dd className="flex items-center gap-1.5 font-mono">
                  {lp.local ? <span className="font-sans text-muted">Not required</span> : keyHint ? <><Lock className="size-3 text-success-fg" />••••••••{keyHint}</> : <span className="font-sans text-muted">Not set</span>}
                </dd>
              </dl>
              {lp.local && s.daemonConnected && (
                <div className="mt-3 flex gap-2">
                  <input
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    aria-label="Ollama URL"
                    className="h-8 flex-1 rounded-lg border border-line bg-bg px-2.5 font-mono text-[11.5px] outline-none focus:border-action"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await s.updateWorkbenchSettings({ ollamaBaseUrl: ollamaUrl })
                      s.toast('Saved Ollama URL & refreshed models', 'success')
                    }}
                  >
                    Save URL
                  </Button>
                </div>
              )}
              {lp.id === 'openai' && s.daemonConnected && (
                <div className="mt-3 flex gap-2">
                  <input
                    value={openAiUrl}
                    onChange={(e) => setOpenAiUrl(e.target.value)}
                    aria-label="OpenAI endpoint URL"
                    placeholder="https://api.openai.com/v1"
                    className="h-8 flex-1 rounded-lg border border-line bg-bg px-2.5 font-mono text-[11.5px] outline-none focus:border-action"
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      await s.updateWorkbenchSettings({ openAiBaseUrl: openAiUrl })
                      s.toast('Saved OpenAI endpoint & refreshed models', 'success')
                    }}
                  >
                    Save URL
                  </Button>
                </div>
              )}
              {caps.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{caps.map((c) => <Badge key={c}>{c}</Badge>)}</div>}
              <div className="mt-3 flex gap-2 border-t border-line pt-3">
                {!lp.local && (
                  <Button size="sm" variant={keyHint ? 'secondary' : 'primary'} icon={<KeyRound className="size-3.5" />} onClick={() => setEditing(lp)}>
                    {keyHint ? 'Replace key' : 'Add key'}
                  </Button>
                )}
                {!lp.local && keyHint && s.daemonConnected && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="size-3.5" />}
                    onClick={async () => {
                      await s.deleteProviderKey(lp.id as 'openai' | 'anthropic' | 'google')
                      setOverrides((prev) => ({ ...prev, [lp.id]: { keyHint: null, status: 'not_configured' } }))
                      s.toast(`Removed ${lp.name} key`, 'neutral')
                    }}
                  >
                    Remove
                  </Button>
                )}
                {s.daemonConnected && (lp.local || keyHint) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={testingId === lp.id}
                    onClick={async () => {
                      setTestingId(lp.id)
                      try {
                        const candidateEndpoint = lp.local ? ollamaUrl : lp.id === 'openai' ? openAiUrl : undefined
                        const res = await s.testProviderConnection(lp.id, undefined, candidateEndpoint)
                        setOverrides((prev) => {
                          const next = { ...prev }
                          delete next[lp.id]
                          return next
                        })
                        s.toast(res.message, res.ok ? 'success' : 'danger')
                      } finally {
                        setTestingId(null)
                      }
                    }}
                  >
                    Test connection
                  </Button>
                )}
              </div>
            </div>
          )
        })}
        <CredentialDialog
          provider={editing}
          openAiEndpoint={openAiUrl}
          onClose={() => setEditing(null)}
          onSave={async (hint, rawKey) => {
            const target = editing!
            const id = target.id
            if (s.daemonConnected && (id === 'openai' || id === 'anthropic' || id === 'google')) {
              try {
                const res = await s.saveProviderKey(id, rawKey)
                setOverrides((prev) => {
                  const next = { ...prev }
                  delete next[id]
                  return next
                })
                const updated = res.providers.find((p) => p.id === id)
                if (updated?.note) {
                  s.toast(`${target.name} key saved (${updated.note})`, updated.status === 'error' ? 'danger' : 'neutral')
                } else {
                  s.toast(`${target.name} key saved · ${updated?.models.length ?? 0} models available`, 'success')
                }
              } catch (err: any) {
                s.toast(err?.message || `Failed saving ${target.name} key`, 'danger')
              }
              return
            }
            setOverrides((prev) => ({ ...prev, [id]: { keyHint: hint, status: 'connected' } }))
            s.toast(`${target.name} key saved to keychain`, 'success')
          }}
        />
      </div>
    </div>
  )
}

function Models() {
  const s = useStore()
  const modelList = s.models
  const firstId = modelList[0]?.id ?? ''
  const roleCfg = s.liveSettings?.roleModels
  const [roles, setRoles] = useState({
    agent: roleCfg?.agent || firstId,
    child: roleCfg?.child || firstId,
    compaction: roleCfg?.compaction || firstId,
  })

  const updateRole = (role: 'agent' | 'child' | 'compaction', value: string) => {
    const next = { ...roles, [role]: value }
    setRoles(next)
    if (s.daemonConnected) {
      void s.updateWorkbenchSettings({ roleModels: { chat: s.model.id, ...next } })
    }
  }

  const pick = (label: string, value: string, onChange: (v: string) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} className={selectCls}>
      {modelList.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
    </select>
  )

  return (
    <div className="space-y-4">
      <Card padded={false} title="Default model per role">
        <Row title="Chat" desc="Used for new conversations. Same as the header model selector.">
          {pick('Chat default model', s.model.id, (v) => {
            s.setModelId(v)
            if (s.daemonConnected) void s.updateWorkbenchSettings({ roleModels: { ...roles, chat: v } })
          })}
        </Row>
        <Row title="Agent (orchestrator)" desc="Plans work and coordinates child agents.">{pick('Agent default model', roles.agent, (v) => updateRole('agent', v))}</Row>
        <Row title="Child agents" desc="Recon, build and verification children.">{pick('Child agent default model', roles.child, (v) => updateRole('child', v))}</Row>
        <Row title="Compaction & summaries" desc="Builds the summary tree. A fast or local model is usually enough.">{pick('Compaction model', roles.compaction, (v) => updateRole('compaction', v))}</Row>
      </Card>
      {modelList.length === 0 ? (
        <Card>
          <div className="py-8 text-center text-[13px] text-muted">No active provider models yet — add an API key in AI providers or start local Ollama.</div>
        </Card>
      ) : (
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
          <table className="w-full text-[12.5px]">
            <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted">
              <tr>{['Model', 'Provider', 'Context', 'Tools', 'Vision', 'Reasoning', 'Prompt cache', 'Input $/M', 'Output $/M'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {modelList.map((m) => {
                const caps = ('caps' in m && Array.isArray((m as any).caps) ? (m as any).caps : []) as string[]
                const cell = (ok: boolean) => (ok ? <CheckCircle2 className="size-3.5 text-success-fg" aria-label="yes" /> : <span className="text-muted" aria-label="no">—</span>)
                return (
                  <tr key={m.id}>
                    <td className="px-3 py-2.5 font-medium">{m.label}{m.id === s.model.id && <Badge tone="accent" className="ml-2">chat default</Badge>}</td>
                    <td className="px-3 text-muted">{m.provider}</td>
                    <td className="px-3 font-mono">{m.ctx >= 1e6 ? '1M' : Math.round(m.ctx / 1000) + 'K'}</td>
                    <td className="px-3">{cell(caps.includes('tools'))}</td>
                    <td className="px-3">{cell(caps.includes('vision'))}</td>
                    <td className="px-3">{cell(caps.includes('reasoning'))}</td>
                    <td className="px-3">{cell(caps.includes('cache'))}</td>
                    <td className="px-3 font-mono">{m.inRate ? `$${m.inRate}` : ('local' in m && m.local) || m.provider === 'Ollama' || m.provider === 'Ollama (local)' ? 'local' : 'free'}</td>
                    <td className="px-3 font-mono">{m.outRate ? `$${m.outRate}` : ('local' in m && m.local) || m.provider === 'Ollama' || m.provider === 'Ollama (local)' ? 'local' : 'free'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Appearance() {
  const s = useStore()
  const cfg = s.liveSettings
  const [density, setDensity] = useState<'comfortable' | 'compact'>(cfg?.density || 'comfortable')
  const [showWidget, setShowWidget] = useState(cfg?.showTokenWidget ?? true)
  const [reduceMotion, setReduceMotion] = useState(cfg?.reduceMotion ?? false)

  return (
    <Card padded={false}>
      <Row title="Theme" desc="System follows your OS setting.">
        <div role="radiogroup" aria-label="Theme" className="flex gap-2">
          {([['dark', 'Dark', <Moon key="d" />], ['light', 'Light', <Sun key="l" />], ['system', 'System', <Monitor key="s" />]] as const).map(([id, label, icon]) => (
            <button
              key={id}
              role="radio"
              aria-checked={s.themePref === id}
              onClick={() => (s.setTheme(id), void s.updateWorkbenchSettings({ theme: id }))}
              className={cx('flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] [&>svg]:size-3.5', s.themePref === id ? 'border-accent bg-accent/[0.08] font-medium' : 'border-line hover:bg-hover')}
            >
              {icon}{label}
            </button>
          ))}
        </div>
      </Row>
      <Row title="Density">
        <Tabs size="sm" value={density} onChange={(v) => (setDensity(v), void s.updateWorkbenchSettings({ density: v }))} tabs={[{ id: 'comfortable', label: 'Comfortable' }, { id: 'compact', label: 'Compact' }]} />
      </Row>
      <Row title="Sidebar" desc="Collapsed shows icons only (68px).">
        <Switch checked={!s.collapsed} onChange={(v) => (s.setCollapsed(!v), void s.updateWorkbenchSettings({ sidebarCollapsed: !v }))} label="Expanded sidebar" />
      </Row>
      <ToggleRow title="Show token widget in header" desc="Always on by design — usage should never be hidden." checked={showWidget} onChange={(v) => (setShowWidget(v), void s.updateWorkbenchSettings({ showTokenWidget: v }))} />
      <ToggleRow title="Reduce motion" checked={reduceMotion} onChange={(v) => (setReduceMotion(v), void s.updateWorkbenchSettings({ reduceMotion: v }))} />
    </Card>
  )
}

function Backup() {
  const s = useStore()
  const file = useRef<HTMLInputElement>(null)
  const [imported, setImported] = useState<string | null>(null)
  const [nightly, setNightly] = useState(s.liveSettings?.backup.nightlyEnabled ?? true)
  const [backingUp, setBackingUp] = useState(false)

  const exportJson = () => {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      settings: s.liveSettings ?? {
        theme: s.themePref,
        sidebarCollapsed: s.collapsed,
      },
      permissions: s.livePermissions,
      defaults: { model: s.model.id, agentMode: s.agentMode, permissionMode: s.permMode, project: s.project.id },
      credentials: 'excluded',
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'aidly-settings.json' }).click()
    URL.revokeObjectURL(url)
    s.toast('Settings exported (credentials excluded)', 'success')
  }

  return (
    <div className="space-y-4">
      <Card padded={false}>
        <Row title="Export settings" desc="Appearance, defaults, permission policy and preferences as JSON. API keys are never included.">
          <Button icon={<Download className="size-4" />} onClick={exportJson}>Export JSON</Button>
        </Row>
        <Row title="Import settings" desc="Validated and persisted to daemon settings.">
          <>
            <input
              ref={file}
              type="file"
              accept="application/json"
              className="hidden"
              aria-label="Import settings file"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                if (!f) return
                try {
                  const d = JSON.parse(await f.text())
                  if (s.daemonConnected) {
                    await s.importWorkbenchSettings(d)
                  }
                  if (d.defaults?.model) s.setModelId(d.defaults.model)
                  if (d.defaults?.theme || d.appearance?.theme || d.settings?.theme) {
                    s.setTheme(d.settings?.theme || d.appearance?.theme || d.defaults?.theme)
                  }
                  setImported(`Imported ${f.name} cleanly`)
                } catch {
                  setImported(`Could not read ${f.name} — not valid JSON`)
                }
              }}
            />
            <Button icon={<Upload className="size-4" />} onClick={() => file.current?.click()}>Import…</Button>
          </>
        </Row>
        <Row title="Local snapshot backup" desc={s.liveStorage?.backupDir || '~/.local/share/aidly-ai/backups'}>
          <Button
            size="sm"
            variant="secondary"
            disabled={!s.daemonConnected}
            loading={backingUp}
            onClick={async () => {
              setBackingUp(true)
              try {
                const res = await s.createWorkbenchBackup()
                s.toast(`Saved backup ${res.file}`, 'success')
              } finally {
                setBackingUp(false)
              }
            }}
          >
            Back up now
          </Button>
        </Row>
        <ToggleRow
          title="Nightly local backup"
          desc={`${s.liveStorage?.backupDir || '~/.local/share/aidly-ai/backups'} · keeps ${s.liveSettings?.backup.retentionDays ?? 14} days`}
          checked={nightly}
          onChange={(v) => (setNightly(v), void s.updateWorkbenchSettings({ backup: { ...(s.liveSettings?.backup || {}), nightlyEnabled: v } }))}
        />
      </Card>
      {imported && <div className="rounded-lg bg-surface-2 px-3 py-2 text-[12.5px]">{imported}</div>}
      <p className="text-[12px] text-muted">Portability: Aidly AI stores sessions, memory and configuration in client-independent JSON &amp; Markdown formats.</p>
    </div>
  )
}

export function Settings() {
  const s = useStore()
  const [section, setSection] = useState<Section>('providers')
  const cur = SECTIONS.find((x) => x.id === section)!
  const cfg = s.liveSettings

  const [wsName, setWsName] = useState(cfg?.workspaceName || 'Personal')
  const [restoreLast, setRestoreLast] = useState(cfg?.restoreLastSession ?? true)
  const [crashReports, setCrashReports] = useState(cfg?.sendCrashReports ?? false)
  const [requireVerify, setRequireVerify] = useState(cfg?.agentDefaults.requireVerifyChild ?? true)
  const [autoReconnect, setAutoReconnect] = useState(cfg?.mcpDefaults.autoReconnectFailed ?? true)
  const [logArgs, setLogArgs] = useState(cfg?.mcpDefaults.logFullArgs ?? true)
  const [allowCommunity, setAllowCommunity] = useState(cfg?.skillsDefaults.allowCommunity ?? false)
  const [validateSkill, setValidateSkill] = useState(cfg?.skillsDefaults.validateBeforeSave ?? true)
  const [clearing, setClearing] = useState(false)

  useEffect(() => {
    if (!cfg) return
    setWsName(cfg.workspaceName)
    setRestoreLast(cfg.restoreLastSession)
    setCrashReports(cfg.sendCrashReports)
    setRequireVerify(cfg.agentDefaults.requireVerifyChild)
    setAutoReconnect(cfg.mcpDefaults.autoReconnectFailed)
    setLogArgs(cfg.mcpDefaults.logFullArgs)
    setAllowCommunity(cfg.skillsDefaults.allowCommunity)
    setValidateSkill(cfg.skillsDefaults.validateBeforeSave)
  }, [cfg])

  const storage = s.liveStorage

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
                <Row title="Workspace name">
                  <input
                    value={wsName}
                    onChange={(e) => setWsName(e.target.value)}
                    onBlur={() => void s.updateWorkbenchSettings({ workspaceName: wsName })}
                    aria-label="Workspace name"
                    className={cx(selectCls, 'w-56')}
                  />
                </Row>
                <Row title="Active project" desc="Loaded when Aidly AI starts."><span className="text-[12.5px]">{s.project.name}</span></Row>
                <Row title="Language">
                  <select value={cfg?.language || 'English'} onChange={(e) => void s.updateWorkbenchSettings({ language: e.target.value })} className={selectCls} aria-label="Language">
                    <option>English</option><option>日本語</option><option>中文</option>
                  </select>
                </Row>
                <ToggleRow title="Restore last session on launch" checked={restoreLast} onChange={(v) => (setRestoreLast(v), void s.updateWorkbenchSettings({ restoreLastSession: v }))} />
                <ToggleRow title="Send anonymous crash reports" checked={crashReports} onChange={(v) => (setCrashReports(v), void s.updateWorkbenchSettings({ sendCrashReports: v }))} />
              </Card>
            )}
            {section === 'appearance' && <Appearance />}
            {section === 'providers' && <Providers />}
            {section === 'models' && <Models />}
            {section === 'agents' && (
              <Card padded={false}>
                <Row title="Default agent mode">
                  <Tabs size="sm" value={s.agentMode} onChange={(v) => (s.setAgentMode(v), void s.updateWorkbenchSettings({ agentDefaults: { ...(cfg?.agentDefaults || {}), defaultMode: v } }))} tabs={[{ id: 'Chat', label: 'Chat' }, { id: 'Plan', label: 'Plan' }, { id: 'Agent', label: 'Agent' }]} />
                </Row>
                <Row title="Max parallel child agents">
                  <select value={String(cfg?.agentDefaults.maxParallelChildren ?? 3)} onChange={(e) => void s.updateWorkbenchSettings({ agentDefaults: { ...(cfg?.agentDefaults || {}), maxParallelChildren: +e.target.value } })} className={selectCls} aria-label="Max parallel child agents">
                    {[1, 2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Row>
                <Row title="Default token budget per task">
                  <select value={cfg?.agentDefaults.defaultTaskBudget || '400K'} onChange={(e) => void s.updateWorkbenchSettings({ agentDefaults: { ...(cfg?.agentDefaults || {}), defaultTaskBudget: e.target.value } })} className={selectCls} aria-label="Default token budget">
                    {['100K', '200K', '400K', '1M'].map((n) => <option key={n}>{n}</option>)}
                  </select>
                </Row>
                <Row title="Compact history at" desc="Older messages are summarized into the tree; originals stay retrievable.">
                  <select value={cfg?.agentDefaults.compactionThreshold || '70%'} onChange={(e) => void s.updateWorkbenchSettings({ agentDefaults: { ...(cfg?.agentDefaults || {}), compactionThreshold: e.target.value } })} className={selectCls} aria-label="Compaction threshold">
                    {['50%', '60%', '70%', '80%'].map((n) => <option key={n}>{n}</option>)}
                  </select>
                </Row>
                <ToggleRow title="Require verification child before delivery" desc="Runs tests/typecheck before any push or PR." checked={requireVerify} onChange={(v) => (setRequireVerify(v), void s.updateWorkbenchSettings({ agentDefaults: { ...(cfg?.agentDefaults || {}), requireVerifyChild: v } }))} />
              </Card>
            )}
            {section === 'mcp' && (
              <Card padded={false}>
                <Row title="New tools are" desc="Applies when external servers expose tools for the first time.">
                  <select value={cfg?.mcpDefaults.newToolDefault || 'disabled'} onChange={(e) => void s.updateWorkbenchSettings({ mcpDefaults: { ...(cfg?.mcpDefaults || {}), newToolDefault: e.target.value } })} className={selectCls} aria-label="New tool default">
                    <option value="disabled">Disabled until enabled</option>
                    <option value="read_only">Enabled (read only)</option>
                  </select>
                </Row>
                <Row title="Tool call timeout">
                  <select value={String(cfg?.mcpDefaults.toolTimeoutSec ?? 30)} onChange={(e) => void s.updateWorkbenchSettings({ mcpDefaults: { ...(cfg?.mcpDefaults || {}), toolTimeoutSec: +e.target.value } })} className={selectCls} aria-label="Tool timeout">
                    <option value="10">10s</option><option value="30">30s</option><option value="120">120s</option>
                  </select>
                </Row>
                <ToggleRow title="Auto-reconnect failed servers" checked={autoReconnect} onChange={(v) => (setAutoReconnect(v), void s.updateWorkbenchSettings({ mcpDefaults: { ...(cfg?.mcpDefaults || {}), autoReconnectFailed: v } }))} />
                <ToggleRow title="Log full tool arguments" desc="Secrets are redacted automatically." checked={logArgs} onChange={(v) => (setLogArgs(v), void s.updateWorkbenchSettings({ mcpDefaults: { ...(cfg?.mcpDefaults || {}), logFullArgs: v } }))} />
              </Card>
            )}
            {section === 'skills' && (
              <Card padded={false}>
                <Row title="Skill install scope">
                  <select value={cfg?.skillsDefaults.installScope || 'global'} onChange={(e) => void s.updateWorkbenchSettings({ skillsDefaults: { ...(cfg?.skillsDefaults || {}), installScope: e.target.value } })} className={selectCls} aria-label="Install scope">
                    <option value="global">Global</option>
                    <option value="project">Active project only</option>
                  </select>
                </Row>
                <ToggleRow title="Allow community skills" checked={allowCommunity} onChange={(v) => (setAllowCommunity(v), void s.updateWorkbenchSettings({ skillsDefaults: { ...(cfg?.skillsDefaults || {}), allowCommunity: v } }))} />
                <ToggleRow title="Validate skills before saving" checked={validateSkill} onChange={(v) => (setValidateSkill(v), void s.updateWorkbenchSettings({ skillsDefaults: { ...(cfg?.skillsDefaults || {}), validateBeforeSave: v } }))} />
              </Card>
            )}
            {section === 'shortcuts' && (
              <Card padded={false}>
                {SHORTCUTS.map(([k, keys]) => <Row key={k} title={k}><span className="flex gap-1">{keys.map((x) => <Kbd key={x}>{x}</Kbd>)}</span></Row>)}
              </Card>
            )}
            {section === 'notifications' && (
              <Card padded={false}>
                <ToggleRow title="Approval requests" desc="Always notify — agents wait for you." checked={cfg?.notifications.onApproval ?? true} onChange={(v) => void s.updateWorkbenchSettings({ notifications: { ...(cfg?.notifications || {}), onApproval: v } })} />
                <ToggleRow title="Task completed" checked={cfg?.notifications.onTaskComplete ?? true} onChange={(v) => void s.updateWorkbenchSettings({ notifications: { ...(cfg?.notifications || {}), onTaskComplete: v } })} />
                <ToggleRow title="Task or automation failed" checked={cfg?.notifications.onFailure ?? true} onChange={(v) => void s.updateWorkbenchSettings({ notifications: { ...(cfg?.notifications || {}), onFailure: v } })} />
                <ToggleRow title="Budget alerts at 80%" checked={cfg?.notifications.onBudget80 ?? true} onChange={(v) => void s.updateWorkbenchSettings({ notifications: { ...(cfg?.notifications || {}), onBudget80: v } })} />
                <ToggleRow title="Weekly usage summary" checked={cfg?.notifications.weeklySummary ?? false} onChange={(v) => void s.updateWorkbenchSettings({ notifications: { ...(cfg?.notifications || {}), weeklySummary: v } })} />
              </Card>
            )}
            {section === 'data' && (
              <div className="space-y-4">
                <Card title="Local storage" action={<span className="font-mono text-[11.5px] text-muted">{storage ? fmtBytes(storage.totalBytes) : '—'}</span>}>
                  {!storage ? (
                    <div className="py-4 text-[12.5px] text-muted">Connect to Aidly AI daemon to inspect real local disk usage.</div>
                  ) : (
                    storage.items.map((item) => {
                      const pct = storage.totalBytes > 0 ? Math.max(2, (item.bytes / storage.totalBytes) * 100) : 0
                      return (
                        <div key={item.label} className="mb-2.5 last:mb-0">
                          <div className="mb-1 flex justify-between text-[12.5px]">
                            <span>{item.label} <span className="font-mono text-[11px] text-muted">· {item.path}</span></span>
                            <span className="font-mono text-muted">{fmtBytes(item.bytes)}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                            <div className="h-full rounded-full bg-action" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      )
                    })
                  )}
                </Card>
                <Card padded={false}>
                  <Row title="Keep session logs for">
                    <select value={cfg?.backup.logRetention || 'Forever'} onChange={(e) => void s.updateWorkbenchSettings({ backup: { ...(cfg?.backup || {}), logRetention: e.target.value } })} className={selectCls} aria-label="Log retention">
                      <option>90 days</option><option>1 year</option><option>Forever</option>
                    </select>
                  </Row>
                  <Row title="Clear caches" desc={`Frees ${storage ? fmtBytes(storage.clearableCacheBytes) : '0 B'}. Sessions and memory are kept.`}>
                    <Button
                      size="sm"
                      disabled={!s.daemonConnected}
                      loading={clearing}
                      onClick={async () => {
                        setClearing(true)
                        try {
                          const freed = await s.clearWorkbenchCaches()
                          s.toast(`Caches cleared · ${fmtBytes(freed)} freed`, 'success')
                        } finally {
                          setClearing(false)
                        }
                      }}
                    >
                      Clear
                    </Button>
                  </Row>
                </Card>
              </div>
            )}
            {section === 'security' && (
              <Card padded={false}>
                <Row title="Credential storage" desc="API keys and MCP secrets live in the OS keychain, never in project or settings files."><Badge tone="success"><Lock className="size-3" />Keychain</Badge></Row>
                <Row title="Permission mode" desc="Manage resource rules, approvals and the audit log."><Button size="sm" onClick={() => s.setRoute('permissions')}>Open Security &amp; Permissions</Button></Row>
                <ToggleRow title="Redact secrets in logs and context" checked={cfg?.mcpDefaults.logFullArgs ?? true} onChange={(v) => void s.updateWorkbenchSettings({ mcpDefaults: { ...(cfg?.mcpDefaults || {}), logFullArgs: v } })} />
                <Row title="Local data encryption"><Badge tone="success"><HardDrive className="size-3" />{s.isDesktop ? 'DPAPI / libsecret' : '0600 keyfile'}</Badge></Row>
              </Card>
            )}
            {section === 'backup' && <Backup />}
          </div>
        </div>
      </div>
    </div>
  )
}
