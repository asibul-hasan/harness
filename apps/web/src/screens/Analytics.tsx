import { useMemo, useState } from 'react'
import { ArrowLeft, Info } from 'lucide-react'
import { fmt } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Progress, SectionLabel } from '../ui'
import type { AnalyticsTab as Tab } from '../store'

const MODEL_COLORS = ['#3B82F6', '#F59E0B', '#22C55E', '#8B5CF6', '#EC4899']

const Source = ({ kind }: { kind: 'provider' | 'estimate' | 'telemetry' }) => (
  <span
    className={cx(
      'rounded px-1.5 py-px text-[10px] font-medium',
      kind === 'provider'
        ? 'bg-success/10 text-success-fg'
        : kind === 'estimate'
          ? 'bg-accent/12 text-accent-fg'
          : 'bg-action/10 text-action-fg'
    )}
  >
    {kind === 'provider' ? 'provider-reported' : kind}
  </span>
)

function SessionDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const s = useStore()
  const uiSess = s.sessionsForUi.find((x) => x.id === id) ?? s.sessionsForUi[0]
  const rawSess = s.liveSessions.find((x) => x.id === id)
  const live = s.activeSession ? s.activeSession.id === id : Boolean(uiSess)
  const u = rawSess && rawSess.id !== s.activeSession?.id ? rawSess.usage : s.usage
  const m = s.models.find((x) => x.id === (rawSess?.modelId || s.model.id)) ?? s.model

  const freshInCost = (Math.max(0, u.input - u.cached) * m.inRate) / 1e6
  const cachedCost = (u.cached * m.inRate * 0.1) / 1e6
  const outCost = (u.output * m.outRate) / 1e6
  const childCost = s.childCost

  const lines: [string, number, 'provider' | 'telemetry' | 'estimate'][] = [
    ['Fresh input', freshInCost, 'provider'],
    ['Cached input (90% off)', cachedCost, 'provider'],
    ['Output (incl. reasoning)', outCost, 'provider'],
    ...(u.children > 0 || live ? ([['Child agents', childCost, 'telemetry']] as [string, number, 'telemetry'][]) : []),
  ]
  const lineTotal = lines.reduce((a, l) => a + l[1], 0)
  const denom = Math.max(1, u.input + u.output + u.children)

  return (
    <div className="space-y-4">
      <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onBack}>
        All sessions
      </Button>
      <div className="flex items-center gap-3">
        <h2 className="text-[18px] font-semibold">{uiSess?.title ?? id}</h2>
        <span className="font-mono text-[12px] text-muted">{id}</span>
        {live && <Badge tone="success">active</Badge>}
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2" title="Model breakdown" action={<span className="text-[11.5px] text-muted">Computed from live session telemetry</span>}>
          <div className="flex h-3 overflow-hidden rounded-full bg-surface-2">
            <div style={{ width: `${((u.input + u.output) / denom) * 100}%`, background: MODEL_COLORS[0] }} />
            {u.children > 0 && (
              <div style={{ width: `${(u.children / denom) * 100}%`, background: MODEL_COLORS[2] }} />
            )}
          </div>
          <table className="mt-4 w-full text-[12.5px]">
            <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted">
              <tr>
                <th className="pb-2 font-semibold">Model</th>
                <th className="pb-2 font-semibold">Agent</th>
                <th className="pb-2 text-right font-semibold">Input</th>
                <th className="pb-2 text-right font-semibold">Output</th>
                <th className="pb-2 text-right font-semibold">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              <tr>
                <td className="py-2">
                  <span className="flex items-center gap-2">
                    <span className="size-2 rounded-sm" style={{ background: MODEL_COLORS[0] }} />
                    {m.label}
                  </span>
                </td>
                <td className="text-muted">Main</td>
                <td className="text-right font-mono">{fmt(u.input)}</td>
                <td className="text-right font-mono">{fmt(u.output)}</td>
                <td className="text-right font-mono">${(freshInCost + cachedCost + outCost).toFixed(4)}</td>
              </tr>
              {u.children > 0 && (
                <tr>
                  <td className="py-2">
                    <span className="flex items-center gap-2">
                      <span className="size-2 rounded-sm" style={{ background: MODEL_COLORS[2] }} />
                      {s.childModel.label}
                    </span>
                  </td>
                  <td className="text-muted">Child agents</td>
                  <td className="text-right font-mono">{fmt(Math.round(u.children * 0.85))}</td>
                  <td className="text-right font-mono">{fmt(Math.round(u.children * 0.15))}</td>
                  <td className="text-right font-mono">${childCost.toFixed(4)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </Card>
        <Card title="Cost details">
          <div className="space-y-2 text-[12.5px]">
            {lines.map(([k, v, src]) => (
              <div key={k} className="flex items-center gap-2">
                <span className="flex-1 text-muted">{k}</span>
                <Source kind={src} />
                <span className="w-16 text-right font-mono">${v.toFixed(4)}</span>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <span className="flex-1 text-muted">Reasoning tokens</span>
              <span className="font-mono text-[11px] text-muted">{fmt(u.reasoning)} · in output</span>
            </div>
            <div className="flex items-center justify-between border-t border-line pt-2 font-medium">
              <span>Total · {m.label}</span>
              <span className="font-mono text-accent-fg">${lineTotal.toFixed(4)}</span>
            </div>
          </div>
          <div className="mt-3 flex gap-2 rounded-lg bg-surface-2 p-2.5 text-[11px] text-muted">
            <Info className="mt-px size-3.5 shrink-0" />
            Totals use provider-reported tokens × published rates.
          </div>
        </Card>
      </div>
    </div>
  )
}

export function Analytics() {
  const s = useStore()
  const { analyticsTab: tab, setAnalyticsTab: setTab } = s
  const [session, setSession] = useState<string | null>(null)

  const sessionToolCalls = useMemo(
    () =>
      s.liveSessions.reduce(
        (acc, x) => acc + x.messages.filter((m) => m.kind === 'tool').length,
        0
      ),
    [s.liveSessions]
  )

  const totalInput = useMemo(
    () => (s.liveSessions.length > 0 ? s.liveSessions.reduce((a, x) => a + x.usage.input, 0) : s.usage.input),
    [s.liveSessions, s.usage.input]
  )
  const totalOutput = useMemo(
    () => (s.liveSessions.length > 0 ? s.liveSessions.reduce((a, x) => a + x.usage.output, 0) : s.usage.output),
    [s.liveSessions, s.usage.output]
  )
  const totalCached = useMemo(
    () => (s.liveSessions.length > 0 ? s.liveSessions.reduce((a, x) => a + x.usage.cached, 0) : s.usage.cached),
    [s.liveSessions, s.usage.cached]
  )
  const totalReasoning = useMemo(
    () => (s.liveSessions.length > 0 ? s.liveSessions.reduce((a, x) => a + x.usage.reasoning, 0) : s.usage.reasoning),
    [s.liveSessions, s.usage.reasoning]
  )

  const modelStats = useMemo(() => {
    const byId = new Map<string, { input: number; cached: number; output: number; reasoning: number; sessions: number }>()
    for (const sess of s.liveSessions) {
      const cur = byId.get(sess.modelId) ?? { input: 0, cached: 0, output: 0, reasoning: 0, sessions: 0 }
      cur.input += sess.usage.input
      cur.cached += sess.usage.cached
      cur.output += sess.usage.output
      cur.reasoning += sess.usage.reasoning
      cur.sessions += 1
      byId.set(sess.modelId, cur)
    }
    return s.models.map((m, idx) => {
      const st = byId.get(m.id) ?? (s.liveSessions.length === 0 && m.id === s.model.id ? { ...s.usage, sessions: s.usage.input + s.usage.output > 0 ? 1 : 0 } : { input: 0, cached: 0, output: 0, reasoning: 0, sessions: 0 })
      const cost = (Math.max(0, st.input - st.cached) * m.inRate + st.cached * m.inRate * 0.1 + st.output * m.outRate) / 1e6
      return { ...m, ...st, cost, color: MODEL_COLORS[idx % MODEL_COLORS.length] }
    })
  }, [s.liveSessions, s.model.id, s.models, s.usage])

  const totalCostAll = modelStats.reduce((a, m) => a + m.cost, 0) || s.cost

  const toolUsageRows = useMemo(() => {
    const map = new Map<string, { name: string; calls: number; errors: number; totalMs: number }>()
    for (const sess of s.liveSessions) {
      for (const m of sess.messages) {
        if (m.kind !== 'tool') continue
        const key = `${m.call.server}.${m.call.tool}`
        const cur = map.get(key) ?? { name: key, calls: 0, errors: 0, totalMs: 0 }
        cur.calls += 1
        if (m.call.status === 'error') cur.errors += 1
        cur.totalMs += m.call.ms ?? 0
        map.set(key, cur)
      }
    }
    return [...map.values()]
  }, [s.liveSessions])

  const kpis = [
    { k: 'Input tokens', v: fmt(totalInput), src: 'provider' as const },
    { k: 'Output tokens', v: fmt(totalOutput), src: 'provider' as const },
    { k: 'Cached tokens', v: fmt(totalCached), src: 'provider' as const },
    { k: 'Reasoning tokens', v: fmt(totalReasoning), src: 'provider' as const },
    { k: 'Estimated cost', v: '$' + totalCostAll.toFixed(4), src: 'estimate' as const },
    { k: 'Tool calls', v: String(sessionToolCalls), src: 'telemetry' as const },
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-7">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Usage &amp; Analytics</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">
              Lifetime <span className="font-mono text-fg">{fmt(s.usage.lifetime)}</span> tokens recorded for the active project workspace.
            </p>
          </div>
          <Badge tone="neutral">{s.sessionsForUi.length} sessions</Badge>
        </div>

        <div className="mt-5 border-b border-line">
          <div role="tablist" className="flex gap-1">
            {(['overview', 'sessions', 'models', 'projects', 'tokens', 'costs', 'tools', 'traces'] as Tab[]).map((t) => (
              <button
                key={t}
                role="tab"
                aria-selected={tab === t}
                onClick={() => (setTab(t), setSession(null))}
                className={cx('relative h-10 px-3 text-[13px] font-medium capitalize', tab === t ? 'text-fg' : 'text-muted hover:text-fg')}
              >
                {t === 'tokens' ? 'Token analytics' : t === 'tools' ? 'Tool analytics' : t}
                {tab === t && <span className="absolute right-3 bottom-0 left-3 h-0.5 rounded-full bg-accent" />}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 space-y-4">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-6 gap-3">
                {kpis.map((k) => (
                  <div key={k.k} className="rounded-xl border border-line bg-surface p-3.5 shadow-card">
                    <div className="text-[11.5px] text-muted">{k.k}</div>
                    <div className="mt-1 font-mono text-[20px] font-semibold">{k.v}</div>
                    <div className="mt-1 flex items-center gap-1.5"><Source kind={k.src} /></div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Card title="By model">
                  {modelStats.length === 0 ? (
                    <div className="py-6 text-center text-[12.5px] text-muted">No models loaded yet.</div>
                  ) : (
                    modelStats.map((m) => {
                      const tot = Math.max(1, modelStats.reduce((a, b) => a + b.input + b.output, 0))
                      const pct = ((m.input + m.output) / tot) * 100
                      return (
                        <div key={m.id} className="mb-2.5 last:mb-0">
                          <div className="mb-1 flex justify-between text-[12.5px]">
                            <span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: m.color }} />{m.label}</span>
                            <span className="font-mono text-muted">{fmt(m.input + m.output)} · ${m.cost.toFixed(4)}</span>
                          </div>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: m.color }} /></div>
                        </div>
                      )
                    })
                  )}
                </Card>
                <Card title="By project">
                  {s.projects.length === 0 ? (
                    <div className="py-6 text-center text-[12.5px] text-muted">No projects registered yet.</div>
                  ) : (
                    s.projects.map((p) => (
                      <div key={p.id} className="mb-2.5 last:mb-0">
                        <div className="mb-1 flex justify-between text-[12.5px]">
                          <span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: p.color }} />{p.name}</span>
                          <span className="font-mono text-muted">{p.id === s.project.id ? fmt(totalInput + totalOutput) : '0'}</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                          <div className="h-full rounded-full" style={{ width: `${p.id === s.project.id && totalInput + totalOutput > 0 ? 100 : 0}%`, background: p.color }} />
                        </div>
                      </div>
                    ))
                  )}
                </Card>
              </div>
            </>
          )}

          {tab === 'sessions' && (session ? <SessionDetail id={session} onBack={() => setSession(null)} /> : (
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              {s.sessionsForUi.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-muted">No sessions recorded yet.</div>
              ) : (
                <table className="w-full text-[12.5px]">
                  <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted">
                    <tr>{['Session', 'Project', 'Model', 'Updated', 'Tokens'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {s.sessionsForUi.map((x) => (
                      <tr key={x.id} onClick={() => setSession(x.id)} className="cursor-pointer hover:bg-hover">
                        <td className="px-3 py-2.5"><div className="font-medium">{x.title}</div><div className="font-mono text-[10.5px] text-muted">{x.id}</div></td>
                        <td className="px-3 text-muted">{x.project}</td>
                        <td className="px-3">{x.model}</td>
                        <td className="px-3 text-muted">{x.when}</td>
                        <td className="px-3 font-mono">{fmt(x.tokens)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}

          {tab === 'models' && (
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              <table className="w-full text-[12.5px]">
                <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted">
                  <tr>{['Model', 'Provider', 'Context', 'Sessions', 'Input', 'Cached', 'Output', 'Cost'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {modelStats.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5 font-medium"><span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: m.color }} />{m.label}</span></td>
                      <td className="px-3 text-muted">{m.provider}</td>
                      <td className="px-3 font-mono">{m.ctx >= 1e6 ? '1M' : Math.round(m.ctx / 1000) + 'K'}</td>
                      <td className="px-3 font-mono">{m.sessions}</td>
                      <td className="px-3 font-mono">{fmt(m.input)}</td>
                      <td className="px-3 font-mono">{fmt(m.cached)}</td>
                      <td className="px-3 font-mono">{fmt(m.output)}</td>
                      <td className="px-3 font-mono">{m.inRate ? '$' + m.cost.toFixed(4) : <span className="text-muted">local</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'projects' && (
            <div className="grid grid-cols-3 gap-4">
              {s.projects.map((p) => {
                const isCur = p.id === s.project.id
                return (
                  <Card key={p.id} title={<span className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: p.color }} />{p.name}</span>}>
                    <div className="font-mono text-[22px] font-semibold">{isCur ? fmt(s.usage.lifetime) : '0'}</div>
                    <div className="text-[12px] text-muted">tokens · ${isCur ? s.cost.toFixed(4) : '0.0000'} active session</div>
                    <div className="mt-3 space-y-1.5 text-[12px]">
                      <div className="flex justify-between"><span className="text-muted">Sessions</span><span className="font-mono">{isCur ? s.sessionsForUi.length : 0}</span></div>
                      <div className="flex justify-between"><span className="text-muted">Branch</span><span className="font-mono">{p.branch}</span></div>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}

          {tab === 'tokens' && (
            <div className="grid grid-cols-2 gap-4">
              <Card title="Current context vs. session total">
                <div className="space-y-3 text-[12.5px]">
                  <div><div className="mb-1 flex justify-between"><span>Context window (now)</span><span className="font-mono">{fmt(s.usage.context)} / {fmt(s.model.ctx)}</span></div><Progress value={s.ctxPct} tone="accent" /></div>
                  <div><div className="mb-1 flex justify-between"><span>Session total (cumulative)</span><span className="font-mono">{fmt(s.usage.input + s.usage.output)}</span></div><Progress value={s.usage.input + s.usage.output > 0 ? 100 : 0} tone="muted" /></div>
                </div>
              </Card>
              <Card title="Cache efficiency">
                <div className="font-mono text-[28px] font-semibold text-action-fg">{totalInput > 0 ? Math.round((totalCached / totalInput) * 100) : 0}%</div>
                <div className="text-[12px] text-muted">of input served from provider cache <Source kind="provider" /></div>
              </Card>
            </div>
          )}

          {tab === 'costs' && (
            <Card title="Cost by model" action={<Source kind="estimate" />}>
              {modelStats.map((m) => (
                <div key={m.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[12.5px] last:border-0">
                  <span className="size-2 rounded-sm" style={{ background: m.color }} />
                  <span className="flex-1">{m.provider} <span className="text-muted">· {m.label}</span></span>
                  <span className="font-mono text-[11px] text-muted">${m.inRate}/M in · ${m.outRate}/M out</span>
                  <span className="w-20 text-right font-mono font-medium">${m.cost.toFixed(4)}</span>
                </div>
              ))}
            </Card>
          )}

          {tab === 'tools' && (
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              {toolUsageRows.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-muted">No tool invocations recorded yet.</div>
              ) : (
                <table className="w-full text-[12.5px]">
                  <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted">
                    <tr>{['Tool', 'Calls', 'Avg ms', 'Errors', 'Error rate'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {toolUsageRows.map((r) => {
                      const rate = (r.errors / Math.max(1, r.calls)) * 100
                      return (
                        <tr key={r.name}>
                          <td className="px-3 py-2.5 font-mono">{r.name}</td>
                          <td className="px-3 font-mono">{r.calls}</td>
                          <td className="px-3 font-mono">{Math.round(r.totalMs / Math.max(1, r.calls))}ms</td>
                          <td className="px-3 font-mono">{r.errors}</td>
                          <td className={cx('px-3 font-mono', rate > 2 ? 'text-danger-fg' : 'text-muted')}>{rate.toFixed(1)}%</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {tab === 'traces' && (
            <Card title="Execution activity trace">
              {!s.activeSession || s.activeSession.activity.length === 0 ? (
                <div className="py-10 text-center text-[13px] text-muted">No turn spans captured yet. Send a message in Chat to inspect telemetry.</div>
              ) : (
                <div className="space-y-2">
                  {s.activeSession.activity.map((ev, i) => (
                    <div key={`${ev.t}-${i}`} className="flex items-center gap-3 rounded-lg bg-surface-2 px-3 py-2 text-[12px]">
                      <span className="font-mono text-muted">{ev.t}</span>
                      <Badge tone="neutral">{ev.k}</Badge>
                      <span className="flex-1 font-medium">{ev.d}</span>
                      <span className="font-mono text-muted">{ev.m}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
