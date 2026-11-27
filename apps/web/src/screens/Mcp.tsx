import { useState } from 'react'
import { AlertCircle, Check, ChevronRight, Play, Plug, Plus, RefreshCw, Server, Wrench, X } from 'lucide-react'
import { MCP_SERVERS } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, IconButton, Modal, SectionLabel, Switch } from '../ui'

type Srv = (typeof MCP_SERVERS)[number]
type Tool = Srv['tools'][number]
type STab = 'overview' | 'tools' | 'config' | 'permissions' | 'history' | 'logs'

const STATS: Record<string, { calls: number; errors: number; p50: number }> = {
  read_file: { calls: 1_284, errors: 2, p50: 6 },
  write_file: { calls: 312, errors: 4, p50: 9 },
  search_issues: { calls: 211, errors: 3, p50: 182 },
  get_pull_request: { calls: 96, errors: 0, p50: 240 },
  create_pull_request: { calls: 14, errors: 1, p50: 610 },
  query: { calls: 402, errors: 11, p50: 41 },
}

const dot = (st: string) => (st === 'connected' ? 'bg-success' : st === 'error' ? 'bg-danger' : 'bg-muted')

function schemaFor(t: Tool) {
  const props = Object.fromEntries(Object.entries(t.args).map(([k, v]) => [k, { type: typeof v === 'number' ? 'integer' : 'string' }]))
  return { type: 'object', required: Object.keys(t.args).slice(0, 2), properties: props }
}

function ToolInspector({ srv, t, onClose }: { srv: Srv; t: Tool; onClose: () => void }) {
  const [args, setArgs] = useState(JSON.stringify(t.args, null, 2))
  const [res, setRes] = useState<null | { ok: boolean; body: string; ms: number }>(null)
  const [running, setRunning] = useState(false)
  const st = STATS[t.name] ?? { calls: 0, errors: 0, p50: 0 }
  const write = t.perm === 'write'

  const test = () => {
    let ok = true
    try { JSON.parse(args) } catch { ok = false }
    setRunning(true)
    setTimeout(() => {
      setRunning(false)
      setRes(!ok ? { ok: false, body: 'Invalid JSON arguments — fix the input before testing.', ms: 0 }
        : write ? { ok: true, body: '// dry-run: write tools are validated, not executed\n{ "valid": true, "wouldAffect": 1 }', ms: 12 }
        : { ok: true, body: t.name === 'query' ? '[{ "count": 37 }]' : '{ "items": 2, "truncated": false }', ms: st.p50 })
    }, 600)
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
          {[['Calls', st.calls.toLocaleString()], ['p50 latency', st.p50 + 'ms'], ['Errors', String(st.errors)]].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-surface-2 px-2.5 py-2"><div className="text-[10.5px] text-muted">{k}</div><div className={cx('font-mono text-[15px] font-semibold', k === 'Errors' && st.errors > 5 && 'text-danger-fg')}>{v}</div></div>
          ))}
        </div>
        <dl className="grid grid-cols-[110px_1fr] gap-y-1.5 text-[12px]">
          <dt className="text-muted">Server</dt><dd>{srv.name} <span className="font-mono text-muted">· {srv.transport}</span></dd>
          <dt className="text-muted">Permission</dt><dd>{write ? 'Write · asks every time' : 'Read · auto-approved in scope'}</dd>
          <dt className="text-muted">Last execution</dt><dd>4 min ago · ok</dd>
        </dl>
        <div>
          <SectionLabel className="mb-1.5">Input schema</SectionLabel>
          <pre className="rounded-lg border border-line bg-bg p-2.5 font-mono text-[11px] leading-relaxed">{JSON.stringify(schemaFor(t), null, 2)}</pre>
        </div>
        <div>
          <SectionLabel className="mb-1.5">Output schema</SectionLabel>
          <pre className="rounded-lg border border-line bg-bg p-2.5 font-mono text-[11px] leading-relaxed">{JSON.stringify({ type: 'object', properties: { content: { type: 'array' }, isError: { type: 'boolean' } } }, null, 2)}</pre>
        </div>
        <div className="rounded-xl border border-line bg-surface p-3">
          <div className="flex items-center justify-between">
            <SectionLabel>Test tool</SectionLabel>
            <span className="text-[10.5px] text-muted">{write ? 'Dry-run only' : 'Runs in active project scope'}</span>
          </div>
          <textarea value={args} onChange={(e) => setArgs(e.target.value)} rows={5} aria-label="Test arguments" className="mt-2 w-full resize-none rounded-lg border border-line bg-bg p-2.5 font-mono text-[11.5px] outline-none focus:border-action" />
          <div className="mt-2 flex items-center gap-2">
            <Button size="sm" variant="primary" loading={running} icon={<Play className="size-3" />} onClick={test}>Run test</Button>
            <span className="text-[11px] text-muted">Testing never grants new permissions.</span>
          </div>
          {res && (
            <pre className={cx('animate-forge-in mt-2.5 rounded-lg border p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap', res.ok ? 'border-success/30 bg-success/[0.05]' : 'border-danger/40 bg-danger/[0.06] text-danger-fg')}>
              {res.ok && <span className="text-success-fg">✓ {res.ms}ms{'\n'}</span>}{res.body}
            </pre>
          )}
        </div>
      </div>
    </aside>
  )
}

function AddServerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useStore()
  const [transport, setTransport] = useState<'stdio' | 'http'>('stdio')
  const [testing, setTesting] = useState<'idle' | 'busy' | 'ok'>('idle')
  const close = () => (setTesting('idle'), onClose())
  return (
    <Modal open={open} onClose={close} width={520} label="Add MCP server">
      <div className="border-b border-line px-5 py-4">
        <h2 className="text-[15px] font-semibold">Add MCP server</h2>
        <p className="mt-0.5 text-[12.5px] text-muted">Tools are disabled until you enable them per project.</p>
      </div>
      <div className="space-y-3.5 px-5 py-4">
        <label className="block"><span className="mb-1 block text-[12px] font-medium text-muted">Name</span><input defaultValue="Sentry" className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-none focus:border-action" /></label>
        <div>
          <span className="mb-1 block text-[12px] font-medium text-muted">Transport</span>
          <div className="grid grid-cols-2 gap-2">
            {(['stdio', 'http'] as const).map((t) => (
              <button key={t} onClick={() => setTransport(t)} className={cx('rounded-lg border px-3 py-2 text-left', transport === t ? 'border-action bg-action/[0.06]' : 'border-line hover:bg-hover')}>
                <div className="font-mono text-[13px]">{t}</div>
                <div className="text-[11px] text-muted">{t === 'stdio' ? 'Local process' : 'Streamable HTTP endpoint'}</div>
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">{transport === 'stdio' ? 'Command' : 'URL'}</span>
          <input key={transport} defaultValue={transport === 'stdio' ? 'npx -y @sentry/mcp-server' : 'https://mcp.sentry.dev/mcp'} className="h-9 w-full rounded-lg border border-line bg-bg px-3 font-mono text-[12.5px] outline-none focus:border-action" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[12px] font-medium text-muted">Credential</span>
          <div className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 text-[12.5px] text-muted">keychain://forge/sentry-token <Badge tone="success">stored securely</Badge></div>
        </label>
        {testing === 'ok' && <div className="flex items-center gap-2 rounded-lg bg-success/10 px-3 py-2 text-[12.5px] text-success-fg"><Check className="size-4" />Connected · 7 tools discovered · 210ms</div>}
      </div>
      <div className="flex justify-between border-t border-line px-5 py-3.5">
        <Button variant="secondary" loading={testing === 'busy'} onClick={() => (setTesting('busy'), setTimeout(() => setTesting('ok'), 900))}>Test connection</Button>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={close}>Cancel</Button>
          <Button variant="primary" disabled={testing !== 'ok'} onClick={() => (s.toast('Sentry server added · tools disabled by default', 'success'), close())}>Add server</Button>
        </div>
      </div>
    </Modal>
  )
}

export function Mcp() {
  const s = useStore()
  const [sel, setSel] = useState(MCP_SERVERS[0].id)
  const [tab, setTab] = useState<STab>('tools')
  const [tool, setTool] = useState<Tool | null>(null)
  const [enabled, setEnabled] = useState<Record<string, boolean>>({ create_pull_request: false, write_file: true })
  const [add, setAdd] = useState(false)
  const srv = MCP_SERVERS.find((x) => x.id === sel)!
  const totalTools = MCP_SERVERS.reduce((a, b) => a + b.tools.length, 0)
  const isOn = (t: Tool) => enabled[t.name] ?? true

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
              ['Connected', MCP_SERVERS.filter((x) => x.status === 'connected').length, 'bg-success'],
              ['Disconnected', MCP_SERVERS.filter((x) => x.status === 'disconnected').length, 'bg-muted'],
              ['Errors', MCP_SERVERS.filter((x) => x.status === 'error').length, 'bg-danger'],
              ['Available tools', totalTools, 'bg-action'],
              ['Calls · 7 days', '2,319', 'bg-accent'],
            ].map(([k, v, c]) => (
              <div key={k as string} className="rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
                <div className="flex items-center gap-1.5 text-[12px] text-muted"><span className={cx('size-1.5 rounded-full', c as string)} />{k}</div>
                <div className="mt-1 font-mono text-[22px] font-semibold">{v}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-[260px_1fr] gap-4 px-8 pt-4 pb-8">
          <div className="space-y-1">
            <SectionLabel className="mb-1.5 px-1">Servers</SectionLabel>
            {MCP_SERVERS.map((x) => (
              <button key={x.id} onClick={() => (setSel(x.id), setTool(null), setTab(x.tools.length ? 'tools' : 'overview'))} className={cx('flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition-colors', sel === x.id ? 'border-line bg-surface shadow-card' : 'border-transparent hover:bg-hover')}>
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
              <div className="flex-1" />
              <Button size="sm" icon={<RefreshCw className="size-3.5" />} onClick={() => s.toast(`${srv.name}: reconnect requested`)}>{srv.status === 'connected' ? 'Restart' : 'Reconnect'}</Button>
            </div>
            {srv.status === 'error' && (
              <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-danger/40 bg-danger/[0.06] px-3.5 py-3 text-[12.5px]">
                <AlertCircle className="mt-0.5 size-4 text-danger-fg" />
                <div><div className="font-medium text-danger-fg">401 Unauthorized during initialize</div><div className="text-muted">The stored Linear token was revoked. Re-authenticate in Settings → MCP defaults.</div></div>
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
                      <dt className="text-muted">Protocol</dt><dd className="font-mono">2025-06-18</dd>
                      <dt className="text-muted">Uptime</dt><dd>{srv.status === 'connected' ? '6 d 4 h' : '—'}</dd>
                    </dl>
                  </Card>
                  <Card title="Project access">
                    {['PrideERP', 'forge-harness', 'atlas-site'].map((p, i) => (
                      <div key={p} className="flex items-center justify-between py-1 text-[12.5px]"><span>{p}</span><Badge tone={i < 2 || srv.id !== 'postgres' ? 'success' : 'neutral'}>{i < 2 || srv.id !== 'postgres' ? 'allowed' : 'no access'}</Badge></div>
                    ))}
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
                    {srv.tools.map((t) => {
                      const st = STATS[t.name]
                      return (
                        <div key={t.name} className={cx('flex items-center gap-3 border-b border-line px-4 py-3 last:border-0', tool?.name === t.name && 'bg-surface-2')}>
                          <Switch checked={isOn(t)} onChange={(v) => setEnabled({ ...enabled, [t.name]: v })} label={`Enable ${t.name}`} />
                          <button onClick={() => setTool(t)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                            <div className="min-w-0 flex-1">
                              <div className={cx('font-mono text-[12.5px] font-medium', !isOn(t) && 'text-muted')}>{t.name}</div>
                              <div className="truncate text-[12px] text-muted">{t.desc}</div>
                            </div>
                            <Badge tone={t.perm === 'write' ? 'accent' : 'neutral'}>{t.perm}</Badge>
                            <span className="w-16 text-right font-mono text-[11px] text-muted">{st?.p50}ms</span>
                            <span className={cx('w-14 text-right font-mono text-[11px]', st && st.errors > 5 ? 'text-danger-fg' : 'text-muted')}>{st?.errors} err</span>
                            <ChevronRight className="size-3.5 text-muted" />
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )
              )}
              {tab === 'config' && (
                <Card title={<span className="font-mono text-[12.5px]">mcp.json · {srv.id}</span>} action={<Badge>secrets masked</Badge>}>
                  <pre className="font-mono text-[12px] leading-relaxed">{JSON.stringify(srv.transport === 'stdio' ? { command: 'npx', args: ['-y', `@modelcontextprotocol/server-${srv.id}`], env: { TOKEN: '••••••••••••' } } : { url: `https://${srv.id}.internal/mcp`, headers: { Authorization: 'Bearer ••••••••' } }, null, 2)}</pre>
                </Card>
              )}
              {tab === 'permissions' && (
                <Card padded={false}>
                  {srv.tools.map((t) => (
                    <div key={t.name} className="flex items-center gap-3 border-b border-line px-4 py-2.5 text-[12.5px] last:border-0">
                      <span className="flex-1 font-mono">{t.name}</span>
                      <select defaultValue={t.perm === 'write' ? 'ask' : 'allow'} aria-label={`${t.name} permission`} className="h-7 rounded-md border border-line bg-bg px-2 text-[12px]">
                        <option value="allow">Allow in scope</option><option value="ask">Ask every time</option><option value="deny">Deny</option>
                      </select>
                    </div>
                  ))}
                  {srv.tools.length === 0 && <div className="py-8 text-center text-[12.5px] text-muted">No tools to configure.</div>}
                </Card>
              )}
              {tab === 'history' && (
                <Card padded={false}>
                  {['14:32:04  search_issues  ok   182ms  Orchestrator', '14:12:40  get_pull_request  ok   240ms  You (test)', '13:58:11  create_pull_request  denied  —  Build', '13:40:02  search_issues  error  timeout  Recon'].map((l) => (
                    <div key={l} className={cx('border-b border-line px-4 py-2 font-mono text-[11.5px] last:border-0', l.includes('error') ? 'text-danger-fg' : l.includes('denied') ? 'text-accent-fg' : '')}>{l}</div>
                  ))}
                </Card>
              )}
              {tab === 'logs' && (
                <pre className="max-h-80 overflow-auto rounded-xl border border-line bg-bg p-3.5 font-mono text-[11px] leading-[1.7] text-muted">
                  {`[info] spawn ${srv.transport} server pid=48122\n[info] initialize protocol=2025-06-18\n[info] tools/list → ${srv.tools.length} tools\n${srv.status === 'error' ? '[error] initialize failed: 401 Unauthorized\n[warn] retry in 30s (attempt 3/5)' : '[info] ping ok 4ms\n[info] tools/call search_issues 182ms'}`}
                </pre>
              )}
            </div>
          </div>
        </div>
      </div>
      {tool && <ToolInspector key={tool.name} srv={srv} t={tool} onClose={() => setTool(null)} />}
      <AddServerDialog open={add} onClose={() => setAdd(false)} />
    </div>
  )
}
