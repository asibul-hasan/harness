import * as fs from 'node:fs'
import * as http from 'node:http'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ChatEngine, type StreamEvent } from './chat-engine.js'
import { loadDaemonConfig, type DaemonConfig } from './config.js'
import { McpManager } from './mcp-manager.js'
import { ProviderRegistry } from './providers.js'
import { SessionStore } from './session-store.js'
import { SettingsStore } from './settings-store.js'
import type { AgentMode, Decision, PermLevel, PermMode, ProviderId, SecretStoreAdapter } from './types.js'
import { WorkbenchBridge } from './workbench-bridge.js'

export type { DaemonConfig, ProviderId, SecretStoreAdapter }

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

async function readJsonBody(req: http.IncomingMessage): Promise<any> {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(Buffer.from(c))
  const raw = Buffer.concat(chunks).toString('utf-8').trim()
  if (!raw) return {}
  return JSON.parse(raw)
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}

function writeSse(res: http.ServerResponse, event: StreamEvent): void {
  res.write(`data: ${JSON.stringify(event)}\n\n`)
}

export interface DaemonRuntime {
  server: http.Server
  config: DaemonConfig
  bridge: WorkbenchBridge
  settings: SettingsStore
  mcp: McpManager
  providers: ProviderRegistry
  sessions: SessionStore
  chat: ChatEngine
  close: () => Promise<void>
}

export function createDaemonServer(overrides?: Partial<DaemonConfig>): DaemonRuntime {
  const config = loadDaemonConfig(overrides)
  const settings = new SettingsStore(config)
  const bridge = new WorkbenchBridge(config)
  const mcp = new McpManager(config, bridge, settings)
  const providers = new ProviderRegistry(config, settings)
  const sessions = new SessionStore(config)
  const chat = new ChatEngine(bridge, mcp, providers, sessions, settings)

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin
    if (origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Aidly-Token')
    }
    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`)
    const pathname = url.pathname

    if (config.authToken && pathname.startsWith('/api/')) {
      const provided = req.headers['x-aidly-token']
      if (provided !== config.authToken) {
        sendJson(res, 401, { error: 'Unauthorized: missing or invalid X-Aidly-Token' })
        return
      }
    }

    try {
      // Health
      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, name: 'aidly-ai-daemon', workbenchRoot: config.workbenchRoot })
        return
      }

      // Unified Workbench State (bootstrap for UI)
      if (req.method === 'GET' && pathname === '/api/workbench/state') {
        const projects = bridge.listProjects()
        const activeProject = bridge.getActiveProject()
        const [{ providers: providerList, models }, mcpServers] = await Promise.all([
          providers.listProvidersAndModels(),
          mcp.listServers(activeProject),
        ])
        const activeModel = await providers.resolveModel()
        const sessionList = sessions.listSessions(activeProject)
        const activeSession =
          sessionList[0] || sessions.ensureActiveSession(activeProject, activeModel.id)
        const approvals = chat.listApprovals(activeProject, activeSession)
        const audit = sessions.listAudit(activeProject)
        const projectFiles = bridge.listProjectFiles(activeProject, 60)
        const gitChanges = bridge.getGitChanges(activeProject)
        const repos = bridge.listRepositories()
        const instructions = bridge.getInstructionLayers(activeProject)
        const memory = bridge.queryProjectMemory(activeProject, '')
        const globalMemory = bridge.getGlobalMemoryFiles()
        const knowledge = bridge.getKnowledgeDocs(activeProject)
        const appSettings = settings.getSettings()
        const permissions = settings.getPermissionsPolicy()
        const storage = settings.getStorageStats(projects)
        const skills = settings.listSkills(activeProject)

        sendJson(res, 200, {
          projects,
          activeProject,
          providers: providerList,
          models,
          mcpServers,
          sessions: sessions.listSessions(activeProject),
          activeSession,
          approvals,
          audit,
          projectFiles,
          gitChanges,
          repos,
          instructions,
          memory,
          globalMemory,
          knowledge,
          settings: appSettings,
          permissions,
          storage,
          skills,
        })
        return
      }

      // Switch Active Project
      if (req.method === 'POST' && pathname === '/api/workbench/active') {
        const body = await readJsonBody(req)
        const activeProject = bridge.setActiveProject(String(body.projectId || ''))
        await mcp.disconnect()
        const mcpServers = await mcp.listServers(activeProject)
        const activeModel = await providers.resolveModel()
        const sessionList = sessions.listSessions(activeProject)
        const activeSession =
          sessionList[0] || sessions.ensureActiveSession(activeProject, activeModel.id)
        sendJson(res, 200, {
          activeProject,
          mcpServers,
          sessions: sessions.listSessions(activeProject),
          activeSession,
          approvals: chat.listApprovals(activeProject, activeSession),
          audit: sessions.listAudit(activeProject),
          projectFiles: bridge.listProjectFiles(activeProject, 60),
          gitChanges: bridge.getGitChanges(activeProject),
          repos: bridge.listRepositories(),
          instructions: bridge.getInstructionLayers(activeProject),
          memory: bridge.queryProjectMemory(activeProject, ''),
          globalMemory: bridge.getGlobalMemoryFiles(),
          knowledge: bridge.getKnowledgeDocs(activeProject),
          skills: settings.listSkills(activeProject),
        })
        return
      }

      // Re-run 8-point verification for active or specified project
      if (req.method === 'POST' && pathname === '/api/workbench/verify') {
        const body = await readJsonBody(req)
        const projects = bridge.listProjects()
        const target = body.projectId
          ? projects.find((p) => p.id === body.projectId)
          : bridge.getActiveProject()
        if (!target) {
          sendJson(res, 404, { error: 'Project not found' })
          return
        }
        const updated = bridge.summarizeProject(target.rootPath)
        sendJson(res, 200, {
          project: updated,
          projects: bridge.listProjects(),
          repos: bridge.listRepositories(),
        })
        return
      }

      // Register an external project directory with .agent/project.yaml
      if (req.method === 'POST' && pathname === '/api/workbench/projects/register') {
        const body = await readJsonBody(req)
        const project = bridge.registerProject(String(body.path || ''))
        sendJson(res, 200, {
          project,
          projects: bridge.listProjects(),
          repos: bridge.listRepositories(),
        })
        return
      }

      // Create / scaffold a new isolated project mind
      if (req.method === 'POST' && pathname === '/api/workbench/projects/create') {
        const body = await readJsonBody(req)
        const project = bridge.createProject({
          profile: body.profile === 'office' ? 'office' : 'personal',
          name: String(body.name || ''),
          dir: body.dir ? String(body.dir) : undefined,
          expectedEmail: body.expectedEmail ? String(body.expectedEmail) : undefined,
          remoteOrigin: body.remoteOrigin ? String(body.remoteOrigin) : undefined,
          description: body.description ? String(body.description) : undefined,
        })
        sendJson(res, 201, {
          project,
          projects: bridge.listProjects(),
          repos: bridge.listRepositories(),
        })
        return
      }

      // Fix Git identity mismatch inside a registered repository
      const fixIdMatch = pathname.match(/^\/api\/workbench\/projects\/([^/]+)\/fix-identity$/)
      if (req.method === 'POST' && fixIdMatch) {
        const project = bridge.fixProjectIdentity(decodeURIComponent(fixIdMatch[1]))
        sendJson(res, 200, {
          project,
          projects: bridge.listProjects(),
          repos: bridge.listRepositories(),
        })
        return
      }

      // Repositories summary
      if (req.method === 'GET' && pathname === '/api/workbench/repos') {
        sendJson(res, 200, { repos: bridge.listRepositories() })
        return
      }

      // Layered Instructions & Rules
      if (req.method === 'GET' && pathname === '/api/workbench/instructions') {
        const activeProject = bridge.getActiveProject()
        sendJson(res, 200, {
          projectId: activeProject.id,
          instructions: bridge.getInstructionLayers(activeProject),
        })
        return
      }

      if (req.method === 'PUT' && pathname === '/api/workbench/instructions') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const layerId = body.layerId as 'global' | 'project' | 'path' | 'session'
        if (!['global', 'project', 'path', 'session'].includes(layerId)) {
          sendJson(res, 400, { error: 'Invalid instruction layerId' })
          return
        }
        const instructions = bridge.saveInstructionLayer(activeProject, layerId, String(body.body ?? ''))
        sendJson(res, 200, { projectId: activeProject.id, instructions })
        return
      }

      // Safe directory browser (used as headless fallback when not inside Electron dialog)
      if (req.method === 'GET' && pathname === '/api/workbench/fs/dirs') {
        const dirParam = url.searchParams.get('path') || undefined
        sendJson(res, 200, bridge.listDirectories(dirParam))
        return
      }

      // Phase 3: Scoped Project Memory (FTS5 + Atomic Markdown + Pending Proposals)
      if (req.method === 'GET' && pathname === '/api/workbench/memory') {
        const activeProject = bridge.getActiveProject()
        const q = url.searchParams.get('q') || ''
        const cat = url.searchParams.get('category') || undefined
        sendJson(res, 200, bridge.queryProjectMemory(activeProject, q, cat))
        return
      }

      if (req.method === 'POST' && pathname === '/api/workbench/memory') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const msg = bridge.saveProjectMemoryEntry(activeProject, {
          id: body.id,
          category: body.category,
          title: body.title,
          information: String(body.information || body.text || ''),
          source: body.source,
          confidence: body.confidence,
        })
        sendJson(res, 201, {
          message: msg,
          memory: bridge.queryProjectMemory(activeProject, ''),
          knowledge: bridge.getKnowledgeDocs(activeProject),
        })
        return
      }

      if (req.method === 'POST' && pathname === '/api/workbench/memory/propose') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const memSvc = bridge.getMemoryService(activeProject.rootPath)
        const proposal = memSvc.proposeMemory({
          id: String(body.id || `prop-${Date.now().toString(36)}`),
          category: body.category || 'architecture',
          title: body.title,
          summary: body.summary,
          information: String(body.information || ''),
          source: String(body.source || 'Aidly AI session'),
          confidence: body.confidence || 'assumed',
        })
        sendJson(res, 201, { proposal, memory: bridge.queryProjectMemory(activeProject, '') })
        return
      }

      if (req.method === 'POST' && pathname === '/api/workbench/memory/promote') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const memSvc = bridge.getMemoryService(activeProject.rootPath)
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : undefined
        const result = memSvc.promotePendingMemories(ids)
        sendJson(res, 200, {
          ...result,
          memory: bridge.queryProjectMemory(activeProject, ''),
          knowledge: bridge.getKnowledgeDocs(activeProject),
        })
        return
      }

      if (req.method === 'POST' && pathname === '/api/workbench/memory/sync') {
        const activeProject = bridge.getActiveProject()
        const memSvc = bridge.getMemoryService(activeProject.rootPath)
        const synced = memSvc.syncIndex()
        sendJson(res, 200, {
          ...synced,
          memory: bridge.queryProjectMemory(activeProject, ''),
          knowledge: bridge.getKnowledgeDocs(activeProject),
        })
        return
      }

      if (req.method === 'GET' && pathname === '/api/workbench/memory/global') {
        sendJson(res, 200, { files: bridge.getGlobalMemoryFiles() })
        return
      }

      if (req.method === 'GET' && pathname === '/api/workbench/memory/knowledge') {
        const activeProject = bridge.getActiveProject()
        sendJson(res, 200, { docs: bridge.getKnowledgeDocs(activeProject) })
        return
      }

      const memPinMatch = pathname.match(/^\/api\/workbench\/memory\/([^/]+)\/pin$/)
      if (memPinMatch && req.method === 'POST') {
        const activeProject = bridge.getActiveProject()
        const pinned = bridge.toggleMemoryPin(activeProject, decodeURIComponent(memPinMatch[1]))
        sendJson(res, 200, { pinned, memory: bridge.queryProjectMemory(activeProject, '') })
        return
      }

      const memDelMatch = pathname.match(/^\/api\/workbench\/memory\/([^/]+)$/)
      if (memDelMatch && req.method === 'DELETE') {
        const activeProject = bridge.getActiveProject()
        const deleted = bridge.deleteProjectMemory(activeProject, decodeURIComponent(memDelMatch[1]))
        sendJson(res, deleted ? 200 : 404, {
          deleted,
          memory: bridge.queryProjectMemory(activeProject, ''),
          knowledge: bridge.getKnowledgeDocs(activeProject),
        })
        return
      }

      // Providers & API Keys (never echoes key back)
      if (req.method === 'GET' && pathname === '/api/providers') {
        const refresh = url.searchParams.get('refresh') === '1'
        const data = await providers.listProvidersAndModels(refresh)
        sendJson(res, 200, data)
        return
      }

      const keyMatch = pathname.match(/^\/api\/providers\/(openai|anthropic|google)\/key$/)
      if (req.method === 'POST' && keyMatch) {
        const providerId = keyMatch[1] as ProviderId
        const body = await readJsonBody(req)
        const result = providers.saveProviderKey(providerId, String(body.apiKey || ''))
        const data = await providers.listProvidersAndModels(true)
        sendJson(res, 200, { ...result, ...data })
        return
      }

      if (req.method === 'DELETE' && keyMatch) {
        const providerId = keyMatch[1] as ProviderId
        providers.deleteProviderKey(providerId)
        const data = await providers.listProvidersAndModels(true)
        sendJson(res, 200, data)
        return
      }

      const testProvMatch = pathname.match(/^\/api\/providers\/(ollama|openai|anthropic|google)\/test$/)
      if (req.method === 'POST' && testProvMatch) {
        const providerId = testProvMatch[1] as ProviderId
        const body = await readJsonBody(req)
        const testRes = await providers.testProviderConnection(
          providerId,
          body.apiKey ? String(body.apiKey) : undefined,
          body.endpoint ? String(body.endpoint) : undefined
        )
        const data = await providers.listProvidersAndModels(!body.apiKey)
        sendJson(res, 200, { ...testRes, ...data })
        return
      }

      // Phase 4: Permissions & Resource Policy Matrix
      if (req.method === 'GET' && pathname === '/api/workbench/permissions') {
        sendJson(res, 200, { permissions: settings.getPermissionsPolicy() })
        return
      }

      if (req.method === 'PUT' && pathname === '/api/workbench/permissions') {
        const body = await readJsonBody(req)
        const permissions = settings.updatePermissionsPolicy({
          permMode: body.permMode,
          projectId: body.projectId ? String(body.projectId) : undefined,
          matrix: body.matrix && typeof body.matrix === 'object' ? body.matrix : undefined,
        })
        sendJson(res, 200, { permissions })
        return
      }

      // Phase 4: Settings, Storage Telemetry & Skills
      if (req.method === 'GET' && pathname === '/api/settings') {
        const projects = bridge.listProjects()
        sendJson(res, 200, {
          settings: settings.getSettings(),
          storage: settings.getStorageStats(projects),
        })
        return
      }

      if (req.method === 'PUT' && pathname === '/api/settings') {
        const body = await readJsonBody(req)
        const updated = settings.updateSettings(body || {})
        const provData = await providers.listProvidersAndModels()
        sendJson(res, 200, {
          settings: updated,
          ...provData,
        })
        return
      }

      if (req.method === 'POST' && pathname === '/api/settings/import') {
        const body = await readJsonBody(req)
        const incoming = body.settings || body
        if (!incoming || typeof incoming !== 'object') {
          sendJson(res, 400, { error: 'Invalid settings JSON payload' })
          return
        }
        const updated = settings.updateSettings(incoming as Record<string, unknown>)
        if (incoming.permissions && typeof incoming.permissions === 'object') {
          settings.updatePermissionsPolicy(incoming.permissions as any)
        }
        const provData = await providers.listProvidersAndModels()
        sendJson(res, 200, {
          settings: updated,
          permissions: settings.getPermissionsPolicy(),
          ...provData,
        })
        return
      }

      if (req.method === 'GET' && pathname === '/api/workbench/storage') {
        sendJson(res, 200, { storage: settings.getStorageStats(bridge.listProjects()) })
        return
      }

      if (req.method === 'POST' && pathname === '/api/settings/clear-cache') {
        const freed = settings.clearCaches()
        sendJson(res, 200, {
          ...freed,
          storage: settings.getStorageStats(bridge.listProjects()),
        })
        return
      }

      if (req.method === 'POST' && pathname === '/api/settings/backup') {
        const result = settings.createBackup()
        sendJson(res, 200, {
          ...result,
          storage: settings.getStorageStats(bridge.listProjects()),
        })
        return
      }

      if (req.method === 'GET' && pathname === '/api/workbench/skills') {
        const activeProject = bridge.getActiveProject()
        sendJson(res, 200, { skills: settings.listSkills(activeProject) })
        return
      }

      if (req.method === 'POST' && pathname === '/api/workbench/skills') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const skills = settings.saveSkill(activeProject, {
          name: String(body.name || ''),
          body: String(body.body || ''),
          scope: body.scope === 'project' ? 'project' : 'global',
        })
        sendJson(res, 201, { skills })
        return
      }

      // MCP Servers & Direct Tool Call
      if (req.method === 'GET' && pathname === '/api/mcp/servers') {
        const activeProject = bridge.getActiveProject()
        const mcpServers = await mcp.listServers(activeProject)
        sendJson(res, 200, { mcpServers })
        return
      }

      if (req.method === 'POST' && pathname === '/api/mcp/servers/test') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const result = await mcp.testConnection(activeProject, {
          name: body.name ? String(body.name) : undefined,
          transport: body.transport === 'http' ? 'http' : 'stdio',
          command: body.command ? String(body.command) : undefined,
          args: Array.isArray(body.args) ? body.args.map(String) : undefined,
          env: body.env && typeof body.env === 'object' ? body.env : undefined,
          url: body.url ? String(body.url) : undefined,
          headers: body.headers && typeof body.headers === 'object' ? body.headers : undefined,
        })
        sendJson(res, 200, result)
        return
      }

      if (req.method === 'POST' && pathname === '/api/mcp/servers') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const mcpServers = await mcp.addCustomServer(activeProject, {
          name: String(body.name || ''),
          transport: body.transport === 'http' ? 'http' : 'stdio',
          command: body.command ? String(body.command) : undefined,
          args: Array.isArray(body.args) ? body.args.map(String) : undefined,
          env: body.env && typeof body.env === 'object' ? body.env : undefined,
          url: body.url ? String(body.url) : undefined,
          headers: body.headers && typeof body.headers === 'object' ? body.headers : undefined,
        })
        sendJson(res, 201, { mcpServers })
        return
      }

      const mcpReconnectMatch = pathname.match(/^\/api\/mcp\/servers\/([^/]+)\/reconnect$/)
      if (req.method === 'POST' && mcpReconnectMatch) {
        const activeProject = bridge.getActiveProject()
        const mcpServers = await mcp.reconnectServer(activeProject, decodeURIComponent(mcpReconnectMatch[1]))
        sendJson(res, 200, { mcpServers })
        return
      }

      const mcpServerDelMatch = pathname.match(/^\/api\/mcp\/servers\/([^/]+)$/)
      if (req.method === 'DELETE' && mcpServerDelMatch) {
        const removed = await mcp.removeCustomServer(decodeURIComponent(mcpServerDelMatch[1]))
        const activeProject = bridge.getActiveProject()
        const mcpServers = await mcp.listServers(activeProject)
        sendJson(res, removed ? 200 : 404, { deleted: removed, mcpServers })
        return
      }

      const mcpToolPrefMatch = pathname.match(/^\/api\/mcp\/servers\/([^/]+)\/tools\/([^/]+)$/)
      if (req.method === 'PUT' && mcpToolPrefMatch) {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        mcp.setToolPref(
          activeProject,
          decodeURIComponent(mcpToolPrefMatch[1]),
          decodeURIComponent(mcpToolPrefMatch[2]),
          {
            enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
            permOverride:
              body.permOverride === 'allow' || body.permOverride === 'ask' || body.permOverride === 'deny'
                ? (body.permOverride as PermLevel)
                : undefined,
          }
        )
        const mcpServers = await mcp.listServers(activeProject)
        sendJson(res, 200, { mcpServers })
        return
      }

      if (req.method === 'POST' && pathname === '/api/mcp/call') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        })
        await chat.executeManualTool({
          project: activeProject,
          sessionId: String(body.sessionId || ''),
          server: String(body.server || 'agent-workspace'),
          tool: String(body.tool || ''),
          args: (body.args || {}) as Record<string, unknown>,
          permMode: (body.permMode || 'Ask every time') as PermMode,
          modelId: body.modelId,
          emit: (ev) => writeSse(res, ev),
        })
        res.end()
        return
      }

      // Chat Sessions
      if (req.method === 'GET' && pathname === '/api/chats') {
        const activeProject = bridge.getActiveProject()
        sendJson(res, 200, { sessions: sessions.listSessions(activeProject) })
        return
      }

      if (req.method === 'POST' && pathname === '/api/chats') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const model = await providers.resolveModel(body.modelId)
        const session = sessions.createSession(activeProject, model.id, body.title || 'New session')
        sendJson(res, 201, { session, sessions: sessions.listSessions(activeProject) })
        return
      }

      const chatGetMatch = pathname.match(/^\/api\/chats\/([^/]+)$/)
      if (chatGetMatch && req.method === 'GET') {
        const activeProject = bridge.getActiveProject()
        const session = sessions.getSession(activeProject, chatGetMatch[1])
        if (!session) {
          sendJson(res, 404, { error: 'Session not found' })
          return
        }
        sendJson(res, 200, { session })
        return
      }

      if (chatGetMatch && req.method === 'DELETE') {
        const activeProject = bridge.getActiveProject()
        const ok = sessions.deleteSession(activeProject, chatGetMatch[1])
        sendJson(res, ok ? 200 : 404, { deleted: ok })
        return
      }

      const turnMatch = pathname.match(/^\/api\/chats\/([^/]+)\/turn$/)
      if (turnMatch && req.method === 'POST') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        })
        await chat.runTurn({
          project: activeProject,
          sessionId: turnMatch[1],
          text: String(body.text || ''),
          files: Array.isArray(body.files) ? body.files.map(String) : [],
          modelId: body.modelId,
          mode: (body.mode || 'Agent') as AgentMode,
          permMode: (body.permMode || 'Ask every time') as PermMode,
          emit: (ev) => writeSse(res, ev),
        })
        res.end()
        return
      }

      const stopMatch = pathname.match(/^\/api\/chats\/([^/]+)\/stop$/)
      if (stopMatch && req.method === 'POST') {
        const activeProject = bridge.getActiveProject()
        const session = chat.stopSession(activeProject, stopMatch[1])
        sendJson(res, session ? 200 : 404, { session })
        return
      }

      const compactMatch = pathname.match(/^\/api\/chats\/([^/]+)\/compact$/)
      if (compactMatch && req.method === 'POST') {
        const activeProject = bridge.getActiveProject()
        const session = chat.compactSession(activeProject, compactMatch[1])
        sendJson(res, 200, { session, sessions: sessions.listSessions(activeProject) })
        return
      }

      // Approvals (Plan-First Gate)
      if (req.method === 'GET' && pathname === '/api/approvals') {
        const activeProject = bridge.getActiveProject()
        const activeSession = sessions.listSessions(activeProject)[0] || null
        sendJson(res, 200, {
          approvals: chat.listApprovals(activeProject, activeSession),
          audit: sessions.listAudit(activeProject),
        })
        return
      }

      const approvalMatch = pathname.match(/^\/api\/approvals\/([^/]+)\/decision$/)
      if (approvalMatch && req.method === 'POST') {
        const body = await readJsonBody(req)
        const activeProject = bridge.getActiveProject()
        const decision = (body.decision || 'deny') as Decision
        const stream = Boolean(body.stream)

        if (stream) {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          })
          await chat.resolveApproval({
            project: activeProject,
            planId: approvalMatch[1],
            decision,
            sessionId: body.sessionId,
            emit: (ev) => writeSse(res, ev),
          })
          res.end()
          return
        }

        const result = await chat.resolveApproval({
          project: activeProject,
          planId: approvalMatch[1],
          decision,
          sessionId: body.sessionId,
        })
        sendJson(res, 200, {
          ...result,
          audit: sessions.listAudit(activeProject),
          approvals: chat.listApprovals(activeProject, result.session),
        })
        return
      }

      // Static frontend fallback (for production `npm start`)
      if (req.method === 'GET' && !pathname.startsWith('/api/') && fs.existsSync(config.webDistDir)) {
        const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '')
        const candidate = path.resolve(config.webDistDir, rel)
        if (candidate.startsWith(path.resolve(config.webDistDir)) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          const ext = path.extname(candidate)
          res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' })
          fs.createReadStream(candidate).pipe(res)
          return
        }
        const indexHtml = path.join(config.webDistDir, 'index.html')
        if (fs.existsSync(indexHtml)) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          fs.createReadStream(indexHtml).pipe(res)
          return
        }
      }

      sendJson(res, 404, { error: `Route not found: ${req.method} ${pathname}` })
    } catch (err: any) {
      if (!res.headersSent) {
        sendJson(res, 500, { error: err?.message || String(err) })
      } else {
        writeSse(res, { type: 'error', message: err?.message || String(err) })
        res.end()
      }
    }
  })

  return {
    server,
    config,
    bridge,
    settings,
    mcp,
    providers,
    sessions,
    chat,
    close: async () => {
      await mcp.disconnect()
      server.closeAllConnections?.()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isEntrypoint) {
  const runtime = createDaemonServer()
  runtime.server.listen(runtime.config.port, runtime.config.host, () => {
    console.log(
      `[aidly-ai-daemon] Listening on http://${runtime.config.host}:${runtime.config.port} (workbench: ${runtime.config.workbenchRoot})`
    )
  })
}
