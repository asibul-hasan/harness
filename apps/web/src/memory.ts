// Shared memory/context fixtures used by the chat inspector and the Memory & Context screen.
// `src` / `origin` let every context item be traced back to where it came from.

import type { Route } from './data'

export type ContextPart = { k: string; t: number; c: string; src: string; origin: { route: Route; ref: string }; sample: string }

export const CONTEXT_PARTS: ContextPart[] = [
  { k: 'System instructions', t: 3_200, c: '#64748B', src: 'harness/system.md · v14', origin: { route: 'instructions', ref: 'global' }, sample: 'You are Aidly AI, a coding agent. Work inside the active project root only…' },
  { k: 'Project instructions', t: 4_800, c: '#8B5CF6', src: 'PrideERP/AGENTS.md', origin: { route: 'instructions', ref: 'project' }, sample: '- Use pnpm, never npm.\n- All money values are integer cents.' },
  { k: 'Relevant memory', t: 9_600, c: '#22C55E', src: 'memory://prj-pride · 12 entries', origin: { route: 'memory', ref: 'project' }, sample: 'Money values are stored as integer cents. Bank lines post 1–3 days late…' },
  { k: 'Summary tree (L2–L3)', t: 18_400, c: '#F59E0B', src: '3 summaries · 38 messages', origin: { route: 'memory', ref: 'tree' }, sample: 'S3 · Session goal: ledger reconciliation… S2.1 · Explored ledger module…' },
  { k: 'Conversation history', t: 71_000, c: '#3B82F6', src: '14 recent messages', origin: { route: 'memory', ref: 'logs' }, sample: 'Turns 13–26 verbatim (user, assistant, tool results).' },
  { k: 'Retrieved messages', t: 6_200, c: '#06B6D4', src: '2 originals pulled from S1.2', origin: { route: 'memory', ref: 'tree' }, sample: 'M9 · “Use 0.01 as the default tolerance, but make it configurable…”' },
  { k: 'Tool definitions', t: 21_400, c: '#EC4899', src: '18 tools · 3 servers', origin: { route: 'mcp', ref: '' }, sample: 'github.search_issues(repo, query) · filesystem.read_file(path) · …' },
  { k: 'Tool outputs', t: 31_800, c: '#EF4444', src: '6 results', origin: { route: 'chat', ref: '' }, sample: '#482 Reconcile bank lines (open) · export { postEntry } from …' },
  { k: 'New user message', t: 1_600, c: '#CBD5E1', src: 'Turn 27', origin: { route: 'chat', ref: '' }, sample: 'Push the branch once tests pass.' },
]

export type MemNode = { id: string; title: string; level: string; tokens: number; inCtx: boolean; children?: MemNode[]; text?: string; who?: string; summary?: string; compacted?: string }

export const TREE: MemNode[] = [
  {
    id: 'S3', title: 'Session goal: ledger reconciliation for PrideERP', level: 'L3', tokens: 2_100, inCtx: true, compacted: '42 min ago', summary: 'User wants a reconciliation endpoint matching bank lines to invoices by amount + reference with a configurable FX tolerance. Ledger posting lives in post.ts; date-window matching was explicitly rejected.',
    children: [
      {
        id: 'S2.1', title: 'Explored ledger module & bank import format', level: 'L2', tokens: 1_800, inCtx: true, compacted: '42 min ago', summary: 'Mapped src/ledger: postEntry() writes ledger_entries transactionally; no reconcile path exists. Default FX tolerance agreed at 0.01, per-company override.',
        children: [
          { id: 'S1.1', title: 'Read src/ledger/*, found no reconcile path', level: 'L1', tokens: 640, inCtx: false, compacted: '1 h ago', summary: 'Posting logic is in post.ts → postEntry(). Reconciliation should read ledger_entries, not invoices.', children: [
            { id: 'M4', title: 'Where is posting logic?', level: 'msg', tokens: 120, inCtx: false, who: 'You', text: 'Where does the ledger actually post entries? I want to hook reconciliation in after posting.' },
            { id: 'M5', title: 'Posting lives in post.ts', level: 'msg', tokens: 410, inCtx: false, who: 'Aidly AI · GPT-5', text: 'Posting lives in src/ledger/post.ts → postEntry(). It writes to ledger_entries inside a transaction; reconciliation should read from there, not from invoices directly.' },
          ] },
          { id: 'S1.2', title: 'Agreed FX tolerance of 0.01 (issue #477)', level: 'L1', tokens: 520, inCtx: true, compacted: '1 h ago', summary: 'Tolerance 0.01 by default, configurable per company, to fix EUR→USD rounding failures in #477.', children: [
            { id: 'M9', title: 'Tolerance decision', level: 'msg', tokens: 180, inCtx: true, who: 'You', text: 'Use 0.01 as the default tolerance, but make it configurable per company. EUR→USD rounding is what keeps breaking #477.' },
          ] },
        ],
      },
      { id: 'S2.2', title: 'Rejected approach: matching by date window', level: 'L2', tokens: 1_200, inCtx: true, compacted: '42 min ago', summary: 'Date windows are unreliable: banks post 1–3 days late and weekends widen the gap. Match on amount + reference first.', children: [
        { id: 'M14', title: 'Date windows are unreliable', level: 'msg', tokens: 260, inCtx: false, who: 'You', text: 'Do not match by date window — banks post 1–3 days late and weekends make it worse. Amount + reference first.' },
      ] },
    ],
  },
]


export type MemoryEntry = { id: string; text: string; project: string; source: string; kind: 'fact' | 'decision' | 'preference' | 'constraint'; pinned: boolean; uses: number; added: string }

export const MEMORY_SEED: MemoryEntry[] = [
  { id: 'MEM-41', text: 'Money values are stored as integer cents — never floats.', project: 'prj-pride', source: 'SES-000098 · M3', kind: 'constraint', pinned: true, uses: 212, added: '3 weeks ago' },
  { id: 'MEM-52', text: 'Bank lines post 1–3 days late; never match by date window.', project: 'prj-pride', source: 'SES-000123 · M14', kind: 'decision', pinned: false, uses: 9, added: '1 h ago' },
  { id: 'MEM-53', text: 'FX tolerance defaults to 0.01, configurable per company (#477).', project: 'prj-pride', source: 'SES-000124 · M9', kind: 'decision', pinned: false, uses: 4, added: '42 min ago' },
  { id: 'MEM-37', text: 'Payroll module is owned by @maria — ask before refactoring.', project: 'prj-pride', source: 'SES-000071 · M22', kind: 'fact', pinned: true, uses: 31, added: '1 month ago' },
  { id: 'MEM-60', text: 'Provider adapters must not import UI code; core stays client-independent.', project: 'prj-harness', source: 'SES-000121 · M5', kind: 'constraint', pinned: true, uses: 18, added: '3 h ago' },
  { id: 'MEM-61', text: 'Prefer explicit Result types over thrown errors in the harness core.', project: 'prj-harness', source: 'SES-000102 · M11', kind: 'preference', pinned: false, uses: 7, added: '2 weeks ago' },
  { id: 'MEM-70', text: 'Docs are written in MDX; images live in public/docs.', project: 'prj-site', source: 'SES-000118 · M2', kind: 'fact', pinned: false, uses: 3, added: 'Yesterday' },
]

export const KNOWLEDGE = [
  { id: 'K1', name: 'ledger-spec.pdf', kind: 'PDF', size: '1.8 MB', chunks: 64, status: 'indexed', updated: 'Today', project: 'PrideERP' },
  { id: 'K2', name: 'Bank statement format (MT940)', kind: 'URL', size: '—', chunks: 22, status: 'indexed', updated: '3 d ago', project: 'PrideERP' },
  { id: 'K3', name: 'docs/architecture.md', kind: 'Markdown', size: '42 KB', chunks: 18, status: 'stale', updated: '2 weeks ago', project: 'PrideERP' },
  { id: 'K4', name: 'From Copilot to a Harness.pdf', kind: 'PDF', size: '3.2 MB', chunks: 97, status: 'indexed', updated: '1 week ago', project: 'Global' },
  { id: 'K5', name: 'payroll-rules-2025.xlsx', kind: 'Sheet', size: '640 KB', chunks: 0, status: 'indexing', updated: 'Now', project: 'PrideERP' },
]

export const SESSION_LOGS = [
  { id: 'SES-000124', title: 'Ledger reconciliation endpoint', msgs: 52, compactions: 2, tools: 18, children: 3, started: 'Today 13:02' },
  { id: 'SES-000123', title: 'Invoice UUID migration plan', msgs: 31, compactions: 1, tools: 9, children: 1, started: 'Today 11:40' },
  { id: 'SES-000121', title: 'Provider adapter design review', msgs: 88, compactions: 3, tools: 27, children: 4, started: 'Today 09:15' },
  { id: 'SES-000118', title: 'Hero copy variations', msgs: 12, compactions: 0, tools: 0, children: 0, started: 'Yesterday' },
]

export type InstructionLayer = { id: 'global' | 'project' | 'path' | 'session'; name: string; file: string; scope: string; body: string }

export const INSTRUCTION_LAYERS: InstructionLayer[] = [
  { id: 'global', name: 'Global', file: '~/.forge/instructions.md', scope: 'All projects', body: `- Work only inside the active project root.
- Never run destructive commands without approval.
- Prefer small, reviewable diffs.
- Use npm for installs.` },
  { id: 'project', name: 'Project · PrideERP', file: '~/work/pride-erp/AGENTS.md', scope: 'PrideERP', body: `- Use pnpm, never npm.
- All money values are integer cents.
- Migrations must be reversible; run them only with approval.
- Tests live next to sources as *.test.ts.` },
  { id: 'path', name: 'Path · src/ledger/**', file: 'src/ledger/AGENTS.md', scope: 'src/ledger/**', body: `- Reconciliation reads ledger_entries, never invoices directly.
- Every public function needs a unit test.` },
  { id: 'session', name: 'Session override', file: 'SES-000124', scope: 'This session only', body: `- Keep the API shape identical to /payments/match.` },
]

export type Conflict = { winner: { layer: string; text: string }; loser: { layer: string; text: string }; subject: string }

export const rulesOf = (body: string) => body.split('\n').map((l) => l.replace(/^[-*]\s*/, '').trim()).filter(Boolean)

/**
 * Detects "never X" in a higher-precedence layer contradicting "use X" in a lower one.
 * The higher layer wins; the lower rule is marked overridden.
 */
export function detectConflicts(layers: { id: string; name: string; body: string }[]): Conflict[] {
  const out: Conflict[] = []
  layers.forEach((hi, hiIdx) => {
    for (const rule of rulesOf(hi.body)) {
      const m = rule.match(/never (\w+)/i)
      if (!m) continue
      const subject = m[1].toLowerCase()
      layers.slice(0, hiIdx).forEach((lo) => {
        for (const lr of rulesOf(lo.body)) {
          if (new RegExp(`\\buse ${subject}\\b`, 'i').test(lr)) out.push({ winner: { layer: hi.name, text: rule }, loser: { layer: lo.name, text: lr }, subject })
        }
      })
    }
  })
  return out
}

