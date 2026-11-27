export type ExecState = 'idle' | 'generating' | 'tool' | 'approval' | 'agents' | 'compaction' | 'completed' | 'interrupted' | 'failed'

export type ToolCall = {
  server: string
  tool: string
  args: Record<string, unknown>
  result?: string
  status: 'running' | 'done' | 'error'
  ms?: number
  perm: 'read' | 'write'
}

export type Msg =
  | { id: string; kind: 'user'; text: string; files?: string[] }
  | { id: string; kind: 'assistant'; text: string; model: string; tokens?: number; streaming?: boolean }
  | { id: string; kind: 'tool'; call: ToolCall }
  | { id: string; kind: 'agents' }
  | { id: string; kind: 'approval'; approvalId: string }
  | { id: string; kind: 'compaction'; summarized: number; saved: number }

export const STATE_META: Record<ExecState, { label: string; desc: string; tone: 'muted' | 'action' | 'accent' | 'success' | 'danger' }> = {
  idle: { label: 'Idle', desc: 'Ready for your next instruction', tone: 'muted' },
  generating: { label: 'Generating', desc: 'Model is composing a response', tone: 'action' },
  tool: { label: 'Calling a tool', desc: 'github.search_issues · 0.8s', tone: 'action' },
  approval: { label: 'Waiting for approval', desc: 'git.push needs your decision', tone: 'accent' },
  agents: { label: 'Running child agents', desc: '2 of 3 child agents active', tone: 'action' },
  compaction: { label: 'Compaction in progress', desc: 'Summarizing 38 messages into the summary tree', tone: 'accent' },
  completed: { label: 'Completed', desc: 'Turn finished · 4.2s · 3,180 tokens', tone: 'success' },
  interrupted: { label: 'Interrupted', desc: 'Stopped by you — partial output kept', tone: 'muted' },
  failed: { label: 'Failed', desc: 'Provider returned 529 overloaded', tone: 'danger' },
}
