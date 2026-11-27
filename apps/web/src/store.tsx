import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  APPROVALS,
  AUDIT_SEED,
  AUTOMATION_SEED,
  MCP_SERVERS,
  MODELS,
  PROJECTS,
  SESSIONS,
  TASKS,
  type Approval,
  type AuditEntry,
  type Automation,
  type Model,
  type Project,
  type Route,
  type Task,
} from './data'
import { INSTRUCTION_LAYERS, type InstructionLayer } from './memory'
import {
  api,
  desktop,
  mapRawProjectToUi,
  type GlobalMemoryFile,
  type KnowledgeDocItem,
  type LiveApproval,
  type LiveMcpServer,
  type LiveMemoryBundle,
  type LiveProject,
  type LiveProvider,
  type LiveRepo,
  type LiveSession,
  type StreamEvent,
} from './lib/api'

export type InspectorTab = 'context' | 'tools' | 'files' | 'activity'
export type { Approval }
export type AgentMode = 'Chat' | 'Plan' | 'Agent'
export type PermMode = 'Ask every time' | 'Allow approved' | 'Restricted' | 'Custom'
export type Decision = 'once' | 'session' | 'deny'
export type MemoryTab = 'project' | 'global' | 'knowledge' | 'logs' | 'tree' | 'context'
export type AnalyticsTab = 'overview' | 'sessions' | 'models' | 'projects' | 'tokens' | 'costs' | 'tools' | 'traces'
export type Toast = { id: number; title: string; tone: 'success' | 'danger' | 'neutral' }

export type Usage = {
  input: number
  output: number
  cached: number
  reasoning: number
  context: number
  children: number
  lifetime: number
}

function usePersisted<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem('forge:' + key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    localStorage.setItem('forge:' + key, JSON.stringify(v))
  }, [key, v])
  return [v, setV] as const
}

const IS_TEST = Boolean(import.meta.env?.VITEST)

function useStoreValue() {
  const [route, setRoute] = usePersisted<Route>('route', 'chat')
  const [themePref, setThemePref] = usePersisted<'dark' | 'light' | 'system'>('theme', 'dark')
  const [systemDark, setSystemDark] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
  )
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = (e: MediaQueryListEvent) => setSystemDark(e.matches)
    mq.addEventListener?.('change', on)
    return () => mq.removeEventListener?.('change', on)
  }, [])
  const theme: 'dark' | 'light' = themePref === 'system' ? (systemDark ? 'dark' : 'light') : themePref
  const [collapsed, setCollapsed] = usePersisted('sidebar-collapsed', false)
  const [inspectorOpen, setInspectorOpen] = usePersisted('inspector-open', true)
  const [inspectorTab, setInspectorTab] = usePersisted<InspectorTab>('inspector-tab', 'context')
  const [inspectorWidth, setInspectorWidth] = usePersisted('inspector-width', 330)
  const [modelId, setModelId] = usePersisted('model', 'gpt-5')
  const [projectId, setProjectId] = usePersisted('project', 'prj-pride')
  const [agentMode, setAgentMode] = usePersisted<AgentMode>('mode', 'Agent')
  const [permMode, setPermMode] = usePersisted<PermMode>('perm', 'Ask every time')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [usageOpen, setUsageOpen] = useState(false)
  const [approval, setApproval] = useState<(LiveApproval & { onResolve?: (r: Decision) => void }) | null>(null)

  const [approvals, setApprovals] = useState<LiveApproval[]>(APPROVALS)
  const [decisions, setDecisions] = useState<Record<string, Decision>>({})
  const [tasks, setTasks] = useState<Task[]>(TASKS)
  const [analyticsTab, setAnalyticsTab] = useState<AnalyticsTab>('overview')
  const [automations, setAutomations] = useState<Automation[]>(AUTOMATION_SEED)
  const [memoryTab, setMemoryTab] = useState<MemoryTab>('project')
  const [instrLayer, setInstrLayer] = useState<'global' | 'project' | 'path' | 'session'>('project')
  const [audit, setAudit] = useState<AuditEntry[]>(AUDIT_SEED)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [usage, setUsage] = useState<Usage>({
    input: 124_800,
    output: 28_400,
    cached: 61_200,
    reasoning: 9_800,
    context: 168_000,
    children: 31_400,
    lifetime: 18_420_000,
  })

  // Live Daemon & Desktop State
  const isDesktop = desktop.isDesktop()
  const [daemonConnected, setDaemonConnected] = useState(false)
  const [daemonError, setDaemonError] = useState<string | null>(null)
  const [liveProjects, setLiveProjects] = useState<LiveProject[]>([])
  const [liveModels, setLiveModels] = useState<Model[]>(MODELS)
  const [liveProviders, setLiveProviders] = useState<LiveProvider[]>([])
  const [liveMcpServers, setLiveMcpServers] = useState<LiveMcpServer[]>(MCP_SERVERS as unknown as LiveMcpServer[])
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([])
  const [activeSession, setActiveSessionState] = useState<LiveSession | null>(null)
  const [projectFiles, setProjectFiles] = useState<string[]>([])
  const [gitChanges, setGitChanges] = useState<Array<{ path: string; kind: 'Created' | 'Modified' }>>([])
  const [liveRepos, setLiveRepos] = useState<LiveRepo[]>([])
  const [liveInstructions, setLiveInstructions] = useState<InstructionLayer[]>(INSTRUCTION_LAYERS)
  const [liveMemory, setLiveMemory] = useState<LiveMemoryBundle | null>(null)
  const [liveGlobalMemory, setLiveGlobalMemory] = useState<GlobalMemoryFile[]>([])
  const [liveKnowledge, setLiveKnowledge] = useState<KnowledgeDocItem[]>([])

  const chatStreamApprovalRef = useRef<
    ((planId: string, decision: Decision) => Promise<void>) | null
  >(null)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
  }, [theme])

  const toast = useCallback((title: string, tone: Toast['tone'] = 'neutral') => {
    const id = Date.now() + Math.random()
    setToasts((t) => [...t, { id, title, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])

  const syncFromSession = useCallback((sess: LiveSession | null) => {
    setActiveSessionState(sess)
    if (!sess) return
    setUsage({
      input: sess.usage.input,
      output: sess.usage.output,
      cached: sess.usage.cached,
      reasoning: sess.usage.reasoning,
      context: sess.usage.context,
      children: sess.usage.children,
      lifetime: sess.usage.lifetime,
    })
  }, [])

  const applyApprovalsFromServer = useCallback((list: LiveApproval[]) => {
    setApprovals(list)
    const nextDec: Record<string, Decision> = {}
    for (const a of list) {
      if (a.decision) nextDec[a.id] = a.decision
    }
    setDecisions(nextDec)
  }, [])

  const refreshWorkbench = useCallback(async () => {
    if (IS_TEST) return
    try {
      const boot = await api.getBootstrap()
      const mappedProjects = boot.projects.map(mapRawProjectToUi)
      setDaemonConnected(true)
      setDaemonError(null)
      setLiveProjects(mappedProjects)
      setProjectId(boot.activeProject.id)
      if (boot.models.length > 0) {
        setLiveModels(boot.models)
        if (!boot.models.some((m) => m.id === modelId)) {
          setModelId(boot.activeSession?.modelId || boot.models[0].id)
        }
      }
      setLiveProviders(boot.providers)
      setLiveMcpServers(boot.mcpServers)
      setLiveSessions(boot.sessions)
      syncFromSession(boot.activeSession)
      applyApprovalsFromServer(boot.approvals)
      setAudit(boot.audit)
      setProjectFiles(boot.projectFiles)
      setGitChanges(boot.gitChanges)
      if (boot.repos) setLiveRepos(boot.repos)
      if (boot.instructions) setLiveInstructions(boot.instructions)
      if (boot.memory) setLiveMemory(boot.memory)
      if (boot.globalMemory) setLiveGlobalMemory(boot.globalMemory)
      if (boot.knowledge) setLiveKnowledge(boot.knowledge)
    } catch (err: any) {
      setDaemonConnected(false)
      setDaemonError(err?.message || 'Aidly AI daemon unreachable')
    }
  }, [applyApprovalsFromServer, modelId, setModelId, setProjectId, syncFromSession])

  useEffect(() => {
    if (!IS_TEST) {
      void refreshWorkbench()
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const projectsList: Array<Project | LiveProject> = daemonConnected && liveProjects.length > 0 ? liveProjects : PROJECTS
  const modelsList = daemonConnected && liveModels.length > 0 ? liveModels : MODELS
  const model = modelsList.find((m) => m.id === modelId) ?? modelsList[0]
  const project = projectsList.find((p) => p.id === projectId) ?? projectsList[0]
  const activeLiveProject = liveProjects.find((p) => p.id === project.id) ?? null

  const switchProject = useCallback(
    async (id: string) => {
      setProjectId(id)
      if (!daemonConnected) return
      try {
        const res = await api.switchProject(id)
        if (res.activeProject) {
          const mapped = mapRawProjectToUi(res.activeProject)
          setLiveProjects((prev) => prev.map((p) => (p.id === mapped.id ? mapped : p)))
        }
        if (res.mcpServers) setLiveMcpServers(res.mcpServers)
        if (res.sessions) setLiveSessions(res.sessions)
        if (res.activeSession) syncFromSession(res.activeSession)
        if (res.approvals) applyApprovalsFromServer(res.approvals)
        if (res.audit) setAudit(res.audit)
        if (res.projectFiles) setProjectFiles(res.projectFiles)
        if (res.gitChanges) setGitChanges(res.gitChanges)
        if (res.repos) setLiveRepos(res.repos)
        if (res.instructions) setLiveInstructions(res.instructions)
        if (res.memory) setLiveMemory(res.memory)
        if (res.globalMemory) setLiveGlobalMemory(res.globalMemory)
        if (res.knowledge) setLiveKnowledge(res.knowledge)
      } catch (err: any) {
        toast(`Failed switching project: ${err?.message || err}`, 'danger')
      }
    },
    [applyApprovalsFromServer, daemonConnected, setProjectId, syncFromSession, toast]
  )

  const verifyActiveProject = useCallback(
    async (targetId?: string) => {
      if (!daemonConnected) return
      try {
        const res = await api.verifyProject(targetId || project.id)
        setLiveProjects(res.projects.map(mapRawProjectToUi))
        setLiveRepos(res.repos)
        toast(
          res.project.verification.passed
            ? `8-point verification passed for ${res.project.name}`
            : `Verification failed (${res.project.verification.failCount} issue(s))`,
          res.project.verification.passed ? 'success' : 'danger'
        )
      } catch (err: any) {
        toast(err?.message || 'Verification failed', 'danger')
      }
    },
    [daemonConnected, project.id, toast]
  )

  const registerWorkbenchProject = useCallback(
    async (dirPath: string) => {
      const res = await api.registerProject(dirPath)
      setLiveProjects(res.projects.map(mapRawProjectToUi))
      setLiveRepos(res.repos)
      await switchProject(res.project.id)
      toast(`Registered project ${res.project.name}`, 'success')
      return mapRawProjectToUi(res.project)
    },
    [switchProject, toast]
  )

  const createWorkbenchProject = useCallback(
    async (payload: {
      profile: 'office' | 'personal'
      name: string
      dir?: string
      expectedEmail?: string
      remoteOrigin?: string
      description?: string
    }) => {
      const res = await api.createProject(payload)
      setLiveProjects(res.projects.map(mapRawProjectToUi))
      setLiveRepos(res.repos)
      await switchProject(res.project.id)
      toast(`Created isolated project ${res.project.name}`, 'success')
      return mapRawProjectToUi(res.project)
    },
    [switchProject, toast]
  )

  const fixWorkbenchIdentity = useCallback(
    async (targetId: string) => {
      const res = await api.fixProjectIdentity(targetId)
      setLiveProjects(res.projects.map(mapRawProjectToUi))
      setLiveRepos(res.repos)
      toast(
        res.project.verification.passed
          ? `Git identity fixed and verified for ${res.project.name}`
          : `Updated Git identity for ${res.project.name} (${res.project.verification.failCount} remaining issue)`,
        res.project.verification.passed ? 'success' : 'neutral'
      )
      return mapRawProjectToUi(res.project)
    },
    [toast]
  )

  const saveWorkbenchInstruction = useCallback(
    async (layerId: InstructionLayer['id'], body: string) => {
      const res = await api.saveInstruction(layerId, body)
      setLiveInstructions(res.instructions)
      return res.instructions
    },
    []
  )

  const searchWorkbenchMemory = useCallback(async (q: string, category?: string) => {
    const bundle = await api.queryMemory(q, category)
    setLiveMemory(bundle)
    return bundle
  }, [])

  const addWorkbenchMemory = useCallback(
    async (payload: {
      category: 'architecture' | 'business_rule' | 'coding' | 'server' | 'decision'
      information: string
      title?: string
      source?: string
    }) => {
      const res = await api.saveMemory(payload)
      setLiveMemory(res.memory)
      setLiveKnowledge(res.knowledge)
      return res.memory
    },
    []
  )

  const promoteWorkbenchPendingMemories = useCallback(async (ids?: string[]) => {
    const res = await api.promotePendingMemories(ids)
    setLiveMemory(res.memory)
    setLiveKnowledge(res.knowledge)
    return res
  }, [])

  const toggleWorkbenchMemoryPin = useCallback(async (id: string) => {
    const res = await api.toggleMemoryPin(id)
    setLiveMemory(res.memory)
    return res.pinned
  }, [])

  const deleteWorkbenchMemory = useCallback(async (id: string) => {
    const res = await api.deleteMemory(id)
    setLiveMemory(res.memory)
    setLiveKnowledge(res.knowledge)
    return res.deleted
  }, [])

  const syncWorkbenchMemory = useCallback(async () => {
    const res = await api.syncMemoryIndex()
    setLiveMemory(res.memory)
    setLiveKnowledge(res.knowledge)
    return res.indexedCount
  }, [])

  const compactActiveSession = useCallback(
    async (sessionId?: string) => {
      const targetId = sessionId || activeSession?.id
      if (!targetId) return null
      const res = await api.compactChat(targetId)
      syncFromSession(res.session)
      setLiveSessions(res.sessions)
      toast('Compacted session history into summary tree', 'success')
      return res.session
    },
    [activeSession?.id, syncFromSession, toast]
  )

  const createNewChat = useCallback(async () => {
    setRoute('chat')
    if (!daemonConnected) return
    try {
      const res = await api.createChat(model.id)
      setLiveSessions(res.sessions)
      syncFromSession(res.session)
      toast('Started new project-isolated chat session', 'neutral')
    } catch (err: any) {
      toast(err?.message || 'Failed creating chat session', 'danger')
    }
  }, [daemonConnected, model.id, setRoute, syncFromSession, toast])

  const selectChat = useCallback(
    async (id: string) => {
      if (!daemonConnected) return
      try {
        const res = await api.getChat(id)
        syncFromSession(res.session)
      } catch (err: any) {
        toast(err?.message || 'Failed loading session', 'danger')
      }
    },
    [daemonConnected, syncFromSession, toast]
  )

  const mainCost =
    ((usage.input - usage.cached) * model.inRate +
      usage.cached * model.inRate * 0.1 +
      usage.output * model.outRate) /
    1_000_000
  const CHILD = modelsList.find((m) => m.id === 'gemini-pro') ?? modelsList[0]
  const childCost =
    (usage.children * 0.85 * CHILD.inRate + usage.children * 0.15 * CHILD.outRate) / 1_000_000
  const cost = mainCost + childCost
  const ctxPct = Math.min(100, Math.round((usage.context / (model.ctx || 128_000)) * 100))

  const pending = approvals.filter((a) => !decisions[a.id])
  const auditSeq = useRef(119)

  const resolveApproval = useCallback(
    (id: string, d: Decision, a?: LiveApproval) => {
      setDecisions((x) => ({ ...x, [id]: d }))

      if (daemonConnected && a?.planId) {
        const handler = chatStreamApprovalRef.current
        const isCurrentChatPlan = activeSession?.messages.some(
          (m) => m.kind === 'approval' && m.approvalId === id
        )
        if (handler && isCurrentChatPlan) {
          void handler(a.planId, d)
          return
        }
        void api
          .decideApproval(a.planId, d, activeSession?.id)
          .then((res) => {
            applyApprovalsFromServer(res.approvals)
            setAudit(res.audit)
            if (res.session && activeSession?.id === res.session.id) {
              syncFromSession(res.session)
            }
          })
          .catch((err) => toast(err?.message || 'Failed saving approval', 'danger'))
        return
      }

      if (a) {
        const at = 'Today ' + new Date().toTimeString().slice(0, 5)
        setAudit((xs) => [
          {
            id: `AUD-${auditSeq.current++}`,
            at,
            actor: a.agent,
            action: a.action,
            target: a.target,
            tool: a.tool,
            risk: a.risk,
            decision: d,
          },
          ...xs,
        ])
      }
    },
    [activeSession, applyApprovalsFromServer, daemonConnected, syncFromSession, toast]
  )

  const approvalSeq = useRef(0)
  const requestApproval = useCallback((base: Approval) => {
    const id = `${base.id}-${++approvalSeq.current}`
    setApprovals((xs) => [...xs, { ...base, id }])
    return id
  }, [])

  const addUsage = useCallback((d: Partial<Usage>) => {
    setUsage((u) => ({
      input: u.input + (d.input ?? 0),
      output: u.output + (d.output ?? 0),
      cached: u.cached + (d.cached ?? 0),
      reasoning: u.reasoning + (d.reasoning ?? 0),
      context: u.context + (d.context ?? 0),
      children: u.children + (d.children ?? 0),
      lifetime: u.lifetime + (d.input ?? 0) + (d.output ?? 0),
    }))
  }, [])

  const openInspector = useCallback(
    (tab?: InspectorTab) => {
      setInspectorOpen(true)
      if (tab) setInspectorTab(tab)
    },
    [setInspectorOpen, setInspectorTab]
  )

  const registerStreamApprovalHandler = useCallback(
    (fn: ((planId: string, decision: Decision) => Promise<void>) | null) => {
      chatStreamApprovalRef.current = fn
    },
    []
  )

  const handleSessionSyncFromStream = useCallback(
    (ev: StreamEvent) => {
      if (ev.type === 'approval_required') {
        setApprovals((prev) => [ev.approval, ...prev.filter((x) => x.id !== ev.approval.id)])
        desktop.notify('Approval required · Aidly AI', ev.approval.action)
      } else if (ev.type === 'done') {
        syncFromSession(ev.session)
        setLiveSessions((prev) => {
          const rest = prev.filter((s) => s.id !== ev.session.id)
          return [ev.session, ...rest]
        })
      }
    },
    [syncFromSession]
  )

  const sessionsForUi =
    daemonConnected && liveSessions.length > 0
      ? liveSessions.map((x) => ({
          id: x.id,
          title: x.title,
          project: project.name,
          model: modelsList.find((m) => m.id === x.modelId)?.label || x.modelId,
          when: new Date(x.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          tokens: x.usage.input + x.usage.output,
        }))
      : SESSIONS

  return {
    route,
    setRoute,
    theme,
    themePref,
    setTheme: setThemePref,
    collapsed,
    setCollapsed,
    inspectorOpen,
    setInspectorOpen,
    inspectorTab,
    setInspectorTab,
    inspectorWidth,
    setInspectorWidth,
    openInspector,
    model,
    models: modelsList,
    setModelId,
    project,
    projects: projectsList,
    liveProjects,
    activeLiveProject,
    setProjectId: switchProject,
    agentMode,
    setAgentMode,
    permMode,
    setPermMode,
    paletteOpen,
    setPaletteOpen,
    usageOpen,
    setUsageOpen,
    approval,
    setApproval,
    approvals,
    pending,
    decisions,
    resolveApproval,
    requestApproval,
    tasks,
    setTasks,
    analyticsTab,
    setAnalyticsTab,
    automations,
    setAutomations,
    audit,
    setAudit,
    memoryTab,
    setMemoryTab,
    instrLayer,
    setInstrLayer,
    toasts,
    toast,
    usage,
    setUsage,
    addUsage,
    cost,
    mainCost,
    childCost,
    childModel: CHILD,
    ctxPct,
    isDesktop,
    daemonConnected,
    daemonError,
    liveProviders,
    liveMcpServers,
    liveSessions,
    liveRepos,
    liveInstructions,
    liveMemory,
    liveGlobalMemory,
    liveKnowledge,
    sessionsForUi,
    activeSession,
    setActiveSession: syncFromSession,
    projectFiles,
    gitChanges,
    refreshWorkbench,
    verifyActiveProject,
    registerWorkbenchProject,
    createWorkbenchProject,
    fixWorkbenchIdentity,
    saveWorkbenchInstruction,
    searchWorkbenchMemory,
    addWorkbenchMemory,
    promoteWorkbenchPendingMemories,
    toggleWorkbenchMemoryPin,
    deleteWorkbenchMemory,
    syncWorkbenchMemory,
    compactActiveSession,
    createNewChat,
    selectChat,
    registerStreamApprovalHandler,
    handleSessionSyncFromStream,
    applyApprovalsFromServer,
  }
}

type Store = ReturnType<typeof useStoreValue>
const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue()
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useStore = () => {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore outside provider')
  return s
}
