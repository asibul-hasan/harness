import { ArrowDownToLine, ArrowUpFromLine, Bot, Database, Info, Brain, Gauge } from 'lucide-react'
import { fmt } from '../data'
import { useStore } from '../store'
import { cx, SectionLabel, Button } from '../ui'
import { Popover } from './Popover'

function Ring({ pct, size = 22 }: { pct: number; size?: number }) {
  const r = size / 2 - 2.5
  const c = 2 * Math.PI * r
  const tone = pct > 85 ? 'var(--forge-danger)' : pct > 65 ? 'var(--forge-accent)' : 'var(--forge-success)'
  return (
    <svg width={size} height={size} className="-rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--forge-line)" strokeWidth={3} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={tone}
        strokeWidth={3}
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct / 100)}
        strokeLinecap="round"
        className="transition-[stroke-dashoffset] duration-500"
      />
    </svg>
  )
}

export function TokenWidget() {
  const s = useStore()
  const u = s.usage
  const freshIn = Math.max(0, u.input - u.cached)
  const total = u.input + u.output
  const sessionId = s.activeSession?.id || s.sessionsForUi[0]?.id || 'Idle'

  return (
    <Popover
      align="right"
      open={s.usageOpen}
      onOpenChange={s.setUsageOpen}
      className="w-[360px] p-0"
      trigger={({ toggle, open }) => (
        <div
          className={cx(
            'flex h-9 items-stretch overflow-hidden rounded-lg border border-line bg-surface font-mono text-[11.5px] transition-colors',
            open && 'border-accent/60'
          )}
        >
          <button
            onClick={toggle}
            className="flex items-center gap-3 px-2.5 hover:bg-hover"
            aria-label="Open session usage"
            title="Session usage"
          >
            <span className="flex items-center gap-1">
              <span className="text-muted">IN</span>
              <span className="font-semibold">{fmt(u.input)}</span>
            </span>
            <span className="flex items-center gap-1">
              <span className="text-muted">OUT</span>
              <span className="font-semibold">{fmt(u.output)}</span>
            </span>
            <span className="flex items-center gap-1 text-accent-fg">
              <span className="font-semibold">${s.cost.toFixed(4)}</span>
            </span>
          </button>
          <button
            onClick={() => {
              s.setUsageOpen(false)
              if (s.route !== 'chat') s.setRoute('chat')
              s.openInspector('context')
            }}
            className="flex items-center gap-1.5 border-l border-line px-2.5 hover:bg-hover"
            aria-label={`Context window ${s.ctxPct}% used — open context details`}
            title="Open context details"
          >
            <Ring pct={s.ctxPct} size={18} />
            <span className="text-muted">CTX</span>
            <span className="font-semibold">{s.ctxPct}%</span>
          </button>
        </div>
      )}
    >
      <div className="border-b border-line px-4 pt-3.5 pb-3">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[13px] font-semibold">Session usage</div>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
              <span className="size-1.5 animate-forge-pulse rounded-full bg-success" /> Live · {sessionId} ·{' '}
              {s.model.label}
            </div>
          </div>
          <span className="rounded-md bg-success/10 px-1.5 py-0.5 text-[10.5px] font-medium text-success-fg">
            {s.daemonConnected ? 'Live telemetry' : 'Provider-reported'}
          </span>
        </div>
        <div className="mt-3.5 grid grid-cols-3 gap-2">
          {[
            { k: 'Input', v: fmt(u.input), icon: <ArrowDownToLine /> },
            { k: 'Output', v: fmt(u.output), icon: <ArrowUpFromLine /> },
            { k: 'Est. cost', v: '$' + s.cost.toFixed(4), icon: <Gauge />, accent: true },
          ].map((x) => (
            <div key={x.k} className="rounded-lg bg-surface-2 px-2.5 py-2">
              <div className="flex items-center gap-1 text-[10.5px] text-muted [&_svg]:size-3">
                {x.icon}
                {x.k}
              </div>
              <div className={cx('mt-0.5 font-mono text-[16px] font-semibold', x.accent && 'text-accent-fg')}>
                {x.v}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 px-4 py-3">
        <div>
          <div className="mb-1.5 flex justify-between text-[11.5px]">
            <span className="text-muted">Context window</span>
            <span className="font-mono">
              {fmt(u.context)} / {fmt(s.model.ctx)} · {s.ctxPct}%
            </span>
          </div>
          <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
            <div className="bg-action" style={{ width: `${(u.cached / s.model.ctx) * 100}%` }} />
            <div className="bg-accent" style={{ width: `${(Math.max(0, u.context - u.cached) / s.model.ctx) * 100}%` }} />
          </div>
          <div className="mt-1.5 flex gap-3 text-[10.5px] text-muted">
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-action" />
              Cached prefix
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-accent" />
              Fresh
            </span>
            <span className="flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-surface-2 ring-1 ring-line" />
              Remaining
            </span>
          </div>
        </div>

        <div className="divide-y divide-line rounded-lg border border-line text-[12px]">
          {[
            { k: 'Fresh input', v: fmt(freshIn), icon: <ArrowDownToLine />, tag: null },
            { k: 'Cached input', v: fmt(u.cached), icon: <Database />, tag: 'provider' },
            { k: 'Reasoning tokens', v: fmt(u.reasoning), icon: <Brain />, tag: 'provider' },
            { k: 'Child agents (aggregate)', v: fmt(u.children), icon: <Bot />, tag: 'telemetry' },
          ].map((r) => (
            <div key={r.k} className="flex items-center gap-2 px-3 py-1.5 [&_svg]:size-3.5 [&_svg]:text-muted">
              {r.icon}
              <span className="flex-1">{r.k}</span>
              {r.tag && <span className="text-[10px] text-muted">{r.tag}</span>}
              <span className="w-14 text-right font-mono font-medium">{r.v}</span>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-muted">Session total</span>
          <span className="font-mono">{fmt(total)} tokens</span>
        </div>
        <div className="flex items-center justify-between text-[11.5px]">
          <span className="text-muted">Lifetime (never resets)</span>
          <span className="font-mono">{fmt(u.lifetime)}</span>
        </div>
        <div className="flex gap-2 rounded-lg bg-surface-2 p-2.5 text-[11px] leading-relaxed text-muted">
          <Info className="mt-px size-3.5 shrink-0" />
          Context % reflects what the model receives now — not lifetime session tokens. Est. cost includes $
          {s.childCost.toFixed(4)} from child agents on {s.childModel.label}, using published rates.
        </div>
      </div>
      <div className="flex items-center justify-between border-t border-line px-4 py-2.5">
        <SectionLabel>{s.daemonConnected ? 'Scoped session' : s.testSeed ? 'Test telemetry' : 'No active session'}</SectionLabel>
        <Button
          size="sm"
          variant="secondary"
          onClick={() => {
            s.setUsageOpen(false)
            s.setAnalyticsTab('sessions')
            s.setRoute('analytics')
          }}
        >
          Usage details
        </Button>
      </div>
    </Popover>
  )
}
