import type { Approval, AuditEntry, Model, Project, Risk, Status } from '../data'
import type { ContextPart } from '../memory'
import type { ExecState, Msg, ToolCall } from '../screens/chat/types'
import type { AgentMode, Decision, PermMode } from '../store'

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
  verification: VerificationReport
}

export interface LiveProvider {
  id: 'ollama' | 'openai' | 'anthropic' | 'google'
  name: string
  status: 'connected' | 'ready' | 'error' | 'not_configured'
  endpoint: string
  keyHint: string | null
  local: boolean
  models: Array<Model & { providerId: string; modelName: string; caps: string[]; local?: boolean }>
  note?: string
}

export interface LiveMcpTool {
  name: string
  perm: 'read' | 'write'
  desc: string
  args: Record<string, unknown>
}

export interface LiveMcpServer {
  id: string
  name: string
  status: 'connected' | 'disconnected' | 'error'
  transport: 'stdio' | 'http'
  latency: number
  tools: LiveMcpTool[]
  note?: string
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

export interface LiveSession {
  id: string
  title: string
  projectId: string
  projectRoot: string
  profile: 'office' | 'personal'
  modelId: string
  execState: ExecState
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
}

export interface WorkbenchBootstrap {
  projects: Array<{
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
    verification: VerificationReport
  }>
  activeProject: WorkbenchBootstrap['projects'][number]
  providers: LiveProvider[]
  models: Array<Model & { providerId: string; modelName: string; caps: string[]; local?: boolean }>
  mcpServers: LiveMcpServer[]
  sessions: LiveSession[]
  activeSession: LiveSession
  approvals: LiveApproval[]
  audit: AuditEntry[]
  projectFiles: string[]
  gitChanges: Array<{ path: string; kind: 'Created' | 'Modified' }>
}

export type StreamEvent =
  | { type: 'session'; session: LiveSession }
  | { type: 'state'; execState: ExecState }
  | { type: 'message_add'; message: Msg }
  | { type: 'message_patch'; id: string; text?: string; tokens?: number; streaming?: boolean; call?: ToolCall }
  | { type: 'approval_required'; approval: LiveApproval }
  | { type: 'error'; message: string }
  | { type: 'done'; session: LiveSession }

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
  })
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(err.error || `HTTP ${res.status}`)
  }
  return (await res.json()) as T
}

export async function consumeSse(
  url: string,
  body: unknown,
  onEvent: (ev: StreamEvent) => void
): Promise<void> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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

export const api = {
  getBootstrap: () => jsonFetch<WorkbenchBootstrap>('/api/workbench/state'),
  switchProject: (projectId: string) =>
    jsonFetch<Partial<WorkbenchBootstrap>>('/api/workbench/active', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    }),
  verifyProject: (projectId?: string) =>
    jsonFetch<{ project: WorkbenchBootstrap['activeProject'] }>('/api/workbench/verify', {
      method: 'POST',
      body: JSON.stringify({ projectId }),
    }),
  registerProject: (path: string) =>
    jsonFetch<{ project: WorkbenchBootstrap['activeProject']; projects: WorkbenchBootstrap['projects'] }>(
      '/api/workbench/projects/register',
      { method: 'POST', body: JSON.stringify({ path }) }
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
  saveProviderKey: (providerId: 'openai' | 'anthropic' | 'google', apiKey: string) =>
    jsonFetch<{ keyHint: string | null; providers: LiveProvider[]; models: WorkbenchBootstrap['models'] }>(
      `/api/providers/${providerId}/key`,
      { method: 'POST', body: JSON.stringify({ apiKey }) }
    ),
}

export function mapRawProjectToUi(p: WorkbenchBootstrap['projects'][number]): LiveProject {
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
    verification: p.verification,
  }
}

export type { Risk }
