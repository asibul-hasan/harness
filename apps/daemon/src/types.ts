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

export interface ChatSession {
  id: string
  title: string
  projectId: string
  projectRoot: string
  profile: 'office' | 'personal'
  modelId: string
  execState: ExecState
  createdAt: string
  updatedAt: string
  messages: ChatMessage[]
  usage: SessionUsage
  contextParts: ContextPartItem[]
  activity: ActivityEvent[]
  files: TouchedFile[]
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

export interface McpToolInfo {
  name: string
  perm: 'read' | 'write'
  desc: string
  args: Record<string, unknown>
  inputSchema?: Record<string, unknown>
}

export interface McpServerSummary {
  id: string
  name: string
  status: 'connected' | 'disconnected' | 'error'
  transport: 'stdio' | 'http'
  latency: number
  tools: McpToolInfo[]
  note?: string
}
