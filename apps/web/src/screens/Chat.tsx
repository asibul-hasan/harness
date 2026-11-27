import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  ChevronDown,
  FileText,
  FolderGit2,
  GitBranch,
  Hammer,
  History,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import { APPROVALS, fmt } from '../data'
import { api, type StreamEvent } from '../lib/api'
import { useStore, type Decision } from '../store'
import { Badge, Button, cx, Kbd } from '../ui'
import { MenuItem, Popover } from '../shell/Popover'
import { AgentsCard, ApprovalCard, CompactionCard, StateTail, ToolCard } from './chat/Cards'
import { Composer } from './chat/Composer'
import { Markdown } from './chat/Markdown'
import { STATE_META, type ExecState, type Msg, type ToolCall } from './chat/types'

const INITIAL: Msg[] = [
  { id: 'c0', kind: 'compaction', summarized: 38, saved: 61_400 },
  {
    id: 'm1',
    kind: 'user',
    text: 'Add a reconciliation endpoint to the ledger module. It should match bank statement lines to invoices and flag anything unmatched. Follow the spec I attached.',
    files: ['ledger-spec.pdf'],
  },
  {
    id: 'm2',
    kind: 'assistant',
    model: 'GPT-5',
    tokens: 1_240,
    text: `I'll scope this to **PrideERP** on \`feat/invoice-ledger\`. Plan:

1. Recon the existing ledger module and open issues
2. Spawn a **Build** child for the endpoint and a **Verify** child for tests
3. Push the branch once tests pass — that step needs your approval`,
  },
  {
    id: 't1',
    kind: 'tool',
    call: {
      server: 'filesystem',
      tool: 'read_file',
      args: { path: 'src/ledger/index.ts' },
      status: 'done',
      ms: 6,
      perm: 'read',
      result: "export { postEntry } from './post'\nexport { balance } from './balance'\n// 214 lines · no reconcile module yet",
    },
  },
  {
    id: 't2',
    kind: 'tool',
    call: {
      server: 'github',
      tool: 'search_issues',
      args: { repo: 'pride/erp', query: 'is:open label:ledger' },
      status: 'done',
      ms: 182,
      perm: 'read',
      result: '#482  Reconcile bank lines (open)\n#477  Tolerance for FX rounding (open)\n2 results',
    },
  },
  { id: 'ag', kind: 'agents' },
  {
    id: 'm3',
    kind: 'assistant',
    model: 'GPT-5',
    tokens: 1_940,
    text: `Build finished the handler. Matching uses amount + reference with a configurable FX tolerance (closes #477):

\`\`\`ts
// src/ledger/reconcile.ts
export async function reconcile(lines: BankLine[], opts = { tolerance: 0.01 }) {
  const open = await invoices.findOpen()
  const matched = lines.map((l) => ({ line: l, invoice: match(l, open, opts.tolerance) }))
  return {
    matched: matched.filter((m) => m.invoice),
    unmatched: matched.filter((m) => !m.invoice).map((m) => m.line),
  }
}
\`\`\`

Verify ran **214 tests, all passing**. Ready to push \`feat/invoice-ledger\`.`,
  },
  { id: 'ap', kind: 'approval', approvalId: 'APR-30' },
]

const uid = () => Math.random().toString(36).slice(2, 9)

function Avatar({ kind }: { kind: 'user' | 'assistant' }) {
  return kind === 'user' ? (
    <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-action to-accent text-[11px] font-semibold text-white">
      AH
    </div>
  ) : (
    <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-[#111827]">
      <Hammer className="size-3.5" strokeWidth={2.4} />
    </div>
  )
}

function repoSlug(remote: string): string {
  if (!remote || remote === 'NONE') return 'local'
  if (remote.includes(':') && !remote.startsWith('http')) {
    return remote.split(':')[1]?.replace(/\.git$/, '') || remote
  }
  return remote.replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '')
}

export function Chat() {
  const s = useStore()
  const [mockMsgs, setMockMsgs] = useState<Msg[]>(INITIAL)
  const [mockState, setMockState] = useState<ExecState>('approval')
  const [liveMsgs, setLiveMsgs] = useState<Msg[]>([])
  const [liveState, setLiveState] = useState<ExecState>('idle')
  const [streamErr, setStreamErr] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [guardOpen, setGuardOpen] = useState(false)
  const [q, setQ] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])

  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  // Sync live messages/state whenever active session switches or refreshes
  useEffect(() => {
    if (!s.daemonConnected || !s.activeSession) return
    setLiveMsgs(s.activeSession.messages)
    setLiveState(s.activeSession.execState)
    setStreamErr(null)
  }, [s.daemonConnected, s.activeSession])

  const msgs = s.daemonConnected ? liveMsgs : mockMsgs
  const state = s.daemonConnected ? liveState : mockState

  const pinned = useRef(true)
  useEffect(() => {
    if (pinned.current) scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [msgs.length, state])

  const applyLiveStreamEvent = useCallback(
    (ev: StreamEvent) => {
      if (ev.type === 'state') {
        setLiveState(ev.execState)
      } else if (ev.type === 'message_add') {
        setLiveMsgs((prev) => [...prev, ev.message])
      } else if (ev.type === 'message_patch') {
        setLiveMsgs((prev) =>
          prev.map((m) => {
            if (m.id !== ev.id) return m
            if (m.kind === 'assistant') {
              return {
                ...m,
                text: ev.text ?? m.text,
                tokens: ev.tokens ?? m.tokens,
                streaming: ev.streaming ?? m.streaming,
              }
            }
            if (m.kind === 'tool' && ev.call) {
              return { ...m, call: ev.call }
            }
            return m
          })
        )
      } else if (ev.type === 'error') {
        setStreamErr(ev.message)
        setLiveState('failed')
      } else if (ev.type === 'done') {
        setLiveMsgs(ev.session.messages)
        setLiveState(ev.session.execState)
      }
      s.handleSessionSyncFromStream(ev)
    },
    [s]
  )

  useEffect(() => {
    if (!s.daemonConnected) {
      s.registerStreamApprovalHandler(null)
      return
    }
    s.registerStreamApprovalHandler(async (planId: string, decision: Decision) => {
      try {
        setStreamErr(null)
        await api.streamApprovalDecision(planId, decision, s.activeSession?.id, applyLiveStreamEvent)
        await s.refreshWorkbench()
      } catch (err: any) {
        setStreamErr(err?.message || String(err))
        setLiveState('failed')
      }
    })
    return () => s.registerStreamApprovalHandler(null)
  }, [applyLiveStreamEvent, s])

  const later = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms))
  const busy = state === 'generating' || state === 'tool' || state === 'compaction'

  // Mock flow for offline preview & deterministic Vitest suites
  const runMockTool = (call: ToolCall) => {
    const id = uid()
    setMockMsgs((m) => [...m, { id, kind: 'tool', call }])
    setMockState('tool')
    later(900, () => {
      const result =
        call.tool === 'search_issues'
          ? '#482  Reconcile bank lines (open)\n#477  Tolerance for FX rounding (open)\n2 results'
          : call.tool === 'query'
            ? 'count\n-----\n  37\n(1 row)'
            : call.tool === 'get_pull_request'
              ? 'PR #482 · +318 -42 · 6 files · checks passing'
              : `ok · ${JSON.stringify(call.args).length} bytes`
      setMockMsgs((m) =>
        m.map((x) =>
          x.id === id && x.kind === 'tool'
            ? { ...x, call: { ...x.call, status: 'done', ms: 140 + Math.round(Math.random() * 200), result } }
            : x
        )
      )
      s.addUsage({ input: 820, output: 60, context: 900 })
      setMockState('completed')
    })
  }

  const runTool = async (call: ToolCall) => {
    if (!s.daemonConnected) {
      runMockTool(call)
      return
    }
    try {
      setStreamErr(null)
      const sessionId = s.activeSession?.id || (await api.createChat(s.model.id)).session.id
      await api.streamMcpTool(
        {
          sessionId,
          server: call.server,
          tool: call.tool,
          args: call.args,
          permMode: s.permMode,
          modelId: s.model.id,
        },
        applyLiveStreamEvent
      )
    } catch (err: any) {
      setStreamErr(err?.message || String(err))
      setLiveState('failed')
    }
  }

  const sendMock = (text: string, files: string[]) => {
    pinned.current = true
    setMockMsgs((m) => [...m, { id: uid(), kind: 'user', text, files }])
    setMockState('generating')
    s.addUsage({ input: 2_400 + text.length * 2, cached: 1_800, context: 2_600 })
    const risky = /push|deploy|migrat|delete|drop/i.test(text)
    later(1100, () => {
      if (s.agentMode === 'Chat') return replyMock(text)
      runMockToolThenReply(text, risky)
    })
  }

  const runMockToolThenReply = (text: string, risky: boolean) => {
    const id = uid()
    setMockMsgs((m) => [
      ...m,
      {
        id,
        kind: 'tool',
        call: {
          server: 'filesystem',
          tool: 'read_file',
          args: { path: 'src/ledger/reconcile.ts' },
          status: 'running',
          perm: 'read',
        },
      },
    ])
    setMockState('tool')
    later(800, () => {
      setMockMsgs((m) =>
        m.map((x) =>
          x.id === id && x.kind === 'tool'
            ? { ...x, call: { ...x.call, status: 'done', ms: 7, result: 'export async function reconcile(…) - 41 lines' } }
            : x
        )
      )
      if (risky) {
        const approvalId = s.requestApproval(APPROVALS.find((a) => a.id === 'APR-31')!)
        setMockMsgs((m) => [...m, { id: uid(), kind: 'approval', approvalId }])
        setMockState('approval')
      } else replyMock(text)
    })
  }

  const replyMock = (text: string) => {
    setMockState('generating')
    later(700, () => {
      const body = `Using **${s.model.label}** in ${s.agentMode} mode, scoped to \`${s.project.root}\`.

For "${text.slice(0, 80)}${text.length > 80 ? '…' : ''}", here's what I'd do next:

- Read the touched files and current test coverage
- Make the smallest change that satisfies the request
- Run the Verify child before anything is written to the remote`
      setMockMsgs((m) => [...m, { id: uid(), kind: 'assistant', model: s.model.label, tokens: 420, text: body }])
      s.addUsage({ output: 420, reasoning: 180, context: 420 })
      setMockState('completed')
    })
  }

  const send = async (text: string, files: string[]) => {
    if (!s.daemonConnected) {
      sendMock(text, files)
      return
    }
    pinned.current = true
    setStreamErr(null)
    try {
      const sessionId = s.activeSession?.id || (await api.createChat(s.model.id, text.slice(0, 48))).session.id
      await api.streamTurn(
        sessionId,
        {
          text,
          files,
          modelId: s.model.id,
          mode: s.agentMode,
          permMode: s.permMode,
        },
        applyLiveStreamEvent
      )
    } catch (err: any) {
      setStreamErr(err?.message || String(err))
      setLiveState('failed')
    }
  }

  // Continue mock turn once an approval is resolved (offline/test mode only)
  const handled = useRef(new Set<string>())
  useEffect(() => {
    if (s.daemonConnected) return
    for (const m of mockMsgs) {
      if (m.kind !== 'approval' || handled.current.has(m.approvalId)) continue
      const d = s.decisions[m.approvalId]
      const a = s.approvals.find((x) => x.id === m.approvalId)
      if (!d || !a) continue
      handled.current.add(m.approvalId)
      if (d === 'deny') {
        setMockMsgs((xs) => [
          ...xs,
          {
            id: uid(),
            kind: 'assistant',
            model: s.model.label,
            text: 'Understood — I did not run it. The change stays local; tell me when you want to proceed or adjust the command.',
          },
        ])
        setMockState('completed')
      } else {
        runMockTool({ server: 'terminal', tool: 'exec', args: { cmd: a.command }, status: 'running', perm: 'write' })
      }
    }
  }, [s.daemonConnected, s.decisions, mockMsgs]) // eslint-disable-line react-hooks/exhaustive-deps

  const stop = async () => {
    if (!s.daemonConnected) {
      timers.current.forEach(clearTimeout)
      timers.current = []
      setMockMsgs((m) =>
        m.map((x) =>
          x.kind === 'tool' && x.call.status === 'running'
            ? { ...x, call: { ...x.call, status: 'error', result: 'Cancelled by user' } }
            : x
        )
      )
      setMockState('interrupted')
      return
    }
    if (s.activeSession) {
      try {
        const res = await api.stopChat(s.activeSession.id)
        s.setActiveSession(res.session)
      } catch {
        setLiveState('interrupted')
      }
    }
  }

  const meta = STATE_META[state]
  const pendingMsg = msgs.find((m) => m.kind === 'approval' && !s.decisions[m.approvalId])
  const hasPendingApproval = !!pendingMsg
  const showTail =
    !(state === 'tool' && msgs.some((m) => m.kind === 'tool' && m.call.status === 'running')) &&
    !(state === 'approval') &&
    !(state === 'agents' && msgs.some((m) => m.kind === 'agents')) &&
    !(state === 'generating' && msgs.some((m) => m.kind === 'assistant' && m.streaming))

  const verification = s.activeLiveProject?.verification

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      {/* Chat toolbar */}
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line px-4">
        <Popover
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          className="w-[380px] p-0"
          trigger={({ toggle, open }) => (
            <button
              onClick={toggle}
              className={cx(
                'flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px]',
                open ? 'bg-surface-2' : 'text-muted hover:bg-hover hover:text-fg'
              )}
              aria-label="Session history"
            >
              <History className="size-3.5" /> History
            </button>
          )}
        >
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="size-3.5 text-muted" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search sessions…"
              className="h-10 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted"
              aria-label="Search sessions"
            />
            {s.daemonConnected && (
              <button
                onClick={() => (setHistoryOpen(false), void s.createNewChat())}
                className="flex items-center gap-1 rounded-md bg-surface-2 px-2 py-1 text-[11px] font-medium hover:bg-hover"
              >
                <Plus className="size-3" /> New
              </button>
            )}
          </div>
          <div className="max-h-72 overflow-y-auto p-1.5">
            {s.sessionsForUi
              .filter((x) => x.title.toLowerCase().includes(q.toLowerCase()))
              .map((x) => (
                <button
                  key={x.id}
                  onClick={() => {
                    if (s.daemonConnected) void s.selectChat(x.id)
                    setHistoryOpen(false)
                  }}
                  className={cx(
                    'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-hover',
                    (s.activeSession ? x.id === s.activeSession.id : x.when === 'Now') && 'bg-surface-2'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{x.title}</div>
                    <div className="text-[11px] text-muted">
                      {x.project} · {x.model} · {x.when}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-muted">{fmt(x.tokens)}</span>
                </button>
              ))}
          </div>
        </Popover>
        <span className="mx-1 h-4 w-px bg-line" />
        <span className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-muted">
          <FolderGit2 className="size-3.5" /> <span className="font-mono">{repoSlug(s.project.remote)}</span>
        </span>
        <span className="flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-muted">
          <GitBranch className="size-3.5" /> <span className="font-mono">{s.project.branch}</span>
        </span>
        {verification && (
          <Popover
            open={guardOpen}
            onOpenChange={setGuardOpen}
            className="w-[420px] p-0"
            trigger={({ toggle, open }) => (
              <button
                onClick={toggle}
                className={cx(
                  'ml-1 flex h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium',
                  open ? 'bg-surface-2' : 'hover:bg-hover',
                  verification.passed ? 'text-success-fg' : 'text-danger-fg'
                )}
                aria-label="8-point workbench guard"
              >
                {verification.passed ? (
                  <ShieldCheck className="size-3.5" />
                ) : (
                  <ShieldAlert className="size-3.5" />
                )}
                {verification.passed ? '8-pt Guard: Verified' : `8-pt Guard: ${verification.failCount} failed`}
              </button>
            )}
          >
            <div className="flex items-center justify-between border-b border-line px-3.5 py-2.5">
              <div>
                <div className="text-[12.5px] font-semibold">8-Point Identity & Boundary Gate</div>
                <div className="font-mono text-[10.5px] text-muted">{verification.targetDir}</div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                icon={<RefreshCw className="size-3" />}
                onClick={() => void s.verifyActiveProject()}
              >
                Re-verify
              </Button>
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto p-3">
              {verification.checks.map((c) => (
                <div key={c.index} className="flex items-start gap-2 rounded-lg bg-surface-2 px-2.5 py-1.5 text-[11.5px]">
                  <span
                    className={cx(
                      'mt-0.5 font-mono text-[10px] font-semibold uppercase',
                      c.status === 'pass'
                        ? 'text-success-fg'
                        : c.status === 'warn'
                          ? 'text-accent-fg'
                          : 'text-danger-fg'
                    )}
                  >
                    [{c.status}]
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-fg">
                      {c.index}. {c.label}
                    </div>
                    <div className="text-[11px] text-muted">{c.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </Popover>
        )}
        <div className="flex-1" />
        {!s.daemonConnected && (
          <Popover
            align="right"
            className="w-72"
            trigger={({ toggle, open }) => (
              <button
                onClick={toggle}
                className={cx(
                  'flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px]',
                  open ? 'bg-surface-2' : 'text-muted hover:bg-hover hover:text-fg'
                )}
              >
                Preview state: <span className="font-medium text-fg">{meta.label}</span> <ChevronDown className="size-3" />
              </button>
            )}
          >
            {(close) => (
              <>
                <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  Execution states
                </div>
                {(Object.keys(STATE_META) as ExecState[]).map((k) => (
                  <MenuItem
                    key={k}
                    selected={state === k}
                    onClick={() => (setMockState(k), close())}
                    hint={<span className={cx('inline-block size-1.5 rounded-full', toneDot[STATE_META[k].tone])} />}
                  >
                    {STATE_META[k].label}
                  </MenuItem>
                ))}
              </>
            )}
          </Popover>
        )}
      </div>

      {/* Timeline */}
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget
          pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        <div className="mx-auto max-w-[760px] px-6 pt-4 pb-8">
          {s.daemonConnected && msgs.length === 0 && (
            <div className="animate-forge-in my-10 rounded-2xl border border-line bg-surface p-6">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 items-center justify-center rounded-lg bg-accent text-[#111827]">
                  <Hammer className="size-4" strokeWidth={2.4} />
                </div>
                <div>
                  <h2 className="text-[15px] font-semibold">Aidly AI · {s.project.name}</h2>
                  <p className="font-mono text-[11.5px] text-muted">
                    Scoped to {s.project.root} · {s.model.label}
                  </p>
                </div>
                <div className="flex-1" />
                <Badge tone={verification?.passed ? 'success' : 'danger'}>
                  {verification?.passed ? '8-pt Verified' : 'Boundary Warning'}
                </Badge>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-muted">
                Connected directly to <span className="font-mono text-fg">@workbench/agent-workspace-mcp</span> and your
                local harness runtime. Read tools inspect only this repository; write or shell actions pause for
                Plan-First approval.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  'Inspect this project status, AGENTS.md, and memory index using workspace tools.',
                  'Verify my Git identity and remote origin alignment.',
                  'Search project memory for recent architecture rules.',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => void send(prompt, [])}
                    className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-left text-[12px] hover:bg-hover"
                  >
                    <Sparkles className="size-3.5 shrink-0 text-accent-fg" />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {msgs.map((m) => {
            if (m.kind === 'compaction') return <CompactionCard key={m.id} summarized={m.summarized} saved={m.saved} />
            if (m.kind === 'user')
              return (
                <div key={m.id} className="animate-forge-in mt-6 flex gap-3">
                  <Avatar kind="user" />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 text-[12px] font-medium text-muted">You</div>
                    <div className="text-[14.5px] leading-[1.7] whitespace-pre-wrap">{m.text}</div>
                    {m.files && m.files.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {m.files.map((f) => (
                          <span
                            key={f}
                            className="flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2 py-1 text-[12px]"
                          >
                            <FileText className="size-3.5 text-accent-fg" /> {f}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            if (m.kind === 'assistant')
              return (
                <div key={m.id} className="animate-forge-in mt-6 flex gap-3">
                  <Avatar kind="assistant" />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-center gap-2 text-[12px] text-muted">
                      <span className="font-medium text-fg">Aidly AI</span>
                      <span>· {m.model}</span>
                      {m.tokens && <span className="font-mono text-[11px]">· {fmt(m.tokens)} tok</span>}
                      {m.streaming && <Loader2 className="size-3 animate-spin text-action-fg" />}
                    </div>
                    <Markdown text={m.text} />
                  </div>
                </div>
              )
            return (
              <div key={m.id} className="animate-forge-in pl-10">
                {m.kind === 'tool' && <ToolCard call={m.call} defaultOpen={m.call.status === 'running'} />}
                {m.kind === 'agents' && <AgentsCard />}
                {m.kind === 'approval' && <ApprovalCard approvalId={m.approvalId} />}
              </div>
            )
          })}
          {streamErr && (
            <div className="my-3 rounded-xl border border-danger/40 bg-danger/[0.06] px-3.5 py-2.5 text-[12.5px] text-danger-fg">
              {streamErr}
            </div>
          )}
          {showTail && (
            <div className="pl-10">
              <StateTail
                state={state}
                onRetry={() => {
                  const lastUser = [...msgs].reverse().find((m) => m.kind === 'user')
                  if (s.daemonConnected && lastUser?.kind === 'user') {
                    void send(lastUser.text, lastUser.files || [])
                  } else {
                    replyMock('Retry the previous request')
                  }
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Execution status + composer */}
      <div className="shrink-0 px-6 pb-4">
        <div className="mx-auto max-w-[760px]">
          <div
            role="status"
            aria-label="Execution state"
            className="mb-2 flex items-center gap-2 px-1 text-[11.5px]"
            aria-live="polite"
          >
            {busy ? (
              <Loader2 className={cx('size-3 animate-spin', toneText[meta.tone])} />
            ) : (
              <span
                className={cx(
                  'size-1.5 rounded-full',
                  toneDot[meta.tone],
                  state === 'approval' && 'animate-forge-pulse'
                )}
              />
            )}
            <span className={cx('font-medium', toneText[meta.tone])}>{meta.label}</span>
            <span className="text-muted">· {s.daemonConnected ? `${s.project.name} · ${meta.desc}` : meta.desc}</span>
            {state === 'approval' && hasPendingApproval && (
              <button
                onClick={() => {
                  const a = pendingMsg?.kind === 'approval' && s.approvals.find((x) => x.id === pendingMsg.approvalId)
                  if (a) s.setApproval(a)
                }}
                className="font-medium text-accent-fg hover:underline"
              >
                Review now
              </button>
            )}
            <div className="flex-1" />
            {s.daemonConnected ? (
              <span className="flex items-center gap-1 text-success-fg">
                <CheckCircle2 className="size-3" /> Workbench live
              </span>
            ) : (
              <span className="text-muted">
                <Kbd>⌘K</Kbd> commands
              </span>
            )}
          </div>
          <Composer busy={busy} onSend={(t, f) => void send(t, f)} onStop={() => void stop()} onTool={(c) => void runTool(c)} />
        </div>
      </div>
    </div>
  )
}

const toneDot = { muted: 'bg-muted', action: 'bg-action', accent: 'bg-accent', success: 'bg-success', danger: 'bg-danger' }
const toneText = {
  muted: 'text-muted',
  action: 'text-action-fg',
  accent: 'text-accent-fg',
  success: 'text-success-fg',
  danger: 'text-danger-fg',
}
