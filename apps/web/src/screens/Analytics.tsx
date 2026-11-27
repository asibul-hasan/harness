import { useMemo, useState } from 'react'
import { ArrowLeft, Calendar, Info } from 'lucide-react'
import { MODELS, PROJECTS, SESSIONS, fmt } from '../data'
import { useStore } from '../store'
import { Badge, Button, Card, cx, Progress, SectionLabel, Tabs } from '../ui'

type Range = 'today' | '7d' | '30d' | '90d' | 'custom'
import type { AnalyticsTab as Tab } from '../store'

const MODEL_COLORS: Record<string, string> = { 'GPT-5': '#3B82F6', 'Claude Sonnet 4.5': '#F59E0B', 'Gemini 2.5 Pro': '#22C55E', 'Qwen3 Coder (local)': '#8B5CF6' }
const SERIES = [
  { k: 'input', label: 'Fresh input', c: '#3B82F6' },
  { k: 'cached', label: 'Cached input', c: '#60A5FA80' },
  { k: 'output', label: 'Output', c: '#F59E0B' },
  { k: 'reasoning', label: 'Reasoning', c: '#A78BFA' },
] as const

// Deterministic pseudo-random so charts are stable between renders.
const rand = (seed: number) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280
  return x - Math.floor(x)
}

function series(range: Range) {
  const n = range === 'today' ? 24 : range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 14
  const scale = range === 'today' ? 0.06 : 1
  return Array.from({ length: n }, (_, i) => {
    const base = (300_000 + rand(i + n) * 500_000) * scale * (i % 7 === 5 || i % 7 === 6 ? (range === 'today' ? 1 : 0.35) : 1)
    return { i, input: base * 0.42, cached: base * 0.38, output: base * 0.14, reasoning: base * 0.06 }
  })
}

function StackedBars({ data, range }: { data: ReturnType<typeof series>; range: Range }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(...data.map((d) => d.input + d.cached + d.output + d.reasoning))
  const h = 180
  const label = (i: number) => (range === 'today' ? `${String(i).padStart(2, '0')}:00` : `Day ${i + 1}`)
  const d = hover !== null ? data[hover] : null
  return (
    <div className="relative">
      <div className="flex h-[180px] items-end gap-[2px]" onMouseLeave={() => setHover(null)}>
        {data.map((x) => {
          const tot = x.input + x.cached + x.output + x.reasoning
          return (
            <div key={x.i} onMouseEnter={() => setHover(x.i)} className={cx('flex flex-1 flex-col-reverse overflow-hidden rounded-t-[3px] transition-opacity', hover !== null && hover !== x.i && 'opacity-50')} style={{ height: (tot / max) * h }}>
              {SERIES.map((s) => <div key={s.k} style={{ height: `${(x[s.k] / tot) * 100}%`, background: s.c }} />)}
            </div>
          )
        })}
      </div>
      {d && (
        <div className="pointer-events-none absolute top-0 right-0 rounded-lg border border-line bg-surface px-3 py-2 text-[11.5px] shadow-xl">
          <div className="mb-1 font-medium">{label(d.i)}</div>
          {SERIES.map((s) => (
            <div key={s.k} className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: s.c }} /><span className="flex-1 text-muted">{s.label}</span><span className="ml-4 font-mono">{fmt(Math.round(d[s.k]))}</span></div>
          ))}
        </div>
      )}
      <div className="mt-2 flex justify-between font-mono text-[10.5px] text-muted">
        <span>{label(0)}</span><span>{label(data.length - 1)}</span>
      </div>
    </div>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-3 text-[11.5px] text-muted">
      {SERIES.map((s) => <span key={s.k} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: s.c }} />{s.label}</span>)}
    </div>
  )
}

const Source = ({ kind }: { kind: 'provider' | 'estimate' | 'telemetry' }) => (
  <span className={cx('rounded px-1.5 py-px text-[10px] font-medium', kind === 'provider' ? 'bg-success/10 text-success-fg' : kind === 'estimate' ? 'bg-accent/12 text-accent-fg' : 'bg-action/10 text-action-fg')}>{kind === 'provider' ? 'provider-reported' : kind}</span>
)

const MODEL_ROWS = MODELS.map((m, i) => {
  const input = [6_820_000, 5_140_000, 2_380_000, 1_290_000][i]
  const cached = [3_100_000, 2_400_000, 0, 0][i]
  const output = [1_210_000, 980_000, 420_000, 310_000][i]
  const reasoning = [380_000, null, 120_000, null][i]
  const cost = ((input - cached) * m.inRate + cached * m.inRate * 0.1 + output * m.outRate) / 1e6
  return { ...m, input, cached, output, reasoning, cost, calls: [1840, 1320, 410, 690][i], p50: [3.1, 2.6, 4.2, 1.4][i], cacheSupported: cached > 0 }
})

function SessionDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const sess = SESSIONS.find((x) => x.id === id)!
  const live = id === 'SES-000124'
  const s = useStore()
  const breakdown = [
    { model: sess.model, share: 0.78 },
    { model: 'Gemini 2.5 Pro', share: 0.14, child: 'Recon' },
    { model: 'Qwen3 Coder (local)', share: 0.08, child: 'Verify' },
  ]
  const total = live ? s.usage.input + s.usage.output : sess.tokens
  // Live session: derive every line from the same counters + rates the header widget uses,
  // so the parts always add up to the widget total. Past sessions use their stored totals.
  const m = s.model
  const u = s.usage
  const lines: [string, number, 'provider' | 'telemetry' | 'estimate'][] = live
    ? [
        ['Fresh input', ((u.input - u.cached) * m.inRate) / 1e6, 'provider'],
        ['Cached input (90% off)', (u.cached * m.inRate * 0.1) / 1e6, 'provider'],
        ['Output (incl. reasoning)', (u.output * m.outRate) / 1e6, 'provider'],
        ['Child agents', s.childCost, 'telemetry'],
      ]
    : [
        ['Fresh input', sess.tokens * 0.45 * 1.25 / 1e6, 'provider'],
        ['Cached input (90% off)', sess.tokens * 0.37 * 0.125 / 1e6, 'provider'],
        ['Output (incl. reasoning)', sess.tokens * 0.18 * 10 / 1e6, 'provider'],
      ]
  const lineTotal = lines.reduce((a, l) => a + l[1], 0)
  return (
    <div className="space-y-4">
      <Button size="sm" variant="ghost" icon={<ArrowLeft className="size-3.5" />} onClick={onBack}>All sessions</Button>
      <div className="flex items-center gap-3">
        <h2 className="text-[18px] font-semibold">{sess.title}</h2>
        <span className="font-mono text-[12px] text-muted">{sess.id}</span>
        {live && <Badge tone="success">live</Badge>}
      </div>
      <div className="grid grid-cols-3 gap-4">
        <Card className="col-span-2" title="Model breakdown" action={<span className="text-[11.5px] text-muted">Child agents counted separately, included in total</span>}>
          <div className="flex h-3 overflow-hidden rounded-full">
            {(live ? [{ model: m.label, share: (u.input + u.output) / (u.input + u.output + u.children) }, { model: s.childModel.label, share: u.children / (u.input + u.output + u.children) }] : breakdown).map((b) => (
              <div key={b.model} style={{ width: `${b.share * 100}%`, background: MODEL_COLORS[b.model] }} />
            ))}
          </div>
          <table className="mt-4 w-full text-[12.5px]">
            <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr><th className="pb-2 font-semibold">Model</th><th className="pb-2 font-semibold">Agent</th><th className="pb-2 text-right font-semibold">Input</th><th className="pb-2 text-right font-semibold">Output</th><th className="pb-2 text-right font-semibold">Cost</th></tr></thead>
            <tbody className="divide-y divide-line">
              {(live
                ? [
                    { model: m.label, child: undefined as string | undefined, inp: u.input, out: u.output, cost: s.mainCost },
                    { model: s.childModel.label, child: 'Recon + Verify', inp: u.children * 0.85, out: u.children * 0.15, cost: s.childCost },
                  ]
                : breakdown.map((b) => {
                    const bm = MODELS.find((x) => x.label === b.model)!
                    const inp = total * b.share * 0.82
                    const out = total * b.share * 0.18
                    return { model: b.model, child: b.child, inp, out, cost: (inp * bm.inRate + out * bm.outRate) / 1e6 }
                  })
              ).map((b) => {
                const { inp, out } = b
                return (
                  <tr key={b.model}>
                    <td className="py-2"><span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: MODEL_COLORS[b.model] }} />{b.model}</span></td>
                    <td className="text-muted">{b.child ? `${b.child} (child)` : 'Main'}</td>
                    <td className="text-right font-mono">{fmt(Math.round(inp))}</td>
                    <td className="text-right font-mono">{fmt(Math.round(out))}</td>
                    <td className="text-right font-mono">${b.cost.toFixed(4)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
        <Card title="Cost details">
          <div className="space-y-2 text-[12.5px]">
            {lines.map(([k, v, src]) => (
              <div key={k} className="flex items-center gap-2"><span className="flex-1 text-muted">{k}</span><Source kind={src} /><span className="w-16 text-right font-mono">${v.toFixed(4)}</span></div>
            ))}
            <div className="flex items-center gap-2"><span className="flex-1 text-muted">Reasoning tokens</span><span className="font-mono text-[11px] text-muted">{live ? fmt(u.reasoning) : 'n/a'} · in output</span></div>
            <div className="flex items-center justify-between border-t border-line pt-2 font-medium"><span>Total · {live ? m.label : sess.model}</span><span className="font-mono text-accent-fg">${lineTotal.toFixed(4)}</span></div>
          </div>
          <div className="mt-3 flex gap-2 rounded-lg bg-surface-2 p-2.5 text-[11px] text-muted"><Info className="mt-px size-3.5 shrink-0" />Totals use provider-reported tokens × published rates. Invoices may differ slightly.</div>
        </Card>
      </div>
    </div>
  )
}

export function Analytics() {
  const s = useStore()
  const [range, setRange] = useState<Range>('30d')
  const { analyticsTab: tab, setAnalyticsTab: setTab } = s
  const [session, setSession] = useState<string | null>(null)
  const data = useMemo(() => series(range), [range])
  const sum = (k: keyof (typeof data)[number]) => data.reduce((a, d) => a + (d[k] as number), 0)
  const totIn = sum('input') + sum('cached')
  const totOut = sum('output')
  const totCost = MODEL_ROWS.reduce((a, m) => a + m.cost, 0) * (data.length / 30)

  const kpis = [
    { k: 'Input tokens', v: fmt(Math.round(totIn)), src: 'provider' as const },
    { k: 'Output tokens', v: fmt(Math.round(totOut)), src: 'provider' as const },
    { k: 'Cached tokens', v: fmt(Math.round(sum('cached'))), src: 'provider' as const, note: '2 of 4 providers' },
    { k: 'Reasoning tokens', v: fmt(Math.round(sum('reasoning'))), src: 'provider' as const, note: 'When exposed' },
    { k: 'Estimated cost', v: '$' + totCost.toFixed(2), src: 'estimate' as const },
    { k: 'Tool calls', v: Math.round(2319 * (data.length / 30)).toLocaleString(), src: 'telemetry' as const },
  ]

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1240px] px-8 py-7">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Usage & Analytics</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">Lifetime <span className="font-mono text-fg">{fmt(s.usage.lifetime)}</span> tokens across all sessions, models and child agents.</p>
          </div>
          <div className="flex items-center gap-2">
            <Tabs size="sm" value={range} onChange={setRange} tabs={[{ id: 'today', label: 'Today' }, { id: '7d', label: '7 days' }, { id: '30d', label: '30 days' }, { id: '90d', label: '90 days' }, { id: 'custom', label: <><Calendar className="size-3" />Custom</> }]} />
          </div>
        </div>
        {range === 'custom' && <div className="mt-2 flex justify-end font-mono text-[11.5px] text-muted">Range: last 14 days (date picker in final build)</div>}

        <div className="mt-5 border-b border-line">
          <div role="tablist" className="flex gap-1">
            {(['overview', 'sessions', 'models', 'projects', 'tokens', 'costs', 'tools', 'traces'] as Tab[]).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => (setTab(t), setSession(null))} className={cx('relative h-10 px-3 text-[13px] font-medium capitalize', tab === t ? 'text-fg' : 'text-muted hover:text-fg')}>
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
                    <div className="mt-1 flex items-center gap-1.5"><Source kind={k.src} />{k.note && <span className="text-[10px] text-muted">{k.note}</span>}</div>
                  </div>
                ))}
              </div>
              <Card title="Token usage" action={<Legend />}><StackedBars data={data} range={range} /></Card>
              <div className="grid grid-cols-2 gap-4">
                <Card title="By model">
                  {MODEL_ROWS.map((m) => {
                    const tot = MODEL_ROWS.reduce((a, b) => a + b.input + b.output, 0)
                    const pct = ((m.input + m.output) / tot) * 100
                    return (
                      <div key={m.id} className="mb-2.5 last:mb-0">
                        <div className="mb-1 flex justify-between text-[12.5px]"><span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: MODEL_COLORS[m.label] }} />{m.label}</span><span className="font-mono text-muted">{fmt(m.input + m.output)} · ${m.cost.toFixed(2)}</span></div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${pct}%`, background: MODEL_COLORS[m.label] }} /></div>
                      </div>
                    )
                  })}
                </Card>
                <Card title="By project">
                  {PROJECTS.map((p, i) => (
                    <div key={p.id} className="mb-2.5 last:mb-0">
                      <div className="mb-1 flex justify-between text-[12.5px]"><span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: p.color }} />{p.name}</span><span className="font-mono text-muted">{['9.8M', '6.1M', '2.5M'][i]} · ${['24.10', '13.42', '4.20'][i]}</span></div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${[53, 33, 14][i]}%`, background: p.color }} /></div>
                    </div>
                  ))}
                </Card>
              </div>
            </>
          )}

          {tab === 'sessions' && (session ? <SessionDetail id={session} onBack={() => setSession(null)} /> : (
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              <table className="w-full text-[12.5px]">
                <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr>{['Session', 'Project', 'Model', 'When', 'Tokens', 'Cost'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {SESSIONS.map((x) => (
                    <tr key={x.id} onClick={() => setSession(x.id)} className="cursor-pointer hover:bg-hover">
                      <td className="px-3 py-2.5"><div className="font-medium">{x.title}</div><div className="font-mono text-[10.5px] text-muted">{x.id}</div></td>
                      <td className="px-3 text-muted">{x.project}</td><td className="px-3">{x.model}</td><td className="px-3 text-muted">{x.when}</td>
                      <td className="px-3 font-mono">{fmt(x.tokens)}</td><td className="px-3 font-mono">${(x.tokens * 0.0000055).toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {tab === 'models' && (
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              <table className="w-full text-[12.5px]">
                <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr>{['Model', 'Provider', 'Context', 'Calls', 'Input', 'Cached', 'Output', 'Reasoning', 'p50', 'Cost'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {MODEL_ROWS.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5 font-medium"><span className="flex items-center gap-2"><span className="size-2 rounded-sm" style={{ background: MODEL_COLORS[m.label] }} />{m.label}</span></td>
                      <td className="px-3 text-muted">{m.provider}</td>
                      <td className="px-3 font-mono">{m.ctx >= 1e6 ? '1M' : m.ctx / 1000 + 'K'}</td>
                      <td className="px-3 font-mono">{m.calls.toLocaleString()}</td>
                      <td className="px-3 font-mono">{fmt(m.input)}</td>
                      <td className="px-3 font-mono">{m.cacheSupported ? fmt(m.cached) : <span className="text-muted" title="Provider does not report cached tokens">n/a</span>}</td>
                      <td className="px-3 font-mono">{fmt(m.output)}</td>
                      <td className="px-3 font-mono">{m.reasoning !== null ? fmt(m.reasoning) : <span className="text-muted" title="Not exposed by provider">n/a</span>}</td>
                      <td className="px-3 font-mono">{m.p50}s</td>
                      <td className="px-3 font-mono">{m.cost ? '$' + m.cost.toFixed(2) : <span className="text-muted">local</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="border-t border-line px-3 py-2 text-[11px] text-muted">“n/a” means the provider does not expose that metric — Aidly AI never infers it.</div>
            </div>
          )}

          {tab === 'projects' && (
            <div className="grid grid-cols-3 gap-4">
              {PROJECTS.map((p, i) => (
                <Card key={p.id} title={<span className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: p.color }} />{p.name}</span>}>
                  <div className="font-mono text-[22px] font-semibold">{['9.8M', '6.1M', '2.5M'][i]}</div>
                  <div className="text-[12px] text-muted">tokens · ${['24.10', '13.42', '4.20'][i]} est.</div>
                  <div className="mt-3 space-y-1.5 text-[12px]">
                    <div className="flex justify-between"><span className="text-muted">Sessions</span><span className="font-mono">{[41, 18, 9][i]}</span></div>
                    <div className="flex justify-between"><span className="text-muted">Child agents</span><span className="font-mono">{[96, 22, 4][i]}</span></div>
                    <div className="flex justify-between"><span className="text-muted">Monthly budget</span><span className="font-mono">${[40, 20, 10][i]}</span></div>
                  </div>
                  <Progress className="mt-2" value={[60, 67, 42][i]} tone={[60, 67, 42][i] > 80 ? 'danger' : 'accent'} />
                </Card>
              ))}
            </div>
          )}

          {tab === 'tokens' && (
            <>
              <Card title="Token composition" action={<Legend />}><StackedBars data={data} range={range} /></Card>
              <div className="grid grid-cols-2 gap-4">
                <Card title="Current context vs. session total">
                  <div className="space-y-3 text-[12.5px]">
                    <div><div className="mb-1 flex justify-between"><span>Context window (now)</span><span className="font-mono">{fmt(s.usage.context)} / {fmt(s.model.ctx)}</span></div><Progress value={s.ctxPct} tone="accent" /></div>
                    <div><div className="mb-1 flex justify-between"><span>Session total (cumulative)</span><span className="font-mono">{fmt(s.usage.input + s.usage.output)}</span></div><Progress value={100} tone="muted" /></div>
                    <p className="text-[11.5px] text-muted">Every turn re-sends context, so session totals grow faster than the context window. Compaction shrinks context, not lifetime usage.</p>
                  </div>
                </Card>
                <Card title="Cache efficiency">
                  <div className="font-mono text-[28px] font-semibold text-action-fg">{Math.round((sum('cached') / totIn) * 100)}%</div>
                  <div className="text-[12px] text-muted">of input served from provider cache <Source kind="provider" /></div>
                  <div className="mt-3 text-[12px]">Saved approx. <span className="font-mono text-success-fg">${(sum('cached') * 1.5 * 0.9 / 1e6).toFixed(2)}</span> this period <Source kind="estimate" /></div>
                </Card>
              </div>
            </>
          )}

          {tab === 'costs' && (
            <div className="grid grid-cols-3 gap-4">
              <Card className="col-span-2" title="Cost by provider" action={<Source kind="estimate" />}>
                {MODEL_ROWS.map((m) => (
                  <div key={m.id} className="flex items-center gap-3 border-b border-line py-2.5 text-[12.5px] last:border-0">
                    <span className="size-2 rounded-sm" style={{ background: MODEL_COLORS[m.label] }} />
                    <span className="flex-1">{m.provider} <span className="text-muted">· {m.label}</span></span>
                    <span className="font-mono text-[11px] text-muted">${m.inRate}/M in · ${m.outRate}/M out</span>
                    <span className="w-20 text-right font-mono font-medium">{m.cost ? '$' + (m.cost * data.length / 30).toFixed(2) : '$0.00'}</span>
                  </div>
                ))}
              </Card>
              <Card title="Monthly budget">
                <div className="font-mono text-[26px] font-semibold">${totCost.toFixed(2)}</div>
                <div className="text-[12px] text-muted">of $75.00 budget</div>
                <Progress className="mt-3" value={(totCost / 75) * 100} tone={totCost / 75 > 0.8 ? 'danger' : 'accent'} />
                <div className="mt-3 text-[12px] text-muted">Alert at 80% · hard stop at 100% for background agents</div>
              </Card>
            </div>
          )}

          {tab === 'tools' && (
            <div className="overflow-hidden rounded-xl border border-line bg-surface">
              <table className="w-full text-[12.5px]">
                <thead className="border-b border-line bg-surface-2/50 text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr>{['Tool', 'Calls', 'p50', 'p95', 'Errors', 'Error rate', 'Output tokens fed back'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-line">
                  {[['filesystem.read_file', 1284, 6, 22, 2, '412K'], ['postgres.query', 402, 41, 180, 11, '96K'], ['filesystem.write_file', 312, 9, 31, 4, '18K'], ['github.search_issues', 211, 182, 640, 3, '74K'], ['terminal.exec', 188, 1400, 9200, 9, '220K'], ['github.get_pull_request', 96, 240, 810, 0, '131K']].map(([n, c, p50, p95, e, o]) => {
                    const rate = ((e as number) / (c as number)) * 100
                    return (
                      <tr key={n as string}>
                        <td className="px-3 py-2.5 font-mono">{n}</td><td className="px-3 font-mono">{(c as number).toLocaleString()}</td><td className="px-3 font-mono">{p50}ms</td><td className="px-3 font-mono">{p95}ms</td><td className="px-3 font-mono">{e}</td>
                        <td className={cx('px-3 font-mono', rate > 2 ? 'text-danger-fg' : 'text-muted')}>{rate.toFixed(1)}%</td><td className="px-3 font-mono text-muted">{o}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'traces' && (
            <Card title={<span>Trace · SES-000124 · turn 26</span>} action={<span className="font-mono text-[11.5px] text-muted">total 6.4s</span>}>
              <div className="space-y-1.5">
                {[
                  { n: 'context.assemble', s: 0, d: 0.12, c: '#64748B', m: '168K tok' },
                  { n: 'model.call · GPT-5', s: 0.12, d: 2.1, c: '#3B82F6', m: '2.4K in / 310 out' },
                  { n: '  tool · filesystem.read_file', s: 2.25, d: 0.05, c: '#EC4899', m: '6ms' },
                  { n: '  tool · github.search_issues', s: 2.3, d: 0.4, c: '#EC4899', m: '182ms' },
                  { n: '  child · Recon (Gemini)', s: 2.7, d: 1.6, c: '#22C55E', m: '31.4K tok' },
                  { n: 'model.call · GPT-5', s: 4.35, d: 1.9, c: '#3B82F6', m: '3.1K in / 680 out' },
                  { n: 'memory.write', s: 6.25, d: 0.15, c: '#F59E0B', m: '1 entry' },
                ].map((r) => (
                  <div key={r.n + r.s} className="flex items-center gap-3 text-[12px]">
                    <span className="w-56 shrink-0 truncate font-mono whitespace-pre">{r.n}</span>
                    <div className="relative h-5 flex-1 rounded bg-surface-2/60">
                      <div className="absolute top-0.5 bottom-0.5 rounded" style={{ left: `${(r.s / 6.4) * 100}%`, width: `${Math.max(0.6, (r.d / 6.4) * 100)}%`, background: r.c }} />
                    </div>
                    <span className="w-28 shrink-0 text-right font-mono text-[11px] text-muted">{r.m}</span>
                  </div>
                ))}
              </div>
              <SectionLabel className="mt-4">Spans come from execution telemetry; token counts are provider-reported.</SectionLabel>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
