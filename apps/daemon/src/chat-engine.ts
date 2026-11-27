import type { ActionPlan } from '@workbench/agent-workspace-mcp/core'
import type { McpManager } from './mcp-manager.js'
import type { LlmConversationItem, LlmToolDef, ProviderRegistry } from './providers.js'
import type { SessionStore } from './session-store.js'
import type {
  ActivityEvent,
  AgentMode,
  ApprovalItem,
  ChatMessage,
  ChatSession,
  ContextPartItem,
  Decision,
  McpServerSummary,
  ModelInfo,
  PermMode,
  ProjectSummary,
  ToolCallRecord,
} from './types.js'
import type { WorkbenchBridge } from './workbench-bridge.js'

const MAX_TOOL_ROUNDS = 6

const uid = () => Math.random().toString(36).slice(2, 10)
const estTokens = (text: string) => Math.max(0, Math.ceil(text.length / 4))
const nowClock = () => new Date().toTimeString().slice(0, 8)

function classifyRisk(server: string, tool: string, args: Record<string, unknown>): 'normal' | 'warning' | 'critical' {
  const raw = `${tool} ${JSON.stringify(args)}`.toLowerCase()
  if (/(rm\s+-rf|drop\s+|reset\s+--hard|force|migrate|delete|kill|execute_approved_action)/.test(raw)) {
    return 'critical'
  }
  if (server === 'workspace' && (tool === 'write_file' || tool === 'run_command')) {
    return 'warning'
  }
  return 'warning'
}

function formatCommandPreview(server: string, tool: string, args: Record<string, unknown>): string {
  if (server === 'workspace' && tool === 'run_command' && typeof args.command === 'string') {
    return args.command
  }
  return `${server}.${tool} ${JSON.stringify(args)}`
}

export type StreamEvent =
  | { type: 'session'; session: ChatSession }
  | { type: 'state'; execState: ChatSession['execState'] }
  | { type: 'message_add'; message: ChatMessage }
  | { type: 'message_patch'; id: string; text?: string; tokens?: number; streaming?: boolean; call?: ToolCallRecord }
  | { type: 'approval_required'; approval: ApprovalItem }
  | { type: 'error'; message: string }
  | { type: 'done'; session: ChatSession }

export class ChatEngine {
  private activeAborts = new Map<string, AbortController>()

  constructor(
    private bridge: WorkbenchBridge,
    private mcp: McpManager,
    private providers: ProviderRegistry,
    private sessions: SessionStore
  ) {}

  public stopSession(project: ProjectSummary, sessionId: string): ChatSession | null {
    const ac = this.activeAborts.get(sessionId)
    if (ac) {
      ac.abort()
      this.activeAborts.delete(sessionId)
    }
    const session = this.sessions.getSession(project, sessionId)
    if (!session) return null
    session.messages = session.messages.map((m) =>
      m.kind === 'tool' && m.call.status === 'running'
        ? { ...m, call: { ...m.call, status: 'error', result: 'Cancelled by user' } }
        : m
    )
    session.execState = 'interrupted'
    return this.sessions.saveSession(project, session)
  }

  public listApprovals(project: ProjectSummary, session?: ChatSession | null): ApprovalItem[] {
    const svc = this.bridge.getApprovalService(project.rootPath)
    const plans = svc.listAllPlans()
    return plans.map((p) => this.planToApproval(project, p, session))
  }

  private planToApproval(
    project: ProjectSummary,
    plan: ActionPlan,
    session?: ChatSession | null
  ): ApprovalItem {
    const pendingMeta = session?.pendingExecutions?.[plan.plan_id]
    const risk: ApprovalItem['risk'] =
      plan.risk_level === 'critical' || plan.risk_level === 'high'
        ? 'critical'
        : plan.risk_level === 'low'
          ? 'normal'
          : 'warning'

    const decision: Decision | undefined =
      plan.status === 'REJECTED'
        ? 'deny'
        : plan.status === 'APPROVED' || plan.status === 'EXECUTED'
          ? 'once'
          : undefined

    return {
      id: plan.plan_id,
      planId: plan.plan_id,
      action: plan.title,
      target: plan.target,
      tool: pendingMeta ? `${pendingMeta.server}.${pendingMeta.toolName}` : 'agent-workspace.action',
      project: project.name,
      projectId: project.id,
      risk,
      command: plan.commands.join(' && '),
      agent: `Aidly AI · ${session?.id || project.id}`,
      why: plan.why,
      how: plan.how,
      rollbackPlan: plan.rollback_plan,
      status: plan.status,
      decision,
      createdAt: plan.created_at,
      plan,
    }
  }

  private buildSystemPrompt(
    project: ProjectSummary,
    mode: AgentMode,
    mind: ReturnType<WorkbenchBridge['loadProjectMind']>
  ): string {
    const modeNote =
      mode === 'Chat'
        ? 'Mode: CHAT (Conversational only — no tools are enabled in this mode.)'
        : mode === 'Plan'
          ? 'Mode: PLAN (Read-only inspection mode — inspect files, rules, and memory without modifying anything.)'
          : 'Mode: AGENT (Full engineering mode — read tools execute directly; any write/command action requires human approval via the Plan-First gate.)'

    return [
      `You are Aidly AI, a project-isolated engineering harness agent operating strictly inside '${project.name}' (${project.id}, profile: ${project.profile}).`,
      `Repository root: ${project.rootPath}`,
      `Branch: ${project.branch} | Git identity: ${project.identity} (expected: ${project.expectedEmail}) | 8-point verification: ${project.verification.passed ? 'PASS' : 'FAIL'}`,
      modeNote,
      '',
      '### Hard Isolation Rules',
      '- Work ONLY inside the active project root. Never reference or request files from sibling projects.',
      '- Never echo secrets, API keys, or .env contents.',
      '- Cite file paths and actual tool outputs honestly.',
      '',
      mind.globalRules ? `### Global Workbench Rules (excerpt)\n${mind.globalRules.slice(0, 2200)}` : '',
      mind.agentsMd ? `### Project AGENTS.md\n${mind.agentsMd.slice(0, 2200)}` : '',
      mind.statusMd ? `### Project .agent/STATUS.md\n${mind.statusMd.slice(0, 1200)}` : '',
      mind.contextMd ? `### Project .agent/CONTEXT.md\n${mind.contextMd.slice(0, 1600)}` : '',
      mind.memoryIndexMd ? `### Scoped Project Memory Index (INDEX.md)\n${mind.memoryIndexMd.slice(0, 1600)}` : '',
    ]
      .filter(Boolean)
      .join('\n\n')
  }

  private buildToolsForMode(
    servers: McpServerSummary[],
    mode: AgentMode
  ): { defs: LlmToolDef[]; routeMap: Map<string, { server: string; tool: string; perm: 'read' | 'write' }> } {
    const defs: LlmToolDef[] = []
    const routeMap = new Map<string, { server: string; tool: string; perm: 'read' | 'write' }>()

    if (mode === 'Chat') return { defs, routeMap }

    for (const srv of servers) {
      if (srv.status !== 'connected') continue
      for (const tool of srv.tools) {
        if (mode === 'Plan' && tool.perm === 'write') continue
        const llmName = `${srv.id.replace(/[^a-zA-Z0-9_]/g, '_')}__${tool.name.replace(/[^a-zA-Z0-9_]/g, '_')}`
        routeMap.set(llmName, { server: srv.id, tool: tool.name, perm: tool.perm })
        defs.push({
          name: llmName,
          description: `[${srv.id}.${tool.name}] (${tool.perm}) ${tool.desc}`,
          parameters: tool.inputSchema || { type: 'object', properties: {} },
        })
      }
    }

    return { defs, routeMap }
  }

  private computeContextParts(
    project: ProjectSummary,
    mind: ReturnType<WorkbenchBridge['loadProjectMind']>,
    session: ChatSession,
    toolDefs: LlmToolDef[],
    latestUserText = ''
  ): ContextPartItem[] {
    const historyChars = session.messages
      .filter((m) => m.kind === 'user' || m.kind === 'assistant')
      .map((m) => (m.kind === 'user' || m.kind === 'assistant' ? m.text : ''))
      .join('\n').length

    const toolOutputChars = session.messages
      .filter((m) => m.kind === 'tool')
      .map((m) => (m.kind === 'tool' ? m.call.result || '' : ''))
      .join('\n').length

    const parts: ContextPartItem[] = [
      {
        k: 'Global instructions',
        t: estTokens(mind.globalRules.slice(0, 2200)),
        c: '#64748B',
        src: 'core/GLOBAL_RULES.md',
        origin: { route: 'instructions', ref: 'global' },
        sample: mind.globalRules.slice(0, 140),
      },
      {
        k: 'Project instructions',
        t: estTokens(mind.agentsMd.slice(0, 2200)),
        c: '#8B5CF6',
        src: `${project.name}/AGENTS.md`,
        origin: { route: 'instructions', ref: 'project' },
        sample: mind.agentsMd.slice(0, 140) || 'No AGENTS.md present.',
      },
      {
        k: 'Context & status',
        t: estTokens(mind.contextMd.slice(0, 1600) + mind.statusMd.slice(0, 1200)),
        c: '#06B6D4',
        src: '.agent/CONTEXT.md + STATUS.md',
        origin: { route: 'memory', ref: 'context' },
        sample: mind.statusMd.slice(0, 140) || mind.contextMd.slice(0, 140),
      },
      {
        k: 'Scoped memory index',
        t: estTokens(mind.memoryIndexMd.slice(0, 1600)),
        c: '#22C55E',
        src: `memory://${project.profile}/${project.id}`,
        origin: { route: 'memory', ref: 'project' },
        sample: mind.memoryIndexMd.slice(0, 140) || 'No project memory entries yet.',
      },
      {
        k: 'Conversation history',
        t: Math.ceil(historyChars / 4),
        c: '#3B82F6',
        src: `${session.messages.filter((m) => m.kind === 'user' || m.kind === 'assistant').length} turns`,
        origin: { route: 'chat', ref: '' },
        sample: 'Active session conversation turns',
      },
      {
        k: 'Tool definitions',
        t: estTokens(JSON.stringify(toolDefs)),
        c: '#EC4899',
        src: `${toolDefs.length} active tools`,
        origin: { route: 'mcp', ref: '' },
        sample: toolDefs.slice(0, 4).map((d) => d.name).join(', ') || 'No tools in Chat mode',
      },
      {
        k: 'Tool outputs',
        t: Math.ceil(toolOutputChars / 4),
        c: '#EF4444',
        src: `${session.messages.filter((m) => m.kind === 'tool').length} calls`,
        origin: { route: 'chat', ref: '' },
        sample: 'Tool results retained in current session',
      },
      {
        k: 'New user message',
        t: estTokens(latestUserText),
        c: '#CBD5E1',
        src: 'Current turn',
        origin: { route: 'chat', ref: '' },
        sample: latestUserText.slice(0, 120),
      },
    ]

    return parts.filter((p) => p.t > 0)
  }

  private buildConversationMessages(
    systemPrompt: string,
    session: ChatSession
  ): LlmConversationItem[] {
    const out: LlmConversationItem[] = [{ role: 'system', content: systemPrompt }]
    for (const m of session.messages.slice(-40)) {
      if (m.kind === 'user') {
        const attachmentNote =
          m.files && m.files.length > 0 ? `\n\n[Attached files: ${m.files.join(', ')}]` : ''
        out.push({ role: 'user', content: m.text + attachmentNote })
      } else if (m.kind === 'assistant') {
        if (m.text) out.push({ role: 'assistant', content: m.text })
      } else if (m.kind === 'tool' && m.call.status !== 'running') {
        out.push({
          role: 'user',
          content: `[Tool ${m.call.server}.${m.call.tool} (${m.call.status})]\nArgs: ${JSON.stringify(
            m.call.args
          )}\nResult:\n${m.call.result || ''}`,
        })
      }
    }
    return out
  }

  private addActivity(session: ChatSession, ev: Omit<ActivityEvent, 't'>): void {
    session.activity = [{ t: nowClock(), ...ev }, ...session.activity].slice(0, 50)
  }

  private trackFileFromTool(session: ChatSession, server: string, tool: string, args: Record<string, unknown>): void {
    if (server !== 'workspace' || typeof args.path !== 'string') return
    const p = args.path
    const kind = tool === 'write_file' ? ('Modified' as const) : ('Referenced' as const)
    const exists = session.files.find((f) => f.p === p)
    if (!exists) {
      session.files.push({ p, kind, add: tool === 'write_file' ? 1 : 0, del: 0 })
    } else if (tool === 'write_file') {
      exists.kind = 'Modified'
    }
  }

  public async runTurn(params: {
    project: ProjectSummary
    sessionId: string
    text: string
    files?: string[]
    modelId?: string
    mode: AgentMode
    permMode: PermMode
    emit: (ev: StreamEvent) => void
  }): Promise<ChatSession> {
    const { project, sessionId, text, files = [], mode, permMode, emit } = params
    let session = this.sessions.getSession(project, sessionId)
    if (!session) {
      session = this.sessions.createSession(project, params.modelId || 'ollama', text.slice(0, 48))
    }
    if (session.messages.length === 0 && text.trim()) {
      session.title = text.trim().slice(0, 52)
    }

    const model = await this.providers.resolveModel(params.modelId || session.modelId)
    session.modelId = model.id

    const userMsg: ChatMessage = {
      id: uid(),
      kind: 'user',
      text,
      files,
      createdAt: new Date().toISOString(),
    }
    session.messages.push(userMsg)
    for (const f of files) {
      if (!session.files.some((x) => x.p === f)) {
        session.files.push({ p: f, kind: 'Attached', add: 0, del: 0 })
      }
    }

    emit({ type: 'message_add', message: userMsg })

    return this.executeAgentLoop({ project, session, model, mode, permMode, latestUserText: text, emit })
  }

  public async executeManualTool(params: {
    project: ProjectSummary
    sessionId: string
    server: string
    tool: string
    args: Record<string, unknown>
    permMode: PermMode
    modelId?: string
    emit: (ev: StreamEvent) => void
  }): Promise<ChatSession> {
    const { project, sessionId, server, tool, args, permMode, emit } = params
    const session =
      this.sessions.getSession(project, sessionId) ||
      this.sessions.createSession(project, params.modelId || 'ollama')

    const isWrite = this.mcp.isWriteTool(server, tool)
    if (isWrite) {
      if (!project.verification.passed) {
        const call: ToolCallRecord = {
          id: uid(),
          server,
          tool,
          args,
          status: 'error',
          perm: 'write',
          result: 'Blocked: 8-point project identity verification failed.',
        }
        const msg: ChatMessage = { id: uid(), kind: 'tool', call, createdAt: new Date().toISOString() }
        session.messages.push(msg)
        session.execState = 'failed'
        this.sessions.saveSession(project, session)
        emit({ type: 'message_add', message: msg })
        emit({ type: 'done', session })
        return session
      }

      const key = `${server}.${tool}`
      const canAuto = permMode === 'Allow approved' && session.sessionApprovedTools.includes(key)
      if (!canAuto) {
        return this.pauseForApproval({
          project,
          session,
          server,
          tool,
          args,
          modelId: session.modelId,
          mode: 'Agent',
          permMode,
          emit,
        })
      }
    }

    const toolMsgId = uid()
    const runningCall: ToolCallRecord = {
      id: toolMsgId,
      server,
      tool,
      args,
      status: 'running',
      perm: isWrite ? 'write' : 'read',
    }
    const toolMsg: ChatMessage = {
      id: toolMsgId,
      kind: 'tool',
      call: runningCall,
      createdAt: new Date().toISOString(),
    }
    session.messages.push(toolMsg)
    session.execState = 'tool'
    emit({ type: 'message_add', message: toolMsg })
    emit({ type: 'state', execState: 'tool' })

    const res = await this.mcp.callTool(project, server, tool, args)
    const doneCall: ToolCallRecord = {
      ...runningCall,
      status: res.isError ? 'error' : 'done',
      ms: res.ms,
      result: res.result,
    }
    session.messages = session.messages.map((m) => (m.id === toolMsgId ? { ...m, call: doneCall } : m))
    this.trackFileFromTool(session, server, tool, args)
    this.addActivity(session, { k: 'tool', d: `${server}.${tool}`, m: `${res.ms}ms` })
    session.execState = 'completed'
    this.sessions.saveSession(project, session)

    emit({ type: 'message_patch', id: toolMsgId, call: doneCall })
    emit({ type: 'done', session })
    return session
  }

  private pauseForApproval(params: {
    project: ProjectSummary
    session: ChatSession
    server: string
    tool: string
    args: Record<string, unknown>
    modelId: string
    mode: AgentMode
    permMode: PermMode
    emit: (ev: StreamEvent) => void
  }): ChatSession {
    const { project, session, server, tool, args, modelId, mode, permMode, emit } = params
    const risk = classifyRisk(server, tool, args)
    const cmdPreview = formatCommandPreview(server, tool, args)
    const approvalSvc = this.bridge.getApprovalService(project.rootPath)
    const plan = approvalSvc.proposePlan({
      title: `Execute ${server}.${tool}`,
      target: typeof args.path === 'string' ? args.path : `${project.id}:${server}`,
      why: `Agent requested write/state-changing tool '${server}.${tool}' while operating in '${permMode}' mode.`,
      how: `Run ${server}.${tool} inside verified project root ${project.rootPath}.`,
      commands: [cmdPreview],
      risk_level: risk === 'critical' ? 'critical' : 'medium',
      rollback_plan: 'Inspect git diff or revert affected file/memory changes inside the project repo.',
    })

    session.pendingExecutions[plan.plan_id] = {
      planId: plan.plan_id,
      approvalId: plan.plan_id,
      server,
      toolName: tool,
      args,
      perm: 'write',
      modelId,
      mode,
      permMode,
    }

    const apMsg: ChatMessage = {
      id: uid(),
      kind: 'approval',
      approvalId: plan.plan_id,
      createdAt: new Date().toISOString(),
    }
    session.messages.push(apMsg)
    session.execState = 'approval'
    this.addActivity(session, { k: 'approval', d: `Approval queued · ${plan.plan_id}`, m: `${server}.${tool}` })
    this.sessions.saveSession(project, session)

    emit({ type: 'message_add', message: apMsg })
    emit({ type: 'approval_required', approval: this.planToApproval(project, plan, session) })
    emit({ type: 'state', execState: 'approval' })
    emit({ type: 'done', session })
    return session
  }

  public async resolveApproval(params: {
    project: ProjectSummary
    planId: string
    decision: Decision
    sessionId?: string
    emit?: (ev: StreamEvent) => void
  }): Promise<{ approval: ApprovalItem; session: ChatSession | null }> {
    const { project, planId, decision, emit = () => {} } = params
    const approvalSvc = this.bridge.getApprovalService(project.rootPath)

    const allSessions = this.sessions.listSessions(project)
    let session =
      (params.sessionId ? this.sessions.getSession(project, params.sessionId) : null) ||
      allSessions.find((s) => Boolean(s.pendingExecutions?.[planId])) ||
      allSessions[0] ||
      null

    const pending = session?.pendingExecutions?.[planId]

    if (decision === 'deny') {
      const rejected = approvalSvc.rejectPlan(planId, 'Denied by developer in Aidly AI')
      this.sessions.appendAudit(project, {
        actor: `Aidly AI · ${session?.id || project.id}`,
        action: rejected.title,
        target: rejected.target,
        tool: pending ? `${pending.server}.${pending.toolName}` : 'agent-workspace',
        risk: rejected.risk_level === 'critical' ? 'critical' : 'warning',
        decision: 'deny',
      })

      if (session) {
        delete session.pendingExecutions[planId]
        const denyMsg: ChatMessage = {
          id: uid(),
          kind: 'assistant',
          model: session.modelId,
          text: `Understood — I did not run **${pending ? `${pending.server}.${pending.toolName}` : planId}**. The workspace remains unchanged; let me know how you'd like to proceed.`,
          createdAt: new Date().toISOString(),
        }
        session.messages.push(denyMsg)
        session.execState = 'completed'
        this.sessions.saveSession(project, session)
        emit({ type: 'message_add', message: denyMsg })
        emit({ type: 'done', session })
      }

      return { approval: this.planToApproval(project, rejected, session), session }
    }

    const approved = approvalSvc.approvePlan(planId, project.identity || 'human_developer')
    this.sessions.appendAudit(project, {
      actor: `Aidly AI · ${session?.id || project.id}`,
      action: approved.title,
      target: approved.target,
      tool: pending ? `${pending.server}.${pending.toolName}` : 'agent-workspace',
      risk: approved.risk_level === 'critical' ? 'critical' : 'warning',
      decision,
    })

    if (session && pending) {
      if (decision === 'session' && approved.risk_level !== 'critical') {
        const key = `${pending.server}.${pending.toolName}`
        if (!session.sessionApprovedTools.includes(key)) {
          session.sessionApprovedTools.push(key)
        }
      }
      delete session.pendingExecutions[planId]

      const toolMsgId = uid()
      const call: ToolCallRecord = {
        id: toolMsgId,
        server: pending.server,
        tool: pending.toolName,
        args: pending.args,
        status: 'running',
        perm: 'write',
        planId,
      }
      const toolMsg: ChatMessage = {
        id: toolMsgId,
        kind: 'tool',
        call,
        createdAt: new Date().toISOString(),
      }
      session.messages.push(toolMsg)
      session.execState = 'tool'
      emit({ type: 'message_add', message: toolMsg })
      emit({ type: 'state', execState: 'tool' })

      const res = await this.mcp.callTool(project, pending.server, pending.toolName, pending.args)
      approvalSvc.markExecuted(planId)
      const doneCall: ToolCallRecord = {
        ...call,
        status: res.isError ? 'error' : 'done',
        ms: res.ms,
        result: res.result,
      }
      session.messages = session.messages.map((m) => (m.id === toolMsgId ? { ...m, call: doneCall } : m))
      this.trackFileFromTool(session, pending.server, pending.toolName, pending.args)
      this.addActivity(session, {
        k: 'tool',
        d: `${pending.server}.${pending.toolName} (approved)`,
        m: `${res.ms}ms`,
      })
      this.sessions.saveSession(project, session)
      emit({ type: 'message_patch', id: toolMsgId, call: doneCall })

      const model = await this.providers.resolveModel(pending.modelId)
      session = await this.executeAgentLoop({
        project,
        session,
        model,
        mode: pending.mode,
        permMode: pending.permMode,
        latestUserText: '',
        emit,
      })
    }

    const updatedPlan = approvalSvc.getPlan(planId) || approved
    return { approval: this.planToApproval(project, updatedPlan, session), session }
  }

  private async executeAgentLoop(params: {
    project: ProjectSummary
    session: ChatSession
    model: ModelInfo
    mode: AgentMode
    permMode: PermMode
    latestUserText: string
    emit: (ev: StreamEvent) => void
  }): Promise<ChatSession> {
    const { project, session, model, mode, permMode, latestUserText, emit } = params
    const abort = new AbortController()
    this.activeAborts.set(session.id, abort)

    try {
      const mind = this.bridge.loadProjectMind(project)
      const servers = await this.mcp.listServers(project)
      const { defs: tools, routeMap } = this.buildToolsForMode(servers, mode)
      const systemPrompt = this.buildSystemPrompt(project, mode, mind)

      session.contextParts = this.computeContextParts(project, mind, session, tools, latestUserText)
      session.usage.context = session.contextParts.reduce((sum, p) => sum + p.t, 0)
      this.sessions.saveSession(project, session)

      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        if (abort.signal.aborted) break

        session.execState = 'generating'
        emit({ type: 'state', execState: 'generating' })

        const assistantId = uid()
        let assistantAdded = false
        let accText = ''

        const conv = this.buildConversationMessages(systemPrompt, session)
        const result = await this.providers.streamChat({
          model,
          messages: conv,
          tools,
          signal: abort.signal,
          onTextDelta: (delta) => {
            accText += delta
            if (!assistantAdded) {
              assistantAdded = true
              const msg: ChatMessage = {
                id: assistantId,
                kind: 'assistant',
                model: model.label,
                text: accText,
                streaming: true,
                createdAt: new Date().toISOString(),
              }
              session.messages.push(msg)
              emit({ type: 'message_add', message: msg })
            } else {
              emit({ type: 'message_patch', id: assistantId, text: accText, streaming: true })
            }
          },
        })

        session.usage.input += result.usage.input
        session.usage.output += result.usage.output
        session.usage.cached += result.usage.cached
        session.usage.reasoning += result.usage.reasoning
        session.usage.lifetime += result.usage.input + result.usage.output
        session.contextParts = this.computeContextParts(project, mind, session, tools, latestUserText)
        session.usage.context = session.contextParts.reduce((sum, p) => sum + p.t, 0)

        if (assistantAdded) {
          session.messages = session.messages.map((m) =>
            m.id === assistantId && m.kind === 'assistant'
              ? { ...m, text: result.text || accText, tokens: result.usage.output, streaming: false }
              : m
          )
          emit({
            type: 'message_patch',
            id: assistantId,
            text: result.text || accText,
            tokens: result.usage.output,
            streaming: false,
          })
        } else if (result.text.trim()) {
          const msg: ChatMessage = {
            id: assistantId,
            kind: 'assistant',
            model: model.label,
            text: result.text,
            tokens: result.usage.output,
            streaming: false,
            createdAt: new Date().toISOString(),
          }
          session.messages.push(msg)
          emit({ type: 'message_add', message: msg })
        }

        this.addActivity(session, {
          k: 'model',
          d: `${model.label} · ${mode}`,
          m: `${result.usage.input} in / ${result.usage.output} out`,
        })

        if (result.toolCalls.length === 0) {
          session.execState = 'completed'
          this.sessions.saveSession(project, session)
          emit({ type: 'done', session })
          return session
        }

        // Execute tool calls sequentially so approval gates pause cleanly
        for (const tc of result.toolCalls) {
          const route = routeMap.get(tc.name)
          if (!route) {
            const unknownCall: ToolCallRecord = {
              id: uid(),
              server: 'harness',
              tool: tc.name,
              args: tc.args,
              status: 'error',
              perm: 'read',
              result: `Tool '${tc.name}' is not available in ${mode} mode.`,
            }
            const msg: ChatMessage = { id: uid(), kind: 'tool', call: unknownCall, createdAt: new Date().toISOString() }
            session.messages.push(msg)
            emit({ type: 'message_add', message: msg })
            continue
          }

          if (route.perm === 'write') {
            if (!project.verification.passed) {
              const blockedCall: ToolCallRecord = {
                id: uid(),
                server: route.server,
                tool: route.tool,
                args: tc.args,
                status: 'error',
                perm: 'write',
                result: '8-point identity verification failed. Write operations are blocked.',
              }
              const msg: ChatMessage = { id: uid(), kind: 'tool', call: blockedCall, createdAt: new Date().toISOString() }
              session.messages.push(msg)
              emit({ type: 'message_add', message: msg })
              continue
            }

            if (permMode === 'Restricted') {
              const deniedCall: ToolCallRecord = {
                id: uid(),
                server: route.server,
                tool: route.tool,
                args: tc.args,
                status: 'error',
                perm: 'write',
                result: 'Permission mode is Restricted; write tools are disabled.',
              }
              const msg: ChatMessage = { id: uid(), kind: 'tool', call: deniedCall, createdAt: new Date().toISOString() }
              session.messages.push(msg)
              emit({ type: 'message_add', message: msg })
              continue
            }

            const key = `${route.server}.${route.tool}`
            const risk = classifyRisk(route.server, route.tool, tc.args)
            const autoAllowed =
              permMode === 'Allow approved' &&
              risk !== 'critical' &&
              session.sessionApprovedTools.includes(key)

            if (!autoAllowed) {
              return this.pauseForApproval({
                project,
                session,
                server: route.server,
                tool: route.tool,
                args: tc.args,
                modelId: model.id,
                mode,
                permMode,
                emit,
              })
            }

            this.sessions.appendAudit(project, {
              actor: `Aidly AI · ${session.id}`,
              action: `Auto-run ${key}`,
              target: project.id,
              tool: key,
              risk,
              decision: 'auto',
            })
          }

          const toolMsgId = uid()
          const runningCall: ToolCallRecord = {
            id: toolMsgId,
            server: route.server,
            tool: route.tool,
            args: tc.args,
            status: 'running',
            perm: route.perm,
          }
          const toolMsg: ChatMessage = {
            id: toolMsgId,
            kind: 'tool',
            call: runningCall,
            createdAt: new Date().toISOString(),
          }
          session.messages.push(toolMsg)
          session.execState = 'tool'
          emit({ type: 'message_add', message: toolMsg })
          emit({ type: 'state', execState: 'tool' })

          const res = await this.mcp.callTool(project, route.server, route.tool, tc.args)
          const doneCall: ToolCallRecord = {
            ...runningCall,
            status: res.isError ? 'error' : 'done',
            ms: res.ms,
            result: res.result,
          }
          session.messages = session.messages.map((m) => (m.id === toolMsgId ? { ...m, call: doneCall } : m))
          this.trackFileFromTool(session, route.server, route.tool, tc.args)
          this.addActivity(session, { k: 'tool', d: `${route.server}.${route.tool}`, m: `${res.ms}ms` })
          this.sessions.saveSession(project, session)
          emit({ type: 'message_patch', id: toolMsgId, call: doneCall })
        }
      }

      session.execState = abort.signal.aborted ? 'interrupted' : 'completed'
      this.sessions.saveSession(project, session)
      emit({ type: 'done', session })
      return session
    } catch (err: any) {
      if (abort.signal.aborted || err?.name === 'AbortError') {
        session.execState = 'interrupted'
        this.sessions.saveSession(project, session)
        emit({ type: 'done', session })
        return session
      }
      session.execState = 'failed'
      this.sessions.saveSession(project, session)
      emit({ type: 'error', message: err?.message || String(err) })
      emit({ type: 'done', session })
      return session
    } finally {
      this.activeAborts.delete(session.id)
    }
  }
}
