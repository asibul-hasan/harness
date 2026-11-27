import type { FlowNode } from '../../data'

export type Target = { cond: string; branch: 'yes' | 'no' } | null // null = main chain

let seq = 0
export const nid = () => `node-${Date.now().toString(36)}-${++seq}`

export const TRIGGERS = [
  { type: 'schedule', label: 'Schedule', detail: 'Every day at 02:00' },
  { type: 'webhook', label: 'Webhook', detail: 'POST /hooks/forge/…' },
  { type: 'github', label: 'GitHub event', detail: 'pull_request.opened' },
  { type: 'file', label: 'File change', detail: 'src/**/*.ts' },
  { type: 'manual', label: 'Manual', detail: 'Run from Aidly AI or ⌘K' },
] as const

export const ACTIONS = [
  { type: 'agent', label: 'Run agent', detail: 'Reviewer · Claude Sonnet 4.5' },
  { type: 'skill', label: 'Run skill', detail: '/code-review' },
  { type: 'mcp', label: 'MCP tool', detail: 'github.search_issues' },
  { type: 'notify', label: 'Notify', detail: 'Desktop notification' },
] as const

export const make = (kind: FlowNode['kind'], type: string, label: string, detail: string): FlowNode =>
  kind === 'condition' ? { id: nid(), kind, type, label, detail, yes: [], no: [] } : { id: nid(), kind, type, label, detail }

/** Insert into the main chain or into a condition branch. */
export function insert(nodes: FlowNode[], target: Target, node: FlowNode): FlowNode[] {
  if (!target) return [...nodes, node]
  return nodes.map((n) =>
    n.id === target.cond ? { ...n, [target.branch]: [...(n[target.branch] ?? []), node] } : n.kind === 'condition' ? { ...n, yes: insert(n.yes ?? [], target, node), no: insert(n.no ?? [], target, node) } : n,
  )
}

export function remove(nodes: FlowNode[], id: string): FlowNode[] {
  return nodes.filter((n) => n.id !== id).map((n) => (n.kind === 'condition' ? { ...n, yes: remove(n.yes ?? [], id), no: remove(n.no ?? [], id) } : n))
}

export function update(nodes: FlowNode[], id: string, patch: Partial<FlowNode>): FlowNode[] {
  return nodes.map((n) => (n.id === id ? { ...n, ...patch } : n.kind === 'condition' ? { ...n, yes: update(n.yes ?? [], id, patch), no: update(n.no ?? [], id, patch) } : n))
}

export function move(nodes: FlowNode[], id: string, dir: -1 | 1): FlowNode[] {
  const i = nodes.findIndex((n) => n.id === id)
  // Never move an action above the trigger (index 0 in the main chain).
  if (i >= 0) {
    const j = i + dir
    if (j < 0 || j >= nodes.length || nodes[j].kind === 'trigger' || nodes[i].kind === 'trigger') return nodes
    const copy = [...nodes]
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
    return copy
  }
  return nodes.map((n) => (n.kind === 'condition' ? { ...n, yes: move(n.yes ?? [], id, dir), no: move(n.no ?? [], id, dir) } : n))
}

export function find(nodes: FlowNode[], id: string | null): FlowNode | undefined {
  for (const n of nodes) {
    if (n.id === id) return n
    const hit = find([...(n.yes ?? []), ...(n.no ?? [])], id)
    if (hit) return hit
  }
}

export const countActions = (nodes: FlowNode[]): number => nodes.reduce((a, n) => a + (n.kind === 'trigger' ? 0 : 1) + countActions([...(n.yes ?? []), ...(n.no ?? [])]), 0)

export const triggerSummary = (n?: FlowNode) => (n ? `${n.label} · ${n.detail}` : 'No trigger')

/**
 * Deterministic natural-language → workflow draft. Real builds would call the model; the
 * prototype maps common phrases so the flow is predictable and testable.
 */
export function draftFromText(text: string): { name: string; nodes: FlowNode[] } {
  const t = text.toLowerCase()
  const trigger =
    /pull request|\bpr\b/.test(t) ? make('trigger', 'github', 'GitHub event', 'pull_request.opened')
    : /webhook/.test(t) ? make('trigger', 'webhook', 'Webhook', 'POST /hooks/forge/new')
    : /file|docs? change|on save/.test(t) ? make('trigger', 'file', 'File change', 'docs/**/*.md')
    : /every|daily|night|weekly|monday|morning|\d{1,2}\s?(am|pm)|at \d/.test(t) ? make('trigger', 'schedule', 'Schedule', /week|monday/.test(t) ? 'Mondays at 09:00' : 'Every day at 02:00')
    : make('trigger', 'manual', 'Manual', 'Run from Aidly AI or ⌘K')

  const steps: FlowNode[] = []
  if (/review/.test(t)) steps.push(make('action', 'agent', 'Run agent', 'Reviewer · Claude Sonnet 4.5'))
  if (/audit|scan|vulnerab|cve|dependenc/.test(t)) steps.push(make('action', 'skill', 'Run skill', '/dependency-audit'))
  if (/test/.test(t)) steps.push(make('action', 'skill', 'Run skill', '/test-writer'))
  if (/summar|report/.test(t)) steps.push(make('action', 'skill', 'Run skill', '/usage-report'))

  const issue = make('action', 'mcp', 'MCP tool', 'github.create_issue')
  const notify = make('action', 'notify', 'Notify', /slack/.test(t) ? 'Slack · #eng' : /email/.test(t) ? 'Email' : 'Desktop notification')
  if (/\bif\b/.test(t)) {
    const cond = make('condition', 'condition', 'If critical findings', 'result.critical > 0')
    cond.yes = [/issue/.test(t) ? issue : notify]
    cond.no = /issue/.test(t) && /notify|tell|slack|email/.test(t) ? [notify] : []
    steps.push(cond)
  } else {
    if (/issue/.test(t)) steps.push(issue)
    if (/notify|tell me|slack|email|ping/.test(t)) steps.push(notify)
  }
  if (!steps.length) steps.push(make('action', 'agent', 'Run agent', 'General agent · GPT-5'))

  const name = text.trim().replace(/^(every|when|on)\s+/i, '').split(/[,.]/)[0].slice(0, 48)
  return { name: name.charAt(0).toUpperCase() + name.slice(1), nodes: [trigger, ...steps] }
}
