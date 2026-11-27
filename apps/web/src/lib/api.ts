import type { Approval, AuditEntry, Model, Project, Risk, Status } from '../data'
import type { ContextPart, InstructionLayer, MemNode, MemoryEntry } from '../memory'
import type { ExecState, Msg, ToolCall } from '../screens/chat/types'
import type { AgentMode, Decision, PermMode } from '../store'

export interface AidlyDesktopBridge {
  isDesktop: boolean
  platform: string
  getDaemonConfig: () => Promise<{ baseUrl: string; authToken: string }>
  pickDirectory: (defaultPath?: string) => Promise<string | null>
  notify: (title: string, body: string) => Promise<void>
  openExternal: (url: string) => Promise<void>
}

declare global {
  interface Window {
    aidlyDesktop?: AidlyDesktopBridge
  }
}

export interface VerificationCheck {
  index: number
  id: string
  label: string
  status: 'pass' | 'warn' | 'fail'
  detail: string
}

export interface VerificationReport {
  targetDir: string
  gitRoot?: string
  projectId?: string
  profile?: string
  branch?: string
  remoteOrigin?: string
  activeGitEmail?: string
  activeGitName?: string
  expectedGitEmail?: string
  passed: boolean
  failCount: number
  warnCount: number
  checks: VerificationCheck[]
}

export interface LiveProject extends Project {
  profile: 'office' | 'personal'
  rootPath: string
  expectedEmail: string
  dirtyCount: number
  memEntries: number
  verification: VerificationReport
}

export interface LiveRepo {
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

export type EntitlementStatus = 'available' | 'quota_exhausted' | 'unsupported_plan' | 'untested'

export interface LiveProvider {
  id: 'ollama' | 'openai' | 'anthropic' | 'google'
  name: string
  status: 'connected' | 'ready' | 'error' | 'not_configured'
  endpoint: string
  keyHint: string | null
  local: boolean
  models: Array<Model & { providerId: string; modelName: string; caps: string[]; local?: boolean; entitlement?: EntitlementStatus; entitlementNote?: string }>
  note?: string
}

export type PermLevel = 'allow' | 'ask' | 'deny'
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

export interface PermissionsPolicy {
  permMode: PermMode
  matrices: Record<string, Record<ResourceCategory, PermLevel>>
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
  roleModels: {
    chat: string
    agent: string
    child: string
    compaction: string
  }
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

export interface LiveSkill {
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

export interface LiveMcpTool {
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

export interface LiveMcpServer {
  id: string
  name: string
  status: 'connected' | 'disconnected' | 'error'
  transport: 'stdio' | 'http'
  latency: number
  tools: LiveMcpTool[]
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

export interface LiveApproval extends Approval {
  planId?: string
  projectId?: string
  why?: string
  how?: string
  rollbackPlan?: string
  status?: 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'EXECUTED'
  decision?: Decision
}

export interface LiveMemoryEntry extends MemoryEntry {
  title?: string
  summary?: string
  category?: 'architecture' | 'business_rule' | 'coding' | 'server' | 'decision'
  confidence?: 'verified' | 'assumed' | 'pending'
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

export interface LiveMemoryBundle {
  namespace: string
  privateDir: string
  entries: LiveMemoryEntry[]
  pendingProposals: PendingProposalItem[]
  indexMd: string
}

export interface GlobalMemoryFile {
  name: string
  path: string
  content: string
}

export interface KnowledgeDocItem {
  id: string
  name: string
  kind: string
  size: string
  chunks: number
  status: 'indexed' | 'stale' | 'indexing'
  updated: string
  project: string
  path: string
}

export interface CompactionRecord {
  id: string
  at: string
  summarizedCount: number
  savedTokens: number
  summaryId: string
}

export interface LiveSession {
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
  messages: Array<Msg & { createdAt?: string }>
  usage: {
    input: number
    output: number
    cached: number
    reasoning: number
    context: number
    children: number
    lifetime: number
  }
  contextParts: ContextPart[]
  activity: Array<{ t: string; k: string; d: string; m: string }>
  files: Array<{ p: string; kind: 'Attached' | 'Created' | 'Modified' | 'Referenced'; add: number; del: number }>
  summaryTree?: MemNode[]
  compactions?: CompactionRecord[]
}

export interface RawProject {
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
  memEntries?: number
  verification: VerificationReport
}

export interface WorkbenchBootstrap {
  projects: RawProject[]
  activeProject: RawProject
  providers: LiveProvider[]
  models: Array<Model & { providerId: string; modelName: string; caps: string[]; local?: boolean }>
  mcpServers: LiveMcpServer[]
  sessions: LiveSession[]
  activeSession: LiveSession
  approvals: LiveApproval[]
  audit: AuditEntry[]
  projectFiles: string[]
  gitChanges: Array<{ path: string; kind: 'Created' | 'Modified' }>
  repos: LiveRepo[]
  instructions: InstructionLayer[]
  memory: LiveMemoryBundle
  globalMemory: GlobalMemoryFile[]
  knowledge: KnowledgeDocItem[]
  settings?: AppSettings
  permissions?: PermissionsPolicy
  storage?: StorageStats
  skills?: LiveSkill[]
}

export type StreamEvent =
  | { type: 'session'; session: LiveSession }
  | { type: 'state'; execState: ExecState }
  | { type: 'message_add'; message: Msg }
  | { type: 'message_patch'; id: string; text?: string; tokens?: number; streaming?: boolean; call?: ToolCall }
  | { type: 'approval_required'; approval: LiveApproval }
  | { type: 'error'; message: string }
  | { type: 'done'; session: LiveSession }

let cachedDaemonCfg: { baseUrl: string; authToken: string } | null = null

async function resolveEndpoint(path: string): Promise<{ url: string; headers: Record<string, string> }> {
  if (typeof window !== 'undefined' && window.aidlyDesktop) {
    if (!cachedDaemonCfg) {
      cachedDaemonCfg = await window.aidlyDesktop.getDaemonConfig()
    }
    return {
      url: `${cachedDaemonCfg.baseUrl}${path}`,
      headers: cachedDaemonCfg.authToken ? { 'X-Aidly-Token': cachedDaemonCfg.authToken } : {},
    }
  }
  return { url: path, headers: {} }
}

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { url, headers } = await resolveEndpoint(path)
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...headers, ...(init?.headers || {}) },
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(err.error || `HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

export async function consumeSse(
  path: string,
  body: unknown,
  onEvent: (ev: StreamEvent) => void
): Promise<void> {
  const { url, headers } = await resolveEndpoint(path)
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(err.error || `HTTP ${res.status}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parts = buffer.split('\n\n')
    buffer = parts.pop() ?? ''

    for (const part of parts) {
      for (const line of part.split('\n')) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        try {
          onEvent(JSON.parse(trimmed.slice(5).trim()) as StreamEvent)
        } catch {
          // Ignore keepalive chunks
        }
      }
    }
  }
}

export const desktop = {
  isDesktop: () => typeof window !== 'undefined' && Boolean(window.aidlyDesktop?.isDesktop),
  platform: () => (typeof window !== 'undefined' && window.aidlyDesktop?.platform) || 'web',
  pickDirectory: async (defaultPath?: string): Promise<string | null> => {
    if (typeof window !== 'undefined' && window.aidlyDesktop?.pickDirectory) {
      return window.aidlyDesktop.pickDirectory(defaultPath)
    }
    return null
  },
  notify: (title: string, body: string) => {
    if (typeof window !== 'undefined' && window.aidlyDesktop?.notify) {
      void window.aidlyDesktop.notify(title, body)
    }
  },
}

export const api = {
  getBootstrap: () => jsonFetch<WorkbenchBootstrap>('/api/workbench/state'),
  switchProject: (projectId: string) =>
    jsonFetch<Partial<WorkbenchBootstrap>>('/api/workbench/active', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    }),
  verifyProject: (projectId?: string) =>
    jsonFetch<{ project: RawProject; projects: RawProject[]; repos: LiveRepo[] }>('/api/workbench/verify', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    }),
  registerProject: (path: string) =>
    jsonFetch<{ project: RawProject; projects: RawProject[]; repos: LiveRepo[] }>(
      '/api/workbench/projects/register',
      { method: 'POST', body: JSON.stringify({ path }) }
    ),
  createProject: (payload: {
    profile: 'office' | 'personal'
    name: string
    dir?: string
    expectedEmail?: string
    remoteOrigin?: string
    description?: string
  }) =>
    jsonFetch<{ project: RawProject; projects: RawProject[]; repos: LiveRepo[] }>(
      '/api/workbench/projects/create',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  fixProjectIdentity: (projectId: string) =>
    jsonFetch<{ project: RawProject; projects: RawProject[]; repos: LiveRepo[] }>(
      `/api/workbench/projects/${encodeURIComponent(projectId)}/fix-identity`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  getRepos: () => jsonFetch<{ repos: LiveRepo[] }>('/api/workbench/repos'),
  getInstructions: () =>
    jsonFetch<{ projectId: string; instructions: InstructionLayer[] }>('/api/workbench/instructions'),
  saveInstruction: (layerId: InstructionLayer['id'], body: string) =>
    jsonFetch<{ projectId: string; instructions: InstructionLayer[] }>('/api/workbench/instructions', {
      method: 'PUT',
      body: JSON.stringify({ layerId, body }),
    }),
  listDirs: (dirPath?: string) =>
    jsonFetch<{ current: string; parent: string | null; entries: Array<{ name: string; path: string; hasProject: boolean }> }>(
      `/api/workbench/fs/dirs${dirPath ? `?path=${encodeURIComponent(dirPath)}` : ''}`
    ),
  createChat: (modelId?: string, title?: string) =>
    jsonFetch<{ session: LiveSession; sessions: LiveSession[] }>('/api/chats', {
      method: 'POST',
      body: JSON.stringify({ modelId, title }),
    }),
  getChat: (id: string) => jsonFetch<{ session: LiveSession }>(`/api/chats/${encodeURIComponent(id)}`),
  stopChat: (id: string) =>
    jsonFetch<{ session: LiveSession }>(`/api/chats/${encodeURIComponent(id)}/stop`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  streamTurn: (
    sessionId: string,
    payload: { text: string; files: string[]; modelId: string; mode: AgentMode; permMode: PermMode },
    onEvent: (ev: StreamEvent) => void
  ) => consumeSse(`/api/chats/${encodeURIComponent(sessionId)}/turn`, payload, onEvent),
  streamMcpTool: (
    payload: { sessionId: string; server: string; tool: string; args: Record<string, unknown>; permMode: PermMode; modelId: string },
    onEvent: (ev: StreamEvent) => void
  ) => consumeSse('/api/mcp/call', payload, onEvent),
  decideApproval: (planId: string, decision: Decision, sessionId?: string) =>
    jsonFetch<{ approval: LiveApproval; session: LiveSession | null; audit: AuditEntry[]; approvals: LiveApproval[] }>(
      `/api/approvals/${encodeURIComponent(planId)}/decision`,
      { method: 'POST', body: JSON.stringify({ decision, sessionId, stream: false }) }
    ),
  streamApprovalDecision: (
    planId: string,
    decision: Decision,
    sessionId: string | undefined,
    onEvent: (ev: StreamEvent) => void
  ) =>
    consumeSse(
      `/api/approvals/${encodeURIComponent(planId)}/decision`,
      { decision, sessionId, stream: true },
      onEvent
    ),
  getProviders: (refresh = false) =>
    jsonFetch<{ providers: LiveProvider[]; models: WorkbenchBootstrap['models'] }>(
      `/api/providers${refresh ? '?refresh=1' : ''}`
    ),
  saveProviderKey: (providerId: 'openai' | 'anthropic' | 'google', apiKey: string) =>
    jsonFetch<{ keyHint: string | null; providers: LiveProvider[]; models: WorkbenchBootstrap['models'] }>(
      `/api/providers/${providerId}/key`,
      { method: 'POST', body: JSON.stringify({ apiKey }) }
    ),
  deleteProviderKey: (providerId: 'openai' | 'anthropic' | 'google') =>
    jsonFetch<{ providers: LiveProvider[]; models: WorkbenchBootstrap['models'] }>(
      `/api/providers/${providerId}/key`,
      { method: 'DELETE' }
    ),
  testProvider: (providerId: 'ollama' | 'openai' | 'anthropic' | 'google', apiKey?: string, endpoint?: string) =>
    jsonFetch<{
      ok: boolean
      latencyMs: number
      modelCount: number
      message: string
      providers?: LiveProvider[]
      models?: WorkbenchBootstrap['models']
    }>(
      `/api/providers/${providerId}/test`,
      { method: 'POST', body: JSON.stringify({ apiKey, endpoint }) }
    ),
  updatePermissions: (payload: {
    permMode?: PermMode
    projectId?: string
    matrix?: Partial<Record<ResourceCategory, PermLevel>>
  }) =>
    jsonFetch<{ permissions: PermissionsPolicy }>('/api/workbench/permissions', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getSettings: () =>
    jsonFetch<{ settings: AppSettings; storage: StorageStats }>('/api/settings'),
  updateSettings: (patch: Record<string, unknown>) =>
    jsonFetch<{ settings: AppSettings; providers: LiveProvider[]; models: WorkbenchBootstrap['models'] }>(
      '/api/settings',
      { method: 'PUT', body: JSON.stringify(patch) }
    ),
  importSettings: (payload: unknown) =>
    jsonFetch<{
      settings: AppSettings
      permissions: PermissionsPolicy
      providers: LiveProvider[]
      models: WorkbenchBootstrap['models']
    }>('/api/settings/import', { method: 'POST', body: JSON.stringify(payload) }),
  clearCaches: () =>
    jsonFetch<{ freedBytes: number; storage: StorageStats }>('/api/settings/clear-cache', {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  createBackup: () =>
    jsonFetch<{ file: string; path: string; createdAt: string; storage: StorageStats }>(
      '/api/settings/backup',
      { method: 'POST', body: JSON.stringify({}) }
    ),
  listMcpServers: () => jsonFetch<{ mcpServers: LiveMcpServer[] }>('/api/mcp/servers'),
  testMcpServer: (payload: {
    name?: string
    transport: 'stdio' | 'http'
    command?: string
    args?: string[]
    env?: Record<string, string>
    url?: string
    headers?: Record<string, string>
  }) =>
    jsonFetch<{ ok: boolean; latencyMs: number; tools: LiveMcpTool[]; logs: string[]; error?: string }>(
      '/api/mcp/servers/test',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  addMcpServer: (payload: {
    name: string
    transport: 'stdio' | 'http'
    command?: string
    args?: string[]
    env?: Record<string, string>
    url?: string
    headers?: Record<string, string>
  }) =>
    jsonFetch<{ mcpServers: LiveMcpServer[] }>('/api/mcp/servers', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  reconnectMcpServer: (id: string) =>
    jsonFetch<{ mcpServers: LiveMcpServer[] }>(`/api/mcp/servers/${encodeURIComponent(id)}/reconnect`, {
      method: 'POST',
      body: JSON.stringify({}),
    }),
  removeMcpServer: (id: string) =>
    jsonFetch<{ deleted: boolean; mcpServers: LiveMcpServer[] }>(
      `/api/mcp/servers/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  updateMcpToolPref: (
    serverId: string,
    toolName: string,
    patch: { enabled?: boolean; permOverride?: PermLevel }
  ) =>
    jsonFetch<{ mcpServers: LiveMcpServer[] }>(
      `/api/mcp/servers/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(toolName)}`,
      { method: 'PUT', body: JSON.stringify(patch) }
    ),
  getSkills: () => jsonFetch<{ skills: LiveSkill[] }>('/api/workbench/skills'),
  saveSkill: (payload: { name: string; body: string; scope?: 'global' | 'project' }) =>
    jsonFetch<{ skills: LiveSkill[] }>('/api/workbench/skills', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  queryMemory: (q = '', category?: string) => {
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (category) params.set('category', category)
    const qs = params.toString()
    return jsonFetch<LiveMemoryBundle>(`/api/workbench/memory${qs ? '?' + qs : ''}`)
  },
  saveMemory: (payload: {
    category: 'architecture' | 'business_rule' | 'coding' | 'server' | 'decision'
    information: string
    title?: string
    source?: string
    confidence?: 'verified' | 'assumed' | 'pending'
  }) =>
    jsonFetch<{ message: string; memory: LiveMemoryBundle; knowledge: KnowledgeDocItem[] }>(
      '/api/workbench/memory',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  promotePendingMemories: (ids?: string[]) =>
    jsonFetch<{ promoted: string[]; remaining: number; memory: LiveMemoryBundle; knowledge: KnowledgeDocItem[] }>(
      '/api/workbench/memory/promote',
      { method: 'POST', body: JSON.stringify({ ids }) }
    ),
  syncMemoryIndex: () =>
    jsonFetch<{ indexedCount: number; memory: LiveMemoryBundle; knowledge: KnowledgeDocItem[] }>(
      '/api/workbench/memory/sync',
      { method: 'POST', body: JSON.stringify({}) }
    ),
  toggleMemoryPin: (id: string) =>
    jsonFetch<{ pinned: boolean; memory: LiveMemoryBundle }>(
      `/api/workbench/memory/${encodeURIComponent(id)}/pin`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
  deleteMemory: (id: string) =>
    jsonFetch<{ deleted: boolean; memory: LiveMemoryBundle; knowledge: KnowledgeDocItem[] }>(
      `/api/workbench/memory/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  compactChat: (sessionId: string) =>
    jsonFetch<{ session: LiveSession; sessions: LiveSession[] }>(
      `/api/chats/${encodeURIComponent(sessionId)}/compact`,
      { method: 'POST', body: JSON.stringify({}) }
    ),
}

export function mapRawProjectToUi(p: RawProject): LiveProject {
  const health: Status = p.verification.passed ? 'completed' : 'failed'
  return {
    id: p.id,
    name: p.name,
    desc: p.desc,
    root: p.displayRoot,
    rootPath: p.rootPath,
    remote: p.remote,
    branch: p.branch,
    identity: p.identity,
    expectedEmail: p.expectedEmail,
    color: p.color,
    health: health === 'completed' ? 'healthy' : 'warning',
    last: 'Active',
    profile: p.profile,
    dirtyCount: p.dirtyCount,
    memEntries: p.memEntries ?? 0,
    verification: p.verification,
  }
}

export type { Risk }
