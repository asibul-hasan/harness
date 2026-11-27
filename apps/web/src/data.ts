// Domain types and lightweight formatting helpers for Aidly AI.
// All runtime state is populated live from the local Aidly AI daemon.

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

export type EntitlementStatus = 'available' | 'quota_exhausted' | 'unsupported_plan' | 'untested'

export type Model = {
  id: string
  label: string
  provider: string
  ctx: number
  inRate: number
  outRate: number
  entitlement?: EntitlementStatus
  entitlementNote?: string
}

export type Project = {
  id: string
  name: string
  desc: string
  root: string
  remote: string
  branch: string
  identity: string
  color: string
  health: 'healthy' | 'warning'
  last: string
}

export type Agent = {
  id: string
  name: string
  role: string
  model: string
  status: Status
  progress: number
  tokens: number
  step: string
  result?: string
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
  started: number
  duration: number
}

export type Risk = 'normal' | 'warning' | 'critical'

export type Approval = {
  id: string
  action: string
  target: string
  tool: string
  project: string
  risk: Risk
  command: string
  agent: string
}

export type AuditEntry = {
  id: string
  at: string
  actor: string
  action: string
  target: string
  tool: string
  risk: Risk
  decision: 'once' | 'session' | 'deny' | 'auto'
}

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

export const fmt = (n: number) =>
  n >= 1_000_000 ? (n / 1_000_000).toFixed(2) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n)
