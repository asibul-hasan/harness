import { useEffect, useState } from 'react'
import { AlertCircle, Check, ChevronRight, Play, Plug, Plus, RefreshCw, Server, Trash2, Wrench, X } from 'lucide-react'
import { api, type LiveMcpServer, type LiveMcpTool, type PermLevel } from '../lib/api'
import { useStore } from '../store'
import { Badge, Button, Card, cx, IconButton, Modal, SectionLabel, Switch } from '../ui'

type STab = 'overview' | 'tools' | 'config' | 'permissions' | 'history' | 'logs'

const dot = (st: string) => (st === 'connected' ? 'bg-success' : st === 'error' ? 'bg-danger' : 'bg-muted')

function schemaFor(t: LiveMcpTool) {
  if (t.inputSchema) return t.inputSchema
  const props = Object.fromEntries(
    Object.entries(t.args).map(([k, v]) => [k, { type: typeof v === 'number' ? 'integer' : 'string' }])
  )
  return { type: 'object', required: Object.keys(t.args).slice(0, 2), properties: props }
}

function ToolInspector({ srv, t, onClose }: { srv: LiveMcpServer; t: LiveMcpTool; onClose: () => void }) {
  const s = useStore()
  const [args, setArgs] = useState(JSON.stringify(t.args, null, 2))
  const [res, setRes] = useState<null | { ok: boolean; body: string; ms: number }>(null)
  const [running, setRunning] = useState(false)
  const write = t.perm === 'write'
  const calls = t.calls ?? 0
  const errors = t.errors ?? 0
  const p50 = t.p50Ms ?? 0

  const validateArgs = () => {
    try {
      const parsed = JSON.parse(args) as Record<string, unknown>
      setRes({ ok: true, body: `Valid JSON arguments (${Object.keys(parsed).length} keys).`, ms: 0 })
    } catch {
      setRes({ ok: false, body: 'Invalid JSON arguments — fix syntax before running.', ms: 0 })
    }
  }

  const runLiveTool = async () => {
    let parsed: Record<string, unknown>
    try {
      parsed = JSON.parse(args) as Record<string, unknown>
    } catch {
      setRes({ ok: false, body: 'Invalid JSON arguments — fix syntax before running.', ms: 0 })
      return
    }
    if (!s.daemonConnected) {
      setRes({ ok: true, body: 'Validated JSON offline (connect local daemon to execute live tools).', ms: 0 })
      return
    }
    setRunning(true)
    const startedAt = Date.now()
    try {
      let approvalNeeded = false
      let outputText = ''
      let toolErr = false
      let latencyMs = 0

      await api.streamMcpTool(
        {
          sessionId: s.activeSession?.id || '',
          server: srv.id,
          tool: t.name,
          args: parsed,
          permMode: s.permMode,
          modelId: s.model.id,
        },
        (ev) => {
          s.handleSessionSyncFromStream(ev)
          if (ev.type === 'approval_required') {
            approvalNeeded = true
            s.setApproval(ev.approval)
          } else if (ev.type === 'message_add' && ev.message.kind === 'tool') {
            if (ev.message.call.result) outputText = ev.message.call.result
            toolErr = ev.message.call.status === 'error'
            latencyMs = ev.message.call.ms ?? latencyMs
          } else if (ev.type === 'message_patch' && ev.call) {
            if (ev.call.result) outputText = ev.call.result
            toolErr = ev.call.status === 'error'
            latencyMs = ev.call.ms ?? latencyMs
          } else if (ev.type === 'error') {
            toolErr = true
            outputText = ev.message
          }
        }
      )

      if (approvalNeeded) {
        setRes({ ok: true, body: 'Execution paused — awaiting Plan-First approval decision.', ms: Date.now() - startedAt })
      } else {
        setRes({
          ok: !toolErr,
          body: outputText || '(no output)',
          ms: latencyMs || Date.now() - startedAt,
        })
      }
      await s.refreshWorkbench()
    } catch (err: any) {
      setRes({ ok: false, body: err?.message || 'Tool execution failed', ms: Date.now() - startedAt })
    } finally {
      setRunning(false)
    }
  }

  return (
    <aside className="flex h-full w-[400px] shrink-0 flex-col border-l border-line bg-sidebar" aria-label="Tool detail">
      <div className="flex h-12 items-center gap-2 border-b border-line px-4">
        <Wrench className="size-4 text-muted" />
        <span className="font-mono text-[13px] font-medium">{t.name}</span>
        <Badge tone={write ? 'accent' : 'neutral'}>{t.perm}</Badge>
        <div className="flex-1" />
        <IconButton label="Close tool detail" onClick={onClose}><X /></IconButton>
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <p className="text-[13px] text-fg/85">{t.desc}</p>
        <div className="grid grid-cols-3 gap-2">
          {[
            ['Calls', calls.toLocaleString()],
            ['p50 latency', `${p50}ms`],
            ['Errors', String(errors)],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-surface-2 px-2.5 py-2">
              <div className="text-[10.5px] text-muted">{k}</div>
              <div className={cx('font-mono text-[15px] font-semibold', k === 'Errors' && errors > 0 && 'text-danger-fg')}>
                {v}
              </div>
            </div>
          ))}
        </div>
        <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[12px]">
          <dt className="text-muted">Server</dt>
          <dd>{srv.name} <span className="font-mono text-muted">· {srv.transport}</span></dd>
          <dt className="text-muted">Effective rule</dt>
          <dd>{t.permOverride || (write ? 'ask (default write)' : 'allow (default read)')}</dd>
        </dl>
        <div>
          <SectionLabel className="mb-1.5">Input schema</SectionLabel>
          <pre className="max-h-48 overflow-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-[11px] leading-relaxed">
            {JSON.stringify(schemaFor(t), null, 2)}
          </pre>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <div className="flex items-center justify-between">
            <SectionLabel>Test tool</SectionLabel>
            <span className="text-[10.5px] text-muted">{write ? 'Plan-First gated' : 'Runs in project scope'}</span>
          </div>
          <textarea
            value={args}
            onChange={(e) => setArgs(e.target.value)}
            rows={5}
            aria-label="Test arguments"
            className="mt-2 w-full resize-none rounded-lg border border-line bg-bg p-2.5 font-mono text-[11.5px] outline-none focus:border-action"
          />
          <div className="mt-2 flex items-center gap-2">
            <Button size="sm" variant="primary" loading={running} icon={<Play className="size-3" />} onClick={() => void runLiveTool()}>
              Run test
            </Button>
            <Button size="sm" variant="ghost" onClick={validateArgs}>
              Validate JSON
            </Button>
          </div>
          {res && (
            <pre
              className={cx(
                'animate-forge-in mt-2.5 max-h-56 overflow-auto rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap',
                res.ok ? 'border-success/30 bg-success/[0.05]' : 'border-danger/40 bg-danger/[0.06] text-danger-fg'
              )}
            >
              {res.ok && res.ms > 0 && <span className="text-success-fg">✓ {res.ms}ms{'\n'}</span>}
              {res.body}
            </pre>
          )}
        </div>
      </div>
    </aside>
  )
}

function AddServerDialog({ open, onClose, onAdded }: { open: boolean; onClose: () => void; onAdded: (id: string) => void }) {
  const s = useStore()
  const [name, setName] = useState('')
  const [transport, setTransport] = useState<'stdio' | 'http'>('stdio')
  const [command, setCommand] = useState('')
  const [url, setUrl] = useState('')
  const [secretName, setSecretName] = useState('')
  const [secretValue, setSecretValue] = useState('')
  const [testing, setTesting] = useState<'idle' | 'busy' | 'ok' | 'err'>('idle')
  const [testNote, setTestNote] = useState('')
  const [saving, setSaving] = useState(false)

  const close = () => {
    setTesting('idle')
    setTestNote('')
    setSaving(false)
    onClose()
  }

  const buildPayload = () => {
    const k = secretName.trim()
    const v = secretValue
    if (transport === 'stdio') {
      return {
        name: name.trim(),
        transport: 'stdio' as const,
        command: command.trim(),
        ...(k && v ? { env: { [k]: v } } : {}),
      }
    }
    return {
      name: name.trim(),
      transport: 'http' as const,
      url: url.trim(),
      ...(k && v ? { headers: { [k]: v } } : {}),
    }
  }

  const handleTest = async () => {
    setTesting('busy')
    setTestNote('')
    try {
      const res = await s.testMcpServer(buildPayload())
      if (res.ok) {
        setTesting('ok')
        setTestNote(`Connected · ${res.tools.length} tool${res.tools.length === 1 ? '' : 's'} discovered · ${res.latencyMs}ms`)
      } else {
        setTesting('err')
        setTestNote(res.error || 'Connection failed')
      }
    } catch (err: any) {
      setTesting('err')
      setTestNote(err?.message || 'Test failed')
    }
  }

  const handleAdd = async () => {
    setSaving(true)
    try {
      const updated = await s.addMcpServer(buildPayload())
      const added = updated.find((x) => x.name.toLowerCase() === name.trim().toLowerCase()) || updated[updated.length - 1]
      s.toast(`${name.trim()} added · restart or toggle tools anytime`, 'success')
      setName('')
      setCommand('')
      setUrl('')
      setSecretName('')
      setSecretValue('')
      close()
      if (added) onAdded(added.id)
    } catch (err: any) {
      s.toast(err?.message || 'Failed adding server', 'danger')
      setSaving(false)
    }
  }

  const targetValid = transport === 'stdio' ? Boolean(command.trim()) : Boolean(url.trim())

  return (
    <Modal open={open} onClose={close} width={520} label="Add MCP server">
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-[15px] font-semibold">Add MCP server</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Connect a real stdio process or Streamable HTTP/SSE endpoint. Secrets are encrypted/masked.</p>
      </div>
      <div className="space-y-3.5 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. GitHub, Filesystem Extra" className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-none focus:border-action" />
        </label>
        <div>
          <span className="mb-1 block text-[12px] font-medium text-muted">Transport</span>
          <div className="grid grid-cols-2 gap-2">
            {(['stdio', 'http'] as const).map((t) => (
              <button key={t} onClick={() => (setTransport(t), setTesting('idle'))} className={cx('rounded-lg border px-3 py-2 text-left', transport === t ? 'border-action bg-action/[0.06]' : 'border-line hover:bg-hover')}>
                <div className="font-mono text-[13px]">{t}</div>
                <div className="text-[11px] text-muted">{t === 'stdio' ? 'Local process' : 'Streamable HTTP / SSE endpoint'}</div>
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">{transport === 'stdio' ? 'Command' : 'Endpoint URL'}</span>
          {transport === 'stdio' ? (
            <input value={command} onChange={(e) => (setCommand(e.target.value), setTesting('idle'))} placeholder="node /path/to/server.js --flag" className="h-9 w-full rounded-lg border border-line bg-bg px-3 font-mono text-[12.5px] outline-none focus:border-action" />
          ) : (
            <input value={url} onChange={(e) => (setUrl(e.target.value), setTesting('idle'))} placeholder="http://127.0.0.1:8080/mcp" className="h-9 w-full rounded-lg border border-line bg-bg px-3 font-mono text-[12.5px] outline-none focus:border-action" />
          )}
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">{transport === 'stdio' ? 'Env var (optional)' : 'Header name (optional)'}</span>
            <input value={secretName} onChange={(e) => setSecretName(e.target.value)} placeholder={transport === 'stdio' ? 'API_TOKEN' : 'Authorization'} className="h-9 w-full rounded-lg border border-line bg-bg px-3 font-mono text-[12px] outline-none focus:border-action" />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-muted">Secret value</span>
            <input type="password" value={secretValue} onChange={(e) => setSecretValue(e.target.value)} placeholder="Stored encrypted/masked" className="h-9 w-full rounded-lg border border-line bg-bg px-3 font-mono text-[12px] outline-none focus:border-action" />
          </label>
        </div>
        {testing === 'ok' && <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-[12.5px] text-success-fg"><Check className="size-4" />{testNote}</div>}
        {testing === 'err' && <div className="flex items-center gap-2 rounded-lg bg-danger/10 px-3 py-2 text-[12.5px] text-danger-fg"><AlertCircle className="size-4" />{testNote}</div>}
      </div>
      <div className="flex justify-between border-t border-line px-5 py-3.5">
        <Button variant="secondary" disabled={!targetValid || !s.daemonConnected} loading={testing === 'busy'} onClick={() => void handleTest()}>
          Test connection
        </Button>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={!name.trim() || !targetValid || !s.daemonConnected} loading={saving} onClick={() => void handleAdd()}>
            Add server
          </Button>
        </div>
      </div>
    </Modal>
  )
}

export function Mcp() {
  const s = useStore()
  const servers = s.liveMcpServers
  const [sel, setSel] = useState(servers[0]?.id ?? '')
  const [tab, setTab] = useState<STab>('tools')
  const [tool, setTool] = useState<LiveMcpTool | null>(null)
  const [add, setAdd] = useState(false)
  const [reconnecting, setReconnecting] = useState(false)

  useEffect(() => {
    if (servers.length > 0 && !servers.some((x) => x.id === sel)) {
      setSel(servers[0].id)
    }
  }, [servers, sel])

  const srv = servers.find((x) => x.id === sel) ?? servers[0]
  const totalTools = servers.reduce((a, b) => a + b.tools.length, 0)
  const totalCalls = servers.reduce((a, b) => a + b.tools.reduce((ta, t) => ta + (t.calls ?? 0), 0), 0)
  const isOn = (t: LiveMcpTool) => t.enabled ?? true

  return (
    <div className="flex h-full">
      <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
        <div className="px-8 pt-7">
          <div className="flex items-end justify-between">
            <div>
              <h1 className="text-[24px] font-semibold tracking-tight">MCP Center</h1>
              <p className="mt-0.5 text-[13.5px] text-muted">Servers, tools and the permissions agents use to reach them.</p>
            </div>
            <Button variant="accent" icon={<Plus className="size-4" />} onClick={() => setAdd(true)}>Add server</Button>
          </div>
          <div className="mt-5 grid grid-cols-5 gap-3">
            {[
              ['Connected', servers.filter((x) => x.status === 'connected').length, 'bg-success'],
              ['Disconnected', servers.filter((x) => x.status === 'disconnected').length, 'bg-muted'],
              ['Errors', servers.filter((x) => x.status === 'error').length, 'bg-danger'],
              ['Available tools', totalTools, 'bg-action'],
              ['Recorded calls', totalCalls.toLocaleString(), 'bg-accent'],
            ].map(([k, v, c]) => (
              <div key={k as string} className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
                <div className="flex items-center gap-1.5 text-[12px] text-muted"><span className={cx('size-1.5 rounded-full', c as string)} />{k}</div>
                <div className="mt-1 font-mono text-[22px] font-semibold">{v}</div>
              </div>
            ))}
          </div>
        </div>

        {!srv ? (
          <div className="p-8">
            <Card>
              <div className="py-10 text-center text-[13px] text-muted">No MCP servers connected yet.</div>
            </Card>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-[260px_1fr] gap-4 px-8 pt-4 pb-8">
            <div className="space-y-1">
              <SectionLabel className="mb-1.5 px-1">Servers</SectionLabel>
              {servers.map((x) => (
                <button key={x.id} onClick={() => (setSel(x.id), setTool(null), setTab(x.tools.length ? 'tools' : 'overview'))} className={cx('flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors', srv.id === x.id ? 'border-line bg-surface shadow-card' : 'border-transparent hover:bg-hover')}>
                  <Server className="size-4 text-muted" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium">{x.name}</div>
                    <div className="font-mono text-[10.5px] text-muted">{x.transport} · {x.status === 'connected' ? `${x.tools.length} tools · ${x.latency}ms` : x.status}</div>
                  </div>
                  <span className={cx('size-2 rounded-full', dot(x.status))} />
                </button>
              ))}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <h2 className="text-[17px] font-semibold">{srv.name}</h2>
                <Badge tone={srv.status === 'connected' ? 'success' : srv.status === 'error' ? 'danger' : 'neutral'}>{srv.status}</Badge>
                {srv.builtIn && <Badge>built-in</Badge>}
                <div className="flex-1" />
                {!srv.builtIn && s.daemonConnected && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Trash2 className="size-3.5" />}
                    onClick={async () => {
                      await s.removeMcpServer(srv.id)
                      s.toast(`Removed ${srv.name}`, 'neutral')
                    }}
                  >
                    Remove
                  </Button>
                )}
                <Button
                  size="sm"
                  loading={reconnecting}
                  icon={<RefreshCw className="size-3.5" />}
                  onClick={async () => {
                    setReconnecting(true)
                    try {
                      await s.reconnectMcpServer(srv.id)
                      s.toast(`${srv.name}: reconnected`, 'success')
                    } catch (err: any) {
                      s.toast(err?.message || 'Reconnect failed', 'danger')
                    } finally {
                      setReconnecting(false)
                    }
                  }}
                >
                  {srv.status === 'connected' ? 'Restart' : 'Reconnect'}
                </Button>
              </div>
              {srv.note && (
                <div className={cx('mt-3 flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px]', srv.status === 'error' ? 'border-danger/40 bg-danger/[0.06]' : 'border-line bg-surface-2')}>
                  {srv.status === 'error' ? <AlertCircle className="mt-0.5 size-4 text-danger-fg" /> : <Check className="mt-0.5 size-4 text-success-fg" />}
                  <div className="text-muted">{srv.note}</div>
                </div>
              )}
              <div className="mt-3 border-b border-line">
                <div role="tablist" className="flex gap-1">
                  {(['overview', 'tools', 'config', 'permissions', 'history', 'logs'] as STab[]).map((t) => (
                    <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={cx('relative h-9 px-3 text-[12.5px] font-medium capitalize', tab === t ? 'text-fg' : 'text-muted hover:text-fg')}>
                      {t === 'config' ? 'Configuration' : t === 'history' ? 'Execution history' : t}
                      {tab === t && <span className="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-accent" />}
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-4">
                {tab === 'overview' && (
                  <div className="grid grid-cols-2 gap-4">
                    <Card title="Connection">
                      <dl className="grid grid-cols-[100px_1fr] gap-y-1.5 text-[12.5px]">
                        <dt className="text-muted">Transport</dt><dd className="font-mono">{srv.transport}</dd>
                        <dt className="text-muted">Latency</dt><dd className="font-mono">{srv.latency ? srv.latency + 'ms' : '—'}</dd>
                        <dt className="text-muted">Protocol</dt><dd className="font-mono">{srv.protocolVersion || '2025-06-18'}</dd>
                        <dt className="text-muted">Uptime</dt><dd className="font-mono">{srv.uptimeMs ? `${Math.max(1, Math.round(srv.uptimeMs / 1000))}s` : '—'}</dd>
                      </dl>
                    </Card>
                    <Card title="Project scope">
                      {s.projects.length === 0 ? (
                        <div className="text-[12.5px] text-muted">Active project scope applies.</div>
                      ) : (
                        s.projects.map((p) => (
                          <div key={p.id} className="flex items-center justify-between py-1 text-[12.5px]"><span>{p.name}</span><Badge tone={p.id === s.project.id ? 'success' : 'neutral'}>{p.id === s.project.id ? 'active' : 'isolated'}</Badge></div>
                        ))
                      )}
                    </Card>
                  </div>
                )}
                {tab === 'tools' && (
                  srv.tools.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-line py-12 text-center">
                      <Plug className="mx-auto size-5 text-muted" />
                      <div className="mt-2 text-[13px] font-medium">No tools available</div>
                      <div className="text-[12px] text-muted">Tools appear once the server connects.</div>
                    </div>
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-line bg-surface">
                      {srv.tools.map((t) => (
                        <div key={t.name} className={cx('flex items-center gap-3 border-b border-line px-4 py-3 last:border-0', tool?.name === t.name && 'bg-surface-2')}>
                          <Switch
                            checked={isOn(t)}
                            onChange={(v) => void s.updateMcpToolPref(srv.id, t.name, { enabled: v })}
                            label={`Enable ${t.name}`}
                          />
                          <button onClick={() => setTool(t)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                            <div className="min-w-0 flex-1">
                              <div className={cx('font-mono text-[12.5px] font-medium', !isOn(t) && 'text-muted')}>{t.name}</div>
                              <div className="truncate text-[12px] text-muted">{t.desc}</div>
                            </div>
                            <Badge tone={t.perm === 'write' ? 'accent' : 'neutral'}>{t.permOverride || t.perm}</Badge>
                            <span className="w-14 text-right font-mono text-[11px] text-muted">{t.p50Ms ? `${t.p50Ms}ms` : '—'}</span>
                            <span className={cx('w-14 text-right font-mono text-[11px]', (t.errors ?? 0) > 0 ? 'text-danger-fg' : 'text-muted')}>{t.errors ?? 0} err</span>
                            <ChevronRight className="size-3.5 text-muted" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )
                )}
                {tab === 'config' && (
                  <Card title={<span className="font-mono text-[12.5px]">mcp-servers.json · {srv.id}</span>} action={<Badge>secrets masked</Badge>}>
                    <pre className="font-mono text-[12px] leading-relaxed whitespace-pre-wrap">
                      {JSON.stringify(
                        srv.transport === 'stdio'
                          ? {
                              id: srv.id,
                              command: srv.command || 'stdio',
                              ...(srv.args?.length ? { args: srv.args } : {}),
                              ...(srv.envKeys?.length ? { env: Object.fromEntries(srv.envKeys.map((k) => [k, '••••••••'])) } : {}),
                            }
                          : {
                              id: srv.id,
                              url: srv.url,
                              ...(srv.headerKeys?.length ? { headers: Object.fromEntries(srv.headerKeys.map((k) => [k, '••••••••'])) } : {}),
                            },
                        null,
                        2
                      )}
                    </pre>
                  </Card>
                )}
                {tab === 'permissions' && (
                  <Card padded={false}>
                    {srv.tools.map((t) => (
                      <div key={t.name} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[12.5px] last:border-0">
                        <span className="flex-1 font-mono">{t.name}</span>
                        <select
                          value={t.permOverride || (t.perm === 'write' ? 'ask' : 'allow')}
                          onChange={(e) => {
                            const val = e.target.value as PermLevel
                            void s.updateMcpToolPref(srv.id, t.name, { permOverride: val })
                            s.toast(`${t.name}: set to ${val}`, 'success')
                          }}
                          aria-label={`${t.name} permission`}
                          className="h-7 rounded-md border border-line bg-bg px-2 text-[12px]"
                        >
                          <option value="allow">Allow in scope</option>
                          <option value="ask">Ask every time</option>
                          <option value="deny">Deny</option>
                        </select>
                      </div>
                    ))}
                    {srv.tools.length === 0 && <div className="py-8 text-center text-[12.5px] text-muted">No tools to configure.</div>}
                  </Card>
                )}
                {tab === 'history' && (
                  <Card padded={false}>
                    {(srv.history || []).length === 0 ? (
                      <div className="py-8 text-center text-[12.5px] text-muted">No MCP executions recorded for {srv.name} yet.</div>
                    ) : (
                      (srv.history || []).map((h, i) => (
                        <div key={`${h.ts}-${h.tool}-${i}`} className={cx('flex items-center gap-4 border-b border-line px-4 py-2 font-mono text-[11.5px] last:border-0', h.status === 'error' ? 'text-danger-fg' : h.status === 'denied' ? 'text-accent-fg' : '')}>
                          <span className="text-muted">{h.ts}</span>
                          <span className="flex-1">{h.tool}</span>
                          <span>{h.status}</span>
                          <span className="text-muted">{h.ms}ms</span>
                          <span className="text-muted">{h.actor}</span>
                        </div>
                      ))
                    )}
                  </Card>
                )}
                {tab === 'logs' && (
                  <pre className="max-h-80 overflow-auto rounded-xl border border-line bg-bg p-3.5 font-mono text-[11px] leading-[1.7] text-muted">
                    {(srv.logs && srv.logs.length > 0 ? srv.logs : [`[info] server=${srv.id} status=${srv.status} tools=${srv.tools.length}`]).join('\n')}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
      {tool && srv && <ToolInspector key={srv.id + ':' + tool.name} srv={srv} t={tool} onClose={() => setTool(null)} />}
      <AddServerDialog open={add} onClose={() => setAdd(false)} onAdded={(id) => (setSel(id), setTab('tools'))} />
    </div>
  )
}
