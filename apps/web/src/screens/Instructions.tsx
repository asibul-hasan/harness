import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, FileText, GitMerge, RotateCcw } from 'lucide-react'
import { detectConflicts, rulesOf, type InstructionLayer } from '../memory'
import { useStore } from '../store'
import { Badge, Button, Card, cx, SectionLabel } from '../ui'

type Rule = { text: string; layer: InstructionLayer['id']; overridden?: string }

const ORDER: InstructionLayer['id'][] = ['global', 'project', 'path', 'session']
const LAYER_TONE = { global: 'neutral', project: 'action', path: 'success', session: 'accent' } as const

export function Instructions() {
  const s = useStore()
  const sourceLayers = s.liveInstructions
  const [bodies, setBodies] = useState<Record<string, string>>(() =>
    Object.fromEntries(sourceLayers.map((l) => [l.id, l.body]))
  )
  const [saved, setSaved] = useState(bodies)
  const [saving, setSaving] = useState(false)

  // Refresh editor buffers when live project or daemon layers change
  useEffect(() => {
    const next = Object.fromEntries(s.liveInstructions.map((l) => [l.id, l.body]))
    setBodies(next)
    setSaved(next)
  }, [s.liveInstructions, s.project.id])

  if (sourceLayers.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <Card title="Instructions & Rules">
          <p className="text-[13px] text-muted">
            No instruction layers loaded yet. Select a registered project or ensure the local daemon is running.
          </p>
        </Card>
      </div>
    )
  }

  const layer = sourceLayers.find((l) => l.id === s.instrLayer) ?? sourceLayers[0]
  const dirty = bodies[layer.id] !== saved[layer.id]

  const ordered = ORDER.map((id) => sourceLayers.find((l) => l.id === id))
    .filter((l): l is InstructionLayer => Boolean(l))
    .map((l) => ({
      ...l,
      body: bodies[l.id] ?? '',
    }))
  const conflicts = useMemo(() => detectConflicts(ordered), [bodies]) // eslint-disable-line react-hooks/exhaustive-deps
  const effective: Rule[] = ordered.flatMap((l) =>
    rulesOf(l.body).map((text) => {
      const c = conflicts.find((x) => x.loser.text === text && x.loser.layer === l.name)
      return { text, layer: l.id, overridden: c?.winner.layer }
    })
  )

  const handleSave = async () => {
    if (!s.daemonConnected) {
      setSaved((x) => ({ ...x, [layer.id]: bodies[layer.id] }))
      s.toast(`${layer.name} saved`, 'success')
      return
    }
    setSaving(true)
    try {
      await s.saveWorkbenchInstruction(layer.id, bodies[layer.id])
      setSaved((x) => ({ ...x, [layer.id]: bodies[layer.id] }))
      s.toast(`Saved ${layer.file} to disk`, 'success')
    } catch (err: any) {
      s.toast(err?.message || 'Failed saving instruction file', 'danger')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="px-8 pt-7 pb-4">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight">Instructions & Rules</h1>
            <p className="mt-0.5 text-[13.5px] text-muted">
              Layered instructions. More specific layers override broader ones; conflicts are flagged before they reach the model.
            </p>
          </div>
          {conflicts.length > 0 ? (
            <Badge tone="accent">
              <AlertTriangle className="size-3" />
              {conflicts.length} conflict{conflicts.length > 1 ? 's' : ''}
            </Badge>
          ) : (
            <Badge tone="success">
              <CheckCircle2 className="size-3" />
              No conflicts
            </Badge>
          )}
        </div>
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-[240px_1fr_380px] gap-0 border-t border-line">
        <div className="overflow-y-auto border-r border-line bg-sidebar p-3">
          <SectionLabel className="mb-2 px-1">Layers · low → high precedence</SectionLabel>
          {ordered.map((l, i) => (
            <button
              key={l.id}
              onClick={() => s.setInstrLayer(l.id)}
              aria-current={l.id === layer.id}
              className={cx(
                'mb-1 w-full rounded-lg border px-3 py-2.5 text-left',
                l.id === layer.id ? 'border-line bg-surface shadow-card' : 'border-transparent hover:bg-hover'
              )}
            >
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <span className="font-mono text-[10.5px] text-muted">{i + 1}</span>
                {l.name}
                {bodies[l.id] !== saved[l.id] && <span className="size-1.5 rounded-full bg-accent" aria-label="unsaved" />}
              </div>
              <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted">{l.file}</div>
            </button>
          ))}
        </div>
        <div className="flex min-h-0 flex-col">
          <div className="flex h-11 items-center gap-2 border-b border-line px-4">
            <FileText className="size-4 text-muted" />
            <span className="truncate font-mono text-[12px]">{layer.file}</span>
            <Badge tone={LAYER_TONE[layer.id]}>{layer.scope}</Badge>
            <div className="flex-1" />
            <Button
              size="sm"
              variant="ghost"
              icon={<RotateCcw className="size-3.5" />}
              disabled={!dirty}
              onClick={() => setBodies((b) => ({ ...b, [layer.id]: saved[layer.id] }))}
            >
              Revert
            </Button>
            <Button size="sm" variant="primary" disabled={!dirty} loading={saving} onClick={() => void handleSave()}>
              Save
            </Button>
          </div>
          <textarea
            value={bodies[layer.id] ?? ''}
            onChange={(e) => setBodies((b) => ({ ...b, [layer.id]: e.target.value }))}
            spellCheck={false}
            aria-label={`${layer.name} instructions`}
            className="min-h-0 flex-1 resize-none bg-bg p-5 font-mono text-[13px] leading-[1.8] outline-none"
          />
        </div>
        <div className="overflow-y-auto border-l border-line bg-sidebar/60 p-4">
          {conflicts.length > 0 && (
            <Card
              title={
                <span className="flex items-center gap-2 text-accent-fg">
                  <AlertTriangle className="size-4" />
                  Conflicts
                </span>
              }
              className="mb-4"
            >
              {conflicts.map((c, i) => (
                <div key={i} className="mb-3 text-[12.5px] last:mb-0">
                  <div className="flex items-start gap-2">
                    <Badge tone="success">wins</Badge>
                    <span>
                      <span className="text-muted">{c.winner.layer}:</span> {c.winner.text}
                    </span>
                  </div>
                  <div className="mt-1 flex items-start gap-2">
                    <Badge>overridden</Badge>
                    <span className="line-through decoration-muted">
                      <span className="text-muted">{c.loser.layer}:</span> {c.loser.text}
                    </span>
                  </div>
                </div>
              ))}
            </Card>
          )}
          <Card
            title={
              <span className="flex items-center gap-2">
                <GitMerge className="size-4 text-muted" />
                Effective rules for {s.project.name}
              </span>
            }
            padded={false}
          >
            <ul className="divide-y divide-line">
              {effective.map((r, i) => (
                <li key={i} className={cx('flex items-start gap-2 px-4 py-2 text-[12.5px]', r.overridden && 'opacity-60')}>
                  <Badge tone={LAYER_TONE[r.layer]} className="mt-px shrink-0">
                    {r.layer}
                  </Badge>
                  <span className={cx(r.overridden && 'line-through')}>{r.text}</span>
                </li>
              ))}
            </ul>
            <div className="border-t border-line px-4 py-2 text-[11px] text-muted">
              This merged list is what “Project instructions” contains in the context window.
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
