import type {
  Agent,
  Approval,
  AuditEntry,
  Automation,
  Model,
  Project,
  Task,
} from '../data'
import type { ContextPart, InstructionLayer, MemNode, MemoryEntry } from '../memory'
import type {
  CompactionRecord,
  KnowledgeDocItem,
  LiveMcpServer,
  LiveMemoryBundle,
  LiveProvider,
  LiveRepo,
} from '../lib/api'
import type { ExecState, Msg } from '../screens/chat/types'
import type { StoreTestSeed } from '../store'

export const TEST_MODELS: Model[] = [
  { id: 'gpt-5', label: 'GPT-5', provider: 'OpenAI', ctx: 400_000, inRate: 1.25, outRate: 10 },
  { id: 'claude-sonnet', label: 'Claude Sonnet 4.5', provider: 'Anthropic', ctx: 200_000, inRate: 3, outRate: 15 },
  { id: 'gemini-pro', label: 'Gemini 2.5 Pro', provider: 'Google', ctx: 1_000_000, inRate: 1.25, outRate: 10 },
  { id: 'qwen-local', label: 'Qwen3 Coder (local)', provider: 'Ollama', ctx: 128_000, inRate: 0, outRate: 0 },
]

export const TEST_PROJECTS: Project[] = [
  {
    id: 'prj-main',
    name: 'aidly-workbench',
    desc: 'Portable engineering harness workspace',
    root: '~/Development/Personal/aidly-workbench',
    remote: 'git@github.com:test/aidly-workbench.git',
    branch: 'main',
    identity: 'dev@test.local',
    color: '#F59E0B',
    health: 'healthy',
    last: 'Just now',
  },
  {
    id: 'prj-api',
    name: 'api-service',
    desc: 'Backend API service',
    root: '~/Development/Personal/api-service',
    remote: 'git@github.com:test/api-service.git',
    branch: 'feat/sync',
    identity: 'dev@test.local',
    color: '#3B82F6',
    health: 'warning',
    last: '2 h ago',
  },
]

export const TEST_REPOS: LiveRepo[] = [
  {
    projectId: 'prj-main',
    projectName: 'aidly-workbench',
    projectColor: '#F59E0B',
    name: 'test/aidly-workbench',
    path: '~/Development/Personal/aidly-workbench',
    displayRoot: '~/Development/Personal/aidly-workbench',
    branch: 'main',
    ahead: 1,
    behind: 0,
    dirtyCount: 2,
    remote: 'git@github.com:test/aidly-workbench.git',
    lang: 'TypeScript',
    lastActivity: 'Just now',
    expectedEmail: 'dev@test.local',
    activeEmail: 'dev@test.local',
    identityMatch: true,
    remoteValid: true,
  },
]

export const TEST_TASKS: Task[] = [
  {
    id: 'TSK-101',
    name: 'Verify ledger reconciliation service',
    project: 'aidly-workbench',
    agent: 'Orchestrator',
    model: 'Claude Sonnet 4.5',
    step: 'Build · writing tests',
    progress: 64,
    tokens: 42_000,
    budget: 200_000,
    elapsed: '6m',
    status: 'running',
    started: 12,
    duration: 20,
  },
  {
    id: 'TSK-102',
    name: 'Run database migration',
    project: 'aidly-workbench',
    agent: 'Build',
    model: 'GPT-5',
    step: 'Awaiting approval',
    progress: 48,
    tokens: 18_000,
    budget: 100_000,
    elapsed: '4m',
    status: 'waiting',
    started: 8,
    duration: 10,
  },
]

export const TEST_AGENT_TREE: Agent = {
  id: 'a0',
  name: 'Orchestrator',
  role: 'Main agent',
  model: 'Claude Sonnet 4.5',
  status: 'running',
  progress: 64,
  tokens: 18_200,
  step: 'Coordinating verification',
  children: [
    { id: 'a1', name: 'Recon', role: 'Child · read-only', model: 'Gemini 2.5 Pro', status: 'completed', progress: 100, tokens: 12_400, step: 'Mapped workspace modules' },
    { id: 'a2', name: 'Build', role: 'Child · write', model: 'Claude Sonnet 4.5', status: 'running', progress: 50, tokens: 24_000, step: 'Implementing changes' },
  ],
}

export const TEST_APPROVALS: Approval[] = [
  {
    id: 'APR-31',
    action: 'Run database migration',
    target: 'dev_db · invoices',
    tool: 'terminal.exec',
    project: 'aidly-workbench',
    risk: 'critical',
    command: 'pnpm prisma migrate deploy --schema ./db/schema.prisma',
    agent: 'Build · TSK-102',
  },
  {
    id: 'APR-30',
    action: 'Push branch to remote',
    target: 'origin/main',
    tool: 'git.push',
    project: 'aidly-workbench',
    risk: 'warning',
    command: 'git push origin main',
    agent: 'Orchestrator · TSK-101',
  },
]

export const TEST_AUDIT: AuditEntry[] = [
  {
    id: 'AUD-101',
    at: 'Today 13:41',
    actor: 'Recon',
    action: 'Read file',
    target: 'src/index.ts',
    tool: 'filesystem.read_file',
    risk: 'normal',
    decision: 'auto',
  },
]

export const TEST_MCP_SERVERS: LiveMcpServer[] = [
  {
    id: 'agent-workspace',
    name: 'Agent Workspace MCP',
    status: 'connected',
    transport: 'stdio',
    latency: 8,
    tools: [
      { name: 'get_active_project', perm: 'read', desc: 'Identify active project', args: {} },
      { name: 'save_project_memory', perm: 'write', desc: 'Save project memory entry', args: { id: 'note', category: 'coding', information: '' } },
    ],
  },
  {
    id: 'workspace',
    name: 'Project Filesystem & Shell',
    status: 'connected',
    transport: 'stdio',
    latency: 2,
    tools: [
      { name: 'read_file', perm: 'read', desc: 'Read file inside project root', args: { path: 'AGENTS.md' } },
      { name: 'write_file', perm: 'write', desc: 'Write file inside project root', args: { path: 'notes.md', content: '' } },
    ],
  },
]

export const TEST_PROVIDERS: LiveProvider[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    status: 'ready',
    endpoint: 'https://api.openai.com/v1',
    keyHint: 'a91F',
    local: false,
    models: [
      {
        id: 'gpt-5',
        providerId: 'openai',
        provider: 'OpenAI',
        modelName: 'gpt-5',
        label: 'GPT-5',
        ctx: 400_000,
        inRate: 1.25,
        outRate: 10,
        caps: ['tools', 'vision', 'reasoning', 'cache'],
      },
    ],
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    status: 'ready',
    endpoint: 'https://api.anthropic.com/v1',
    keyHint: '7c2B',
    local: false,
    models: [
      {
        id: 'claude-sonnet',
        providerId: 'anthropic',
        provider: 'Anthropic',
        modelName: 'claude-sonnet-4-5',
        label: 'Claude Sonnet 4.5',
        ctx: 200_000,
        inRate: 3,
        outRate: 15,
        caps: ['tools', 'vision', 'cache'],
      },
    ],
  },
  {
    id: 'google',
    name: 'Google Gemini',
    status: 'not_configured',
    endpoint: 'https://generativelanguage.googleapis.com',
    keyHint: null,
    local: false,
    models: [
      {
        id: 'gemini-pro',
        providerId: 'google',
        provider: 'Google',
        modelName: 'gemini-2.5-pro',
        label: 'Gemini 2.5 Pro',
        ctx: 1_000_000,
        inRate: 1.25,
        outRate: 10,
        caps: ['tools', 'vision', 'reasoning'],
      },
    ],
  },
  {
    id: 'ollama',
    name: 'Ollama (local)',
    status: 'connected',
    endpoint: 'http://127.0.0.1:11434',
    keyHint: null,
    local: true,
    models: [
      {
        id: 'qwen-local',
        providerId: 'ollama',
        provider: 'Ollama',
        modelName: 'qwen3-coder',
        label: 'Qwen3 Coder (local)',
        ctx: 128_000,
        inRate: 0,
        outRate: 0,
        caps: ['tools'],
        local: true,
      },
    ],
  },
]

export const TEST_INSTRUCTION_LAYERS: InstructionLayer[] = [
  {
    id: 'global',
    name: 'Global',
    file: 'core/GLOBAL_RULES.md',
    scope: 'All projects',
    body: '- Work only inside the active project root.\n- Never run destructive commands without approval.\n- Use npm for installs.',
  },
  {
    id: 'project',
    name: 'Project · aidly-workbench',
    file: '~/Development/Personal/aidly-workbench/AGENTS.md',
    scope: 'aidly-workbench',
    body: '- Use pnpm, never npm.\n- Verify before push.',
  },
  {
    id: 'path',
    name: 'Path · src/**',
    file: '.agent/CONTEXT.md',
    scope: 'Repository context',
    body: '- Keep core types pure.',
  },
  {
    id: 'session',
    name: 'Session decisions',
    file: '.agent/DECISIONS.md',
    scope: 'ADRs',
    body: '- Track schema changes carefully.',
  },
]

export const TEST_TREE: MemNode[] = [
  {
    id: 'S3',
    title: 'Session goal: verify harness workflow',
    level: 'L3',
    tokens: 2_100,
    inCtx: true,
    compacted: '10 min ago',
    summary: 'Verified workflow and ledger posting logic.',
    children: [
      {
        id: 'S2.1',
        title: 'Explored ledger module',
        level: 'L2',
        tokens: 1_800,
        inCtx: true,
        compacted: '10 min ago',
        summary: 'Mapped src/ledger/post.ts and entry checks.',
        children: [
          {
            id: 'S1.1',
            title: 'Read source files',
            level: 'L1',
            tokens: 640,
            inCtx: false,
            compacted: '20 min ago',
            summary: 'Checked posting module.',
            children: [
              {
                id: 'M4',
                title: 'Where is posting logic?',
                level: 'msg',
                tokens: 120,
                inCtx: false,
                who: 'You',
                text: 'Where does the ledger actually post entries?',
              },
            ],
          },
        ],
      },
    ],
  },
]

export const TEST_COMPACTIONS: CompactionRecord[] = [
  { id: 'CMP-1', at: '10 min ago', summarizedCount: 12, savedTokens: 18_400, summaryId: 'S2.1' },
]

export const TEST_MEMORY: LiveMemoryBundle = {
  namespace: 'mem://personal/prj-main',
  privateDir: '~/.local/share/agent-memory/personal/prj-main',
  entries: [
    {
      id: 'MEM-1',
      text: 'All state-changing commands require Plan-First approval.',
      project: 'prj-main',
      source: 'AGENTS.md',
      kind: 'constraint',
      pinned: true,
      uses: 12,
      added: '2026-11-27',
    },
  ],
  pendingProposals: [],
  indexMd: '# Memory Index',
}

export const TEST_CONTEXT_PARTS: ContextPart[] = [
  {
    k: 'Global instructions',
    t: 3_200,
    c: '#64748B',
    src: 'core/GLOBAL_RULES.md',
    origin: { route: 'instructions', ref: 'global' },
    sample: 'Work only inside the active project root.',
  },
  {
    k: 'Project instructions',
    t: 4_800,
    c: '#8B5CF6',
    src: 'AGENTS.md',
    origin: { route: 'instructions', ref: 'project' },
    sample: '- Use pnpm, never npm.',
  },
  {
    k: 'Conversation history',
    t: 71_000,
    c: '#3B82F6',
    src: '6 recent messages',
    origin: { route: 'memory', ref: 'logs' },
    sample: 'Active turns.',
  },
]

export const TEST_KNOWLEDGE: KnowledgeDocItem[] = [
  {
    id: 'K1',
    name: 'AGENTS.md',
    kind: 'Markdown',
    size: '4.2 KB',
    chunks: 6,
    status: 'indexed',
    updated: '2026-11-27',
    project: 'aidly-workbench',
    path: '~/Development/Personal/aidly-workbench/AGENTS.md',
  },
]

export const TEST_CHAT_MSGS: Msg[] = [
  { id: 'm1', kind: 'user', text: 'Inspect active repository rules and pending approvals.', files: [] },
  { id: 'm2', kind: 'assistant', model: 'GPT-5', tokens: 420, text: 'Checking repository identity and pending gates.' },
  { id: 'ap', kind: 'approval', approvalId: 'APR-30' },
]

export const TEST_AUTOMATIONS: Automation[] = []

export const TEST_SESSIONS = [
  {
    id: 'SES-000124',
    title: 'Workspace verification session',
    project: 'aidly-workbench',
    model: 'GPT-5',
    when: 'Now',
    tokens: 153_200,
  },
]

export const DEFAULT_TEST_SEED: StoreTestSeed = {
  projects: TEST_PROJECTS,
  projectId: 'prj-main',
  models: TEST_MODELS,
  modelId: 'gpt-5',
  providers: TEST_PROVIDERS,
  mcpServers: TEST_MCP_SERVERS,
  approvals: TEST_APPROVALS,
  audit: TEST_AUDIT,
  tasks: TEST_TASKS,
  agentTree: TEST_AGENT_TREE,
  automations: TEST_AUTOMATIONS,
  sessions: TEST_SESSIONS,
  instructions: TEST_INSTRUCTION_LAYERS,
  memory: TEST_MEMORY,
  knowledge: TEST_KNOWLEDGE,
  contextParts: TEST_CONTEXT_PARTS,
  summaryTree: TEST_TREE,
  compactions: TEST_COMPACTIONS,
  initialChatMsgs: TEST_CHAT_MSGS,
  initialChatState: 'approval' as ExecState,
  repos: TEST_REPOS,
  projectFiles: ['AGENTS.md', 'package.json'],
  simulateOfflineChat: true,
  usage: {
    input: 124_800,
    output: 28_400,
    cached: 61_200,
    reasoning: 9_800,
    context: 168_000,
    children: 31_400,
    lifetime: 18_420_000,
  },
}
