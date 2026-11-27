// Illustrative data. A real build reads these from the harness core (provider
// responses, execution telemetry, memory store) — the UI only renders them.

export type Route =
  | 'overview'
  | 'chat'
  | 'working'
  | 'automations'
  | 'projects'
  | 'repositories'
  | 'mcp'
  | 'skills'
  | 'memory'
  | 'instructions'
  | 'analytics'
  | 'permissions'
  | 'settings'
  | 'design'

export type Status = 'running' | 'waiting' | 'queued' | 'completed' | 'failed' | 'paused'

export const MODELS = [
  { id: 'gpt-5', label: 'GPT-5', provider: 'OpenAI', ctx: 400_000, inRate: 1.25, outRate: 10 },
  { id: 'claude-sonnet', label: 'Claude Sonnet 4.5', provider: 'Anthropic', ctx: 200_000, inRate: 3, outRate: 15 },
  { id: 'gemini-pro', label: 'Gemini 2.5 Pro', provider: 'Google', ctx: 1_000_000, inRate: 1.25, outRate: 10 },
  { id: 'qwen-local', label: 'Qwen3 Coder (local)', provider: 'Ollama', ctx: 128_000, inRate: 0, outRate: 0 },
]

export type Model = (typeof MODELS)[number]

export const PROJECTS = [
  {
    id: 'prj-pride',
    name: 'PrideERP',
    desc: 'Inventory, invoicing and payroll platform',
    root: '~/work/pride-erp',
    remote: 'git@github.com:pride/erp.git',
    branch: 'feat/invoice-ledger',
    identity: 'dev@pride.io',
    color: '#F59E0B',
    health: 'healthy',
    last: '4 min ago',
  },
  {
    id: 'prj-harness',
    name: 'forge-harness',
    desc: 'Portable agent harness core',
    root: '~/oss/forge-harness',
    remote: 'git@github.com:me/forge-harness.git',
    branch: 'main',
    identity: 'me@personal.dev',
    color: '#3B82F6',
    health: 'healthy',
    last: '2 h ago',
  },
  {
    id: 'prj-site',
    name: 'atlas-site',
    desc: 'Marketing site and docs',
    root: '~/work/atlas-site',
    remote: 'git@github.com:atlas/site.git',
    branch: 'main',
    identity: 'dev@atlas.co',
    color: '#22C55E',
    health: 'warning',
    last: 'Yesterday',
  },
]

export type Project = (typeof PROJECTS)[number]

export type Agent = {
  id: string
  name: string
  role: string
  model: string
  status: Status
  progress: number
  tokens: number
  step: string
  result?: string // summary returned to the parent once the child completes
  children?: Agent[]
}

export type Task = {
  id: string
  name: string
  project: string
  agent: string
  model: string
  step: string
  progress: number
  tokens: number
  budget: number
  elapsed: string
  status: Status
  started: number // minutes ago, for timeline
  duration: number // minutes
}

export const TASKS: Task[] = [
  { id: 'TSK-218', name: 'Add ledger reconciliation endpoint', project: 'PrideERP', agent: 'Orchestrator', model: 'Claude Sonnet 4.5', step: 'Build · writing tests', progress: 64, tokens: 182_400, budget: 400_000, elapsed: '18m', status: 'running', started: 22, duration: 30 },
  { id: 'TSK-217', name: 'Migrate invoices table to UUID keys', project: 'PrideERP', agent: 'Build', model: 'GPT-5', step: 'Awaiting approval · psql migrate', progress: 48, tokens: 96_200, budget: 250_000, elapsed: '11m', status: 'waiting', started: 14, duration: 16 },
  { id: 'TSK-216', name: 'Refactor provider adapter interface', project: 'forge-harness', agent: 'Orchestrator', model: 'GPT-5', step: 'Recon · reading adapters/', progress: 22, tokens: 41_900, budget: 300_000, elapsed: '6m', status: 'running', started: 8, duration: 24 },
  { id: 'TSK-215', name: 'Generate API docs for /payroll', project: 'PrideERP', agent: 'Docs', model: 'Gemini 2.5 Pro', step: 'Queued behind TSK-218', progress: 0, tokens: 0, budget: 120_000, elapsed: '—', status: 'queued', started: 0, duration: 10 },
  { id: 'TSK-214', name: 'Audit dependency licenses', project: 'atlas-site', agent: 'Recon', model: 'Qwen3 Coder (local)', step: 'Queued', progress: 0, tokens: 0, budget: 80_000, elapsed: '—', status: 'queued', started: 0, duration: 8 },
  { id: 'TSK-213', name: 'Fix flaky payroll rounding test', project: 'PrideERP', agent: 'Verify', model: 'Claude Sonnet 4.5', step: 'Verified · 214 tests passed', progress: 100, tokens: 58_100, budget: 150_000, elapsed: '9m', status: 'completed', started: 55, duration: 9 },
  { id: 'TSK-212', name: 'Summarize session compaction strategy', project: 'forge-harness', agent: 'Research', model: 'GPT-5', step: 'Completed', progress: 100, tokens: 33_800, budget: 100_000, elapsed: '4m', status: 'completed', started: 70, duration: 4 },
  { id: 'TSK-211', name: 'Deploy preview for atlas-site', project: 'atlas-site', agent: 'DevOps', model: 'GPT-5', step: 'Build failed · exit 1', progress: 72, tokens: 22_600, budget: 60_000, elapsed: '3m', status: 'failed', started: 40, duration: 3 },
]

export const AGENT_TREE: Agent = {
  id: 'a0',
  name: 'Orchestrator',
  role: 'Main agent',
  model: 'Claude Sonnet 4.5',
  status: 'running',
  progress: 64,
  tokens: 48_200,
  step: 'Coordinating build + verification',
  children: [
    { id: 'a1', name: 'Recon', role: 'Child · read-only', model: 'Gemini 2.5 Pro', status: 'completed', progress: 100, tokens: 31_400, step: 'Mapped 42 files, summarized to parent' },
    {
      id: 'a2',
      name: 'Build',
      role: 'Child · write',
      model: 'Claude Sonnet 4.5',
      status: 'running',
      progress: 58,
      tokens: 74_900,
      step: 'Implementing endpoint',
      children: [
        { id: 'a21', name: 'Backend', role: 'Grandchild', model: 'Claude Sonnet 4.5', status: 'running', progress: 70, tokens: 18_300, step: 'src/ledger/reconcile.ts' },
        { id: 'a22', name: 'Frontend', role: 'Grandchild', model: 'GPT-5', status: 'queued', progress: 0, tokens: 0, step: 'Waiting for API contract' },
      ],
    },
    { id: 'a3', name: 'Verify', role: 'Child · test runner', model: 'Qwen3 Coder (local)', status: 'queued', progress: 0, tokens: 0, step: 'Runs after Build' },
  ],
}

export const SESSIONS = [
  { id: 'SES-000124', title: 'Ledger reconciliation endpoint', project: 'PrideERP', model: 'GPT-5', when: 'Now', tokens: 153_200 },
  { id: 'SES-000123', title: 'Invoice UUID migration plan', project: 'PrideERP', model: 'Claude Sonnet 4.5', when: '1 h ago', tokens: 88_400 },
  { id: 'SES-000121', title: 'Provider adapter design review', project: 'forge-harness', model: 'GPT-5', when: '3 h ago', tokens: 212_000 },
  { id: 'SES-000118', title: 'Hero copy variations', project: 'atlas-site', model: 'Gemini 2.5 Pro', when: 'Yesterday', tokens: 19_700 },
  { id: 'SES-000115', title: 'Payroll rounding bug triage', project: 'PrideERP', model: 'Claude Sonnet 4.5', when: 'Mon', tokens: 64_100 },
]

export type Risk = 'normal' | 'warning' | 'critical'
export type Approval = { id: string; action: string; target: string; tool: string; project: string; risk: Risk; command: string; agent: string }

export const APPROVALS: Approval[] = [
  { id: 'APR-31', action: 'Run database migration', target: 'pride_erp_dev · invoices', tool: 'terminal.exec', project: 'PrideERP', risk: 'critical', command: 'pnpm prisma migrate deploy --schema ./db/schema.prisma', agent: 'Build · TSK-217' },
  { id: 'APR-30', action: 'Push branch to remote', target: 'origin/feat/invoice-ledger', tool: 'git.push', project: 'PrideERP', risk: 'warning', command: 'git push origin feat/invoice-ledger', agent: 'Orchestrator · TSK-218' },
]

/** Samples used by the Permissions screen to preview each approval-dialog variant. */
export const APPROVAL_SAMPLES: Approval[] = [
  { id: 'DEMO-N', action: 'Read environment template', target: '.env.example', tool: 'filesystem.read_file', project: 'PrideERP', risk: 'normal', command: 'read_file { "path": ".env.example" }', agent: 'Recon · TSK-216' },
  { id: 'DEMO-W', action: 'Open pull request', target: 'pride/erp · main ← feat/invoice-ledger', tool: 'github.create_pull_request', project: 'PrideERP', risk: 'warning', command: 'create_pull_request { "base": "main", "head": "feat/invoice-ledger" }', agent: 'Orchestrator · TSK-218' },
  { id: 'DEMO-C', action: 'Delete build artifacts', target: '~/work/pride-erp/dist (2.1 GB)', tool: 'terminal.exec', project: 'PrideERP', risk: 'critical', command: 'rm -rf ./dist ./node_modules/.cache', agent: 'DevOps · TSK-211' },
]

export type AuditEntry = { id: string; at: string; actor: string; action: string; target: string; tool: string; risk: Risk; decision: 'once' | 'session' | 'deny' | 'auto' }

export const AUDIT_SEED: AuditEntry[] = [
  { id: 'AUD-118', at: 'Today 13:58', actor: 'Build · TSK-217', action: 'Open pull request', target: 'pride/erp', tool: 'github.create_pull_request', risk: 'warning', decision: 'deny' },
  { id: 'AUD-117', at: 'Today 13:41', actor: 'Recon · TSK-216', action: 'Read file', target: 'src/adapters/openai.ts', tool: 'filesystem.read_file', risk: 'normal', decision: 'auto' },
  { id: 'AUD-116', at: 'Today 12:07', actor: 'Verify · TSK-213', action: 'Run tests', target: 'pnpm vitest run', tool: 'terminal.exec', risk: 'warning', decision: 'session' },
  { id: 'AUD-115', at: 'Yesterday 18:22', actor: 'DevOps · TSK-209', action: 'Force push', target: 'origin/main', tool: 'git.push', risk: 'critical', decision: 'deny' },
  { id: 'AUD-114', at: 'Yesterday 17:03', actor: 'Build · TSK-208', action: 'Write file', target: 'src/payroll/round.ts', tool: 'filesystem.write_file', risk: 'warning', decision: 'once' },
]

export type FlowNode = {
  id: string
  kind: 'trigger' | 'action' | 'condition'
  type: string
  label: string
  detail: string
  yes?: FlowNode[]
  no?: FlowNode[]
}

export type Automation = {
  id: string
  name: string
  project: string
  status: 'active' | 'paused' | 'failed'
  trigger: string
  next: string
  lastRun: string
  runs: number
  successRate: number
  nodes: FlowNode[]
  retry: { attempts: number; backoff: 'fixed' | 'exponential' }
  writeNeedsApproval: boolean
  budget: number
}

export const AUTOMATION_SEED: Automation[] = [
  {
    id: 'AUT-1', name: 'Nightly dependency audit', project: 'PrideERP', status: 'active', trigger: 'Schedule · 02:00 daily', next: 'in 6 h', lastRun: 'Today 02:00 · ok', runs: 41, successRate: 98,
    nodes: [
      { id: 'n1', kind: 'trigger', type: 'schedule', label: 'Schedule', detail: 'Every day at 02:00' },
      { id: 'n2', kind: 'action', type: 'skill', label: 'Run skill', detail: '/dependency-audit' },
      { id: 'n3', kind: 'condition', type: 'condition', label: 'If critical CVEs found', detail: 'result.critical > 0',
        yes: [{ id: 'n4', kind: 'action', type: 'mcp', label: 'MCP tool', detail: 'github.create_issue' }],
        no: [{ id: 'n5', kind: 'action', type: 'notify', label: 'Notify', detail: 'Desktop · summary only' }] },
    ],
    retry: { attempts: 3, backoff: 'exponential' }, writeNeedsApproval: true, budget: 60_000,
  },
  {
    id: 'AUT-2', name: 'PR review on open', project: 'PrideERP', status: 'active', trigger: 'GitHub · pull_request.opened', next: 'On event', lastRun: '2 h ago · ok', runs: 132, successRate: 96,
    nodes: [
      { id: 'm1', kind: 'trigger', type: 'github', label: 'GitHub event', detail: 'pull_request.opened · pride/erp' },
      { id: 'm2', kind: 'action', type: 'agent', label: 'Run agent', detail: 'Reviewer · Claude Sonnet 4.5' },
      { id: 'm3', kind: 'action', type: 'mcp', label: 'MCP tool', detail: 'github.create_review (comment)' },
    ],
    retry: { attempts: 2, backoff: 'fixed' }, writeNeedsApproval: false, budget: 120_000,
  },
  {
    id: 'AUT-3', name: 'Weekly usage report', project: 'forge-harness', status: 'paused', trigger: 'Schedule · Mon 09:00', next: 'Paused', lastRun: 'Mon 09:00 · ok', runs: 12, successRate: 100,
    nodes: [
      { id: 'w1', kind: 'trigger', type: 'schedule', label: 'Schedule', detail: 'Mondays at 09:00' },
      { id: 'w2', kind: 'action', type: 'skill', label: 'Run skill', detail: '/usage-report' },
      { id: 'w3', kind: 'action', type: 'notify', label: 'Notify', detail: 'Email · me@personal.dev' },
    ],
    retry: { attempts: 1, backoff: 'fixed' }, writeNeedsApproval: true, budget: 30_000,
  },
  {
    id: 'AUT-4', name: 'Rebuild docs on change', project: 'atlas-site', status: 'failed', trigger: 'File change · docs/**/*.md', next: 'On event', lastRun: '38 min ago · failed', runs: 77, successRate: 84,
    nodes: [
      { id: 'd1', kind: 'trigger', type: 'file', label: 'File change', detail: 'docs/**/*.md' },
      { id: 'd2', kind: 'action', type: 'mcp', label: 'MCP tool', detail: 'terminal.exec · pnpm docs:build' },
    ],
    retry: { attempts: 3, backoff: 'exponential' }, writeNeedsApproval: true, budget: 20_000,
  },
]

export const AUTOMATIONS = AUTOMATION_SEED.slice(0, 3).map((a) => ({ name: a.name, trigger: a.trigger, next: a.next, status: a.status }))

export const MCP_SERVERS = [
  {
    id: 'github',
    name: 'GitHub',
    status: 'connected',
    transport: 'stdio',
    latency: 182,
    tools: [
      { name: 'search_issues', perm: 'read', desc: 'Search issues and PRs in a repository', args: { repo: 'pride/erp', query: 'is:open label:ledger' } },
      { name: 'get_pull_request', perm: 'read', desc: 'Fetch a pull request with diff stats', args: { repo: 'pride/erp', number: 482 } },
      { name: 'create_pull_request', perm: 'write', desc: 'Open a new pull request', args: { repo: 'pride/erp', head: 'feat/invoice-ledger', base: 'main', title: 'Add ledger reconciliation' } },
    ],
  },
  {
    id: 'fs',
    name: 'Filesystem',
    status: 'connected',
    transport: 'stdio',
    latency: 6,
    tools: [
      { name: 'read_file', perm: 'read', desc: 'Read a file inside the project root', args: { path: 'src/ledger/reconcile.ts' } },
      { name: 'write_file', perm: 'write', desc: 'Write a file inside the project root', args: { path: 'src/ledger/reconcile.ts', content: '…' } },
    ],
  },
  {
    id: 'postgres',
    name: 'Postgres',
    status: 'connected',
    transport: 'http',
    latency: 41,
    tools: [{ name: 'query', perm: 'read', desc: 'Run a read-only SQL query', args: { sql: 'select count(*) from invoices where reconciled = false' } }],
  },
  { id: 'linear', name: 'Linear', status: 'error', transport: 'http', latency: 0, tools: [] },
  { id: 'browser', name: 'Browser', status: 'disconnected', transport: 'stdio', latency: 0, tools: [] },
]

export const SKILLS = [
  { name: 'api-endpoint', cat: 'Development', desc: 'Scaffold a typed REST endpoint with tests' },
  { name: 'db-migration', cat: 'Database', desc: 'Plan and write reversible migrations' },
  { name: 'code-review', cat: 'Code review', desc: 'Structured review against project rules' },
  { name: 'test-writer', cat: 'Testing', desc: 'Generate focused unit tests for a diff' },
  { name: 'release-notes', cat: 'Documentation', desc: 'Draft release notes from merged PRs' },
]

export const fmt = (n: number) => (n >= 1_000_000 ? (n / 1_000_000).toFixed(2) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n))
