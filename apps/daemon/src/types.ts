import type { ActionPlan, ProjectManifest, VerificationReport } from '@workbench/agent-workspace-mcp/core'

export type AgentMode = 'Chat' | 'Plan' | 'Agent'
export type PermMode = 'Ask every time' | 'Allow approved' | 'Restricted' | 'Custom'
export type Decision = 'once' | 'session' | 'deny'
export type ExecState =
  | 'idle'
  | 'generating'
  | 'tool'
  | 'approval'
  | 'agents'
  | 'compaction'
  | 'completed'
  | 'interrupted'
  | 'failed'

export type ProviderId = 'ollama' | 'openai' | 'anthropic' | 'google'

export type EntitlementStatus = 'available' | 'quota_exhausted' | 'unsupported_plan' | 'untested'

export interface ModelEntitlementRecord {
  status: EntitlementStatus
  testedAt: number
  error?: string
}

export type ModelEntitlementMap = Record<string, Record<string, ModelEntitlementRecord>>

export interface ModelInfo {
  id: string
  providerId: ProviderId
  provider: string
  modelName: string
  label: string
  ctx: number
  inRate: number
  outRate: number
  caps: string[]
  local?: boolean
  entitlement?: EntitlementStatus
  entitlementNote?: string
}

export interface ProviderSummary {
  id: ProviderId
  name: string
  status: 'connected' | 'ready' | 'error' | 'not_configured'
  endpoint: string
  keyHint: string | null
  local: boolean
  models: ModelInfo[]
  note?: string
}

export interface ProjectSummary {
  id: string
  name: string
  desc: string
  profile: 'office' | 'personal'
  rootPath: string
  displayRoot: string
  remote: string
  branch: string
  identity: string
  expectedEmail: string
  color: string
  dirtyCount: number
  memEntries: number
  verification: VerificationReport
  manifest: ProjectManifest
}

export interface SecretStoreAdapter {
  loadKeys: () => Partial<Record<ProviderId, string>>
  saveKeys: (keys: Partial<Record<ProviderId, string>>) => void
  loadSecrets?: () => Record<string, string>
  saveSecrets?: (secrets: Record<string, string>) => void
}

export interface RepoSummary {
  projectId: string
  projectName: string
  projectColor: string
  name: string
  path: string
  displayRoot: string
  branch: string
  ahead: number
  behind: number
  dirtyCount: number
  remote: string
  lang: string
  lastActivity: string
  expectedEmail: string
  activeEmail: string
  identityMatch: boolean
  remoteValid: boolean
}

export interface InstructionLayerItem {
  id: 'global' | 'project' | 'path' | 'session'
  name: string
  file: string
  scope: string
  body: string
}

export interface ToolCallRecord {
  id: string
  server: string
  tool: string
  args: Record<string, unknown>
  result?: string
  status: 'running' | 'done' | 'error'
  ms?: number
  perm: 'read' | 'write'
  planId?: string
}

export type ChatMessage =
  | { id: string; kind: 'user'; text: string; files?: string[]; createdAt: string }
  | { id: string; kind: 'assistant'; text: string; model: string; tokens?: number; streaming?: boolean; createdAt: string }
  | { id: string; kind: 'tool'; call: ToolCallRecord; createdAt: string }
  | { id: string; kind: 'approval'; approvalId: string; createdAt: string }
  | { id: string; kind: 'compaction'; summarized: number; saved: number; createdAt: string }

export interface SessionUsage {
  input: number
  output: number
  cached: number
  reasoning: number
  context: number
  children: number
  lifetime: number
}

export interface ContextPartItem {
  k: string
  t: number
  c: string
  src: string
  origin: { route: 'instructions' | 'memory' | 'mcp' | 'chat'; ref: string }
  sample: string
}

export interface ActivityEvent {
  t: string
  k: 'model' | 'tool' | 'agent' | 'compact' | 'approval'
  d: string
  m: string
}

export interface TouchedFile {
  p: string
  kind: 'Attached' | 'Created' | 'Modified' | 'Referenced'
  add: number
  del: number
}

export interface PendingToolExecution {
  planId: string
  approvalId: string
  toolName: string
  server: string
  args: Record<string, unknown>
  perm: 'read' | 'write'
  modelId: string
  mode: AgentMode
  permMode: PermMode
  assistantToolCallId?: string
}

export interface SummaryNode {
  id: string
  title: string
  level: string
  tokens: number
  inCtx: boolean
  children?: SummaryNode[]
  text?: string
  who?: string
  summary?: string
  compacted?: string
}

export interface CompactionRecord {
  id: string
  at: string
  summarizedCount: number
  savedTokens: number
  summaryId: string
}

export interface UiMemoryEntry {
  id: string
  title: string
  summary: string
  text: string
  category: 'architecture' | 'business_rule' | 'coding' | 'server' | 'decision'
  project: string
  source: string
  kind: 'fact' | 'decision' | 'preference' | 'constraint'
  confidence: 'verified' | 'assumed' | 'pending'
  pinned: boolean
  uses: number
  added: string
}

export interface PendingProposalItem {
  id: string
  category: string
  title: string
  summary: string
  information: string
  source: string
  confidence: string
  proposed_at: string
}

export interface KnowledgeDocItem {
  id: string
  name: string
  kind: string
  size: string
  chunks: number
  status: 'indexed' | 'stale'
  updated: string
  project: string
  path: string
}

export interface GlobalMemoryFile {
  name: string
  path: string
  content: string
}

export interface ChatSession {
  id: string
  title: string
  projectId: string
  projectRoot: string
  profile: 'office' | 'personal'
  modelId: string
  execState: ExecState
  lastError?: string
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
  usage: SessionUsage
  contextParts: ContextPartItem[]
  activity: ActivityEvent[]
  files: TouchedFile[]
  summaryTree?: SummaryNode[]
  compactions?: CompactionRecord[]
  sessionApprovedTools: string[]
  pendingExecutions: Record<string, PendingToolExecution>
}

export interface ApprovalItem {
  id: string
  planId?: string
  action: string
  target: string
  tool: string
  project: string
  projectId: string
  risk: 'normal' | 'warning' | 'critical'
  command: string
  agent: string
  why?: string
  how?: string
  rollbackPlan?: string
  status: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'EXECUTED'
  decision?: Decision
  createdAt: string
  plan?: ActionPlan
}

export interface AuditEntry {
  id: string
  at: string
  actor: string
  action: string
  target: string
  tool: string
  risk: 'normal' | 'warning' | 'critical'
  decision: Decision | 'auto'
  projectId: string
}

export type ResourceCategory =
  | 'file_read'
  | 'file_write'
  | 'terminal'
  | 'git'
  | 'database'
  | 'network'
  | 'browser'
  | 'mcp'
  | 'deployment'
  | 'destructive'

export type PermLevel = 'allow' | 'ask' | 'deny'
export type CategoryMatrix = Record<ResourceCategory, PermLevel>

export interface PermissionsPolicy {
  permMode: PermMode
  matrices: Record<string, CategoryMatrix>
}

export interface RoleModelConfig {
  chat: string
  agent: string
  child: string
  compaction: string
}

export interface AppSettings {
  workspaceName: string
  language: string
  restoreLastSession: boolean
  sendCrashReports: boolean
  theme: 'dark' | 'light' | 'system'
  density: 'comfortable' | 'compact'
  sidebarCollapsed: boolean
  showTokenWidget: boolean
  reduceMotion: boolean
  ollamaBaseUrl: string
  openAiBaseUrl?: string
  modelAllowlist?: string[]
  roleModels: RoleModelConfig
  agentDefaults: {
    defaultMode: AgentMode
    maxParallelChildren: number
    defaultTaskBudget: string
    compactionThreshold: string
    requireVerifyChild: boolean
  }
  mcpDefaults: {
    newToolDefault: 'disabled' | 'read_only'
    toolTimeoutSec: number
    autoReconnectFailed: boolean
    logFullArgs: boolean
  }
  skillsDefaults: {
    installScope: 'global' | 'project'
    allowCommunity: boolean
    validateBeforeSave: boolean
  }
  notifications: {
    onApproval: boolean
    onTaskComplete: boolean
    onFailure: boolean
    onBudget80: boolean
    weeklySummary: boolean
  }
  backup: {
    nightlyEnabled: boolean
    retentionDays: number
    logRetention: string
  }
}

export interface StorageStats {
  dataDir: string
  backupDir: string
  items: Array<{ label: string; bytes: number; path: string }>
  totalBytes: number
  clearableCacheBytes: number
}

export interface SkillItem {
  id: string
  name: string
  cat: string
  desc: string
  scope: 'global' | 'project'
  project?: string
  path: string
  body: string
  enabled: boolean
}

export interface McpToolInfo {
  name: string
  perm: 'read' | 'write'
  desc: string
  args: Record<string, unknown>
  inputSchema?: Record<string, unknown>
  enabled?: boolean
  permOverride?: PermLevel
  calls?: number
  errors?: number
  p50Ms?: number
}

export interface McpHistoryEntry {
  ts: string
  tool: string
  status: 'ok' | 'error' | 'denied'
  ms: number
  actor: string
}

export interface McpCustomServerConfig {
  id: string
  name: string
  transport: 'stdio' | 'http'
  command?: string
  args?: string[]
  envKeys?: string[]
  url?: string
  headerKeys?: string[]
  enabled: boolean
  allowedProjects?: string[]
}

export interface McpServerSummary {
  id: string
  name: string
  status: 'connected' | 'disconnected' | 'error'
  transport: 'stdio' | 'http'
  latency: number
  tools: McpToolInfo[]
  note?: string
  builtIn?: boolean
  command?: string
  args?: string[]
  url?: string
  envKeys?: string[]
  headerKeys?: string[]
  protocolVersion?: string
  uptimeMs?: number
  history?: McpHistoryEntry[]
  logs?: string[]
}
