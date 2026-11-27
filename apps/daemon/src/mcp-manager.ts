import * as fs from 'node:fs'
import * as path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js'
import type { DaemonConfig } from './config.js'
import type { SettingsStore } from './settings-store.js'
import type {
  McpCustomServerConfig,
  McpHistoryEntry,
  McpServerSummary,
  McpToolInfo,
  PermLevel,
  ProjectSummary,
} from './types.js'
import type { WorkbenchBridge } from './workbench-bridge.js'

const WRITE_TOOLS = new Set([
  'save_project_memory',
  'propose_memory',
  'promote_pending_memory',
  'propose_action_plan',
  'record_user_approval',
  'execute_approved_action',
  'write_file',
  'run_command',
])

const BUILTIN_TOOL_SET = new Set([
  'list_files',
  'read_file',
  'write_file',
  'run_command',
  'get_active_project',
  'get_project_context',
  'search_project_memory',
  'list_memory_index',
  'read_memory',
  'save_project_memory',
  'propose_memory',
  'list_pending_memories',
  'promote_pending_memory',
  'get_project_rules',
  'get_git_identity',
  'verify_github_remote',
  'get_project_servers',
  'get_server_status',
  'propose_action_plan',
  'get_pending_plans',
  'record_user_approval',
  'execute_approved_action',
])

const WORKSPACE_BUILTIN_TOOLS: McpToolInfo[] = [
  {
    name: 'list_files',
    perm: 'read',
    desc: 'List tracked files inside the active project root',
    args: { limit: 60 },
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number' } },
    },
  },
  {
    name: 'read_file',
    perm: 'read',
    desc: 'Read a file inside the active project root (secret hygiene guarded)',
    args: { path: 'AGENTS.md' },
    inputSchema: {
      type: 'object',
      required: ['path'],
      properties: { path: { type: 'string' } },
    },
  },
  {
    name: 'write_file',
    perm: 'write',
    desc: 'Write or update a file inside the active project root (approval gated)',
    args: { path: 'notes.md', content: '' },
    inputSchema: {
      type: 'object',
      required: ['path', 'content'],
      properties: { path: { type: 'string' }, content: { type: 'string' } },
    },
  },
  {
    name: 'run_command',
    perm: 'write',
    desc: 'Run a shell command inside the active project root (approval gated)',
    args: { command: 'git status -sb' },
    inputSchema: {
      type: 'object',
      required: ['command'],
      properties: { command: { type: 'string' } },
    },
  },
]

function sampleArgsFromSchema(schema: Record<string, unknown> | undefined): Record<string, unknown> {
  const props = (schema?.properties || {}) as Record<string, { type?: string }>
  const out: Record<string, unknown> = {}
  for (const [key, def] of Object.entries(props)) {
    if (def?.type === 'number' || def?.type === 'integer') out[key] = 10
    else if (def?.type === 'array') out[key] = []
    else out[key] = ''
  }
  return out
}

function splitCommandLine(raw: string): string[] {
  const out: string[] = []
  let cur = ''
  let quote: '"' | "'" | null = null
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (quote) {
      if (ch === quote) quote = null
      else cur += ch
    } else if (ch === '"' || ch === "'") {
      quote = ch
    } else if (/\s/.test(ch)) {
      if (cur) {
        out.push(cur)
        cur = ''
      }
    } else {
      cur += ch
    }
  }
  if (cur) out.push(cur)
  return out
}

function slug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

type ToolPref = { enabled?: boolean; permOverride?: PermLevel }
type ToolMetric = { calls: number; errors: number; latencies: number[] }

interface LiveConn {
  client: Client
  transport: Transport
  tools: McpToolInfo[]
  latencyMs: number
  connectedAt: number
  lastError?: string
}

export class McpManager {
  private client: Client | null = null
  private transport: StdioClientTransport | null = null
  private connectedProjectRoot: string | null = null
  private cachedTools: McpToolInfo[] = []
  private lastLatencyMs = 0
  private lastError: string | undefined
  private connectedAt = 0

  private customConns = new Map<string, LiveConn>()
  private customErrors = new Map<string, string>()
  private metrics = new Map<string, ToolMetric>()
  private history = new Map<string, McpHistoryEntry[]>()
  private logs = new Map<string, string[]>()

  private serversFile: string
  private secretsFile: string
  private prefsFile: string

  constructor(
    private config: DaemonConfig,
    private bridge: WorkbenchBridge,
    private settingsStore?: SettingsStore
  ) {
    this.serversFile = path.join(this.config.dataDir, 'mcp-servers.json')
    this.secretsFile = path.join(this.config.dataDir, 'mcp-secrets.json')
    this.prefsFile = path.join(this.config.dataDir, 'mcp-prefs.json')
  }

  private getMcpEntrypoint(): string {
    return path.join(this.config.workbenchRoot, 'mcp', 'dist', 'index.js')
  }

  private appendLog(serverId: string, line: string): void {
    const arr = this.logs.get(serverId) ?? []
    arr.push(`[${new Date().toTimeString().slice(0, 8)}] ${line}`)
    this.logs.set(serverId, arr.slice(-50))
  }

  private recordMetric(serverId: string, toolName: string, status: 'ok' | 'error' | 'denied', ms: number, actor: string): void {
    const key = `${serverId}:${toolName}`
    const m = this.metrics.get(key) ?? { calls: 0, errors: 0, latencies: [] }
    m.calls += 1
    if (status === 'error') m.errors += 1
    m.latencies.push(ms)
    if (m.latencies.length > 50) m.latencies.shift()
    this.metrics.set(key, m)

    const hist = this.history.get(serverId) ?? []
    hist.unshift({ ts: new Date().toTimeString().slice(0, 8), tool: toolName, status, ms, actor })
    this.history.set(serverId, hist.slice(0, 30))
  }

  private p50(serverId: string, toolName: string): number {
    const m = this.metrics.get(`${serverId}:${toolName}`)
    if (!m || m.latencies.length === 0) return 0
    const sorted = [...m.latencies].sort((a, b) => a - b)
    return sorted[Math.floor(sorted.length / 2)]
  }

  private readCustomConfigs(): McpCustomServerConfig[] {
    if (!fs.existsSync(this.serversFile)) return []
    try {
      const parsed = JSON.parse(fs.readFileSync(this.serversFile, 'utf-8')) as unknown
      return Array.isArray(parsed) ? (parsed as McpCustomServerConfig[]) : []
    } catch {
      return []
    }
  }

  private writeCustomConfigs(list: McpCustomServerConfig[]): void {
    fs.writeFileSync(this.serversFile, JSON.stringify(list, null, 2), 'utf-8')
  }

  private readSecretsMap(): Record<string, string> {
    if (this.config.secretStore?.loadSecrets) {
      return this.config.secretStore.loadSecrets()
    }
    if (!fs.existsSync(this.secretsFile)) return {}
    try {
      return JSON.parse(fs.readFileSync(this.secretsFile, 'utf-8')) as Record<string, string>
    } catch {
      return {}
    }
  }

  private writeSecretsMap(map: Record<string, string>): void {
    if (this.config.secretStore?.saveSecrets) {
      this.config.secretStore.saveSecrets(map)
      return
    }
    fs.writeFileSync(this.secretsFile, JSON.stringify(map, null, 2), { encoding: 'utf-8', mode: 0o600 })
    if (process.platform !== 'win32') fs.chmodSync(this.secretsFile, 0o600)
  }

  private readPrefs(): Record<string, Record<string, Record<string, ToolPref>>> {
    if (!fs.existsSync(this.prefsFile)) return {}
    try {
      return JSON.parse(fs.readFileSync(this.prefsFile, 'utf-8')) as Record<
        string,
        Record<string, Record<string, ToolPref>>
      >
    } catch {
      return {}
    }
  }

  private writePrefs(prefs: Record<string, Record<string, Record<string, ToolPref>>>): void {
    fs.writeFileSync(this.prefsFile, JSON.stringify(prefs, null, 2), 'utf-8')
  }

  public getToolPref(projectId: string, serverId: string, toolName: string): {
    enabled: boolean
    permOverride?: PermLevel
  } {
    const prefs = this.readPrefs()
    const entry = prefs[projectId]?.[serverId]?.[toolName]
    const defaultEnabled =
      BUILTIN_TOOL_SET.has(toolName) || serverId === 'workspace' || serverId === 'agent-workspace'
        ? true
        : this.settingsStore?.getSettings().mcpDefaults.newToolDefault !== 'disabled'
    return {
      enabled: entry?.enabled !== undefined ? entry.enabled : defaultEnabled,
      permOverride: entry?.permOverride,
    }
  }

  public setToolPref(
    project: ProjectSummary,
    serverId: string,
    toolName: string,
    patch: { enabled?: boolean; permOverride?: PermLevel }
  ): void {
    const prefs = this.readPrefs()
    prefs[project.id] = prefs[project.id] || {}
    prefs[project.id][serverId] = prefs[project.id][serverId] || {}
    const cur = prefs[project.id][serverId][toolName] || {}
    prefs[project.id][serverId][toolName] = {
      ...cur,
      ...(typeof patch.enabled === 'boolean' ? { enabled: patch.enabled } : {}),
      ...(patch.permOverride ? { permOverride: patch.permOverride } : {}),
    }
    this.writePrefs(prefs)
  }

  public async ensureConnected(projectRoot: string): Promise<Client> {
    if (this.client && this.connectedProjectRoot === projectRoot) {
      return this.client
    }

    await this.disconnectBuiltin()

    const entrypoint = this.getMcpEntrypoint()
    if (!fs.existsSync(entrypoint)) {
      throw new Error(`MCP server build not found at '${entrypoint}'. Run 'npm run build:mcp'.`)
    }

    const t0 = Date.now()
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [entrypoint],
      cwd: projectRoot,
      env: {
        ...getDefaultEnvironment(),
        ...(process.versions.electron ? { ELECTRON_RUN_AS_NODE: '1' } : {}),
        WORKBENCH_ACTIVE_PROJECT_DIR: projectRoot,
      },
      stderr: 'pipe',
    })

    const client = new Client({ name: 'aidly-ai-daemon', version: '1.0.0' }, { capabilities: {} })

    try {
      this.appendLog('agent-workspace', `spawn stdio ${entrypoint} (cwd=${projectRoot})`)
      await client.connect(transport)
      const list = await client.listTools()
      this.lastLatencyMs = Math.max(1, Date.now() - t0)
      this.connectedAt = Date.now()
      this.lastError = undefined
      this.client = client
      this.transport = transport
      this.connectedProjectRoot = projectRoot
      this.cachedTools = list.tools.map((t) => ({
        name: t.name,
        perm: WRITE_TOOLS.has(t.name) ? 'write' : 'read',
        desc: t.description || t.name,
        args: sampleArgsFromSchema(t.inputSchema as Record<string, unknown>),
        inputSchema: t.inputSchema as Record<string, unknown>,
      }))
      this.appendLog('agent-workspace', `initialize ok (${this.lastLatencyMs}ms) · ${this.cachedTools.length} tools`)
      return client
    } catch (err: any) {
      this.lastError = err?.message || String(err)
      this.appendLog('agent-workspace', `error: ${this.lastError}`)
      await transport.close().catch(() => {})
      throw err
    }
  }

  private async connectExternalSpec(spec: {
    id: string
    name: string
    transport: 'stdio' | 'http'
    command?: string
    args?: string[]
    env?: Record<string, string>
    url?: string
    headers?: Record<string, string>
    cwd: string
  }): Promise<{ client: Client; transport: Transport; tools: McpToolInfo[]; latencyMs: number; logs: string[] }> {
    const t0 = Date.now()
    const logs: string[] = []
    let transport: Transport

    if (spec.transport === 'stdio') {
      const cmdRaw = (spec.command || '').trim()
      if (!cmdRaw) throw new Error('Stdio command is required')
      const parts = splitCommandLine(cmdRaw)
      const bin = parts[0]
      const args = [...parts.slice(1), ...(spec.args || [])]
      logs.push(`spawn stdio ${bin} ${args.join(' ')}`)
      transport = new StdioClientTransport({
        command: bin,
        args,
        cwd: spec.cwd,
        env: { ...getDefaultEnvironment(), ...(spec.env || {}) },
        stderr: 'pipe',
      })
    } else {
      const urlStr = (spec.url || '').trim()
      if (!urlStr) throw new Error('HTTP URL is required')
      const urlObj = new URL(urlStr)
      logs.push(`connect streamable-http ${urlObj.toString()}`)
      transport = new StreamableHTTPClientTransport(urlObj, {
        requestInit: spec.headers ? { headers: spec.headers } : undefined,
      })
    }

    const client = new Client({ name: 'aidly-ai-daemon', version: '1.0.0' }, { capabilities: {} })
    try {
      await client.connect(transport)
    } catch (err) {
      if (spec.transport === 'http' && spec.url) {
        await transport.close().catch(() => {})
        logs.push('streamable-http failed, retrying SSE transport')
        transport = new SSEClientTransport(new URL(spec.url), {
          requestInit: spec.headers ? { headers: spec.headers } : undefined,
        })
        await client.connect(transport)
      } else {
        await transport.close().catch(() => {})
        throw err
      }
    }

    try {
      const list = await client.listTools()
      const latencyMs = Math.max(1, Date.now() - t0)
      const tools: McpToolInfo[] = list.tools.map((t) => ({
        name: t.name,
        perm: /(write|create|update|delete|exec|run|push|post|put|remove|drop)/i.test(t.name) ? 'write' : 'read',
        desc: t.description || t.name,
        args: sampleArgsFromSchema(t.inputSchema as Record<string, unknown>),
        inputSchema: t.inputSchema as Record<string, unknown>,
      }))
      logs.push(`connected (${latencyMs}ms) · ${tools.length} tools discovered`)
      return { client, transport, tools, latencyMs, logs }
    } catch (err) {
      await transport.close().catch(() => {})
      throw err
    }
  }

  public async testConnection(
    project: ProjectSummary,
    spec: {
      name?: string
      transport: 'stdio' | 'http'
      command?: string
      args?: string[]
      env?: Record<string, string>
      url?: string
      headers?: Record<string, string>
    }
  ): Promise<{ ok: boolean; latencyMs: number; tools: McpToolInfo[]; logs: string[]; error?: string }> {
    const t0 = Date.now()
    try {
      const res = await this.connectExternalSpec({
        id: 'probe',
        name: spec.name || 'Test Server',
        transport: spec.transport,
        command: spec.command,
        args: spec.args,
        env: spec.env,
        url: spec.url,
        headers: spec.headers,
        cwd: project.rootPath,
      })
      await res.transport.close().catch(() => {})
      return { ok: true, latencyMs: res.latencyMs, tools: res.tools, logs: res.logs }
    } catch (err: any) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        tools: [],
        logs: [`error: ${err?.message || String(err)}`],
        error: err?.message || String(err),
      }
    }
  }

  public async addCustomServer(
    project: ProjectSummary,
    spec: {
      name: string
      transport: 'stdio' | 'http'
      command?: string
      args?: string[]
      env?: Record<string, string>
      url?: string
      headers?: Record<string, string>
    }
  ): Promise<McpServerSummary[]> {
    const name = spec.name.trim()
    if (!name) throw new Error('Server name is required')
    const baseId = slug(name) || 'custom-mcp'
    const id = baseId === 'agent-workspace' || baseId === 'workspace' ? `ext-${baseId}` : baseId

    const configs = this.readCustomConfigs().filter((c) => c.id !== id)
    const secrets = this.readSecretsMap()

    const envKeys: string[] = []
    if (spec.env) {
      for (const [k, v] of Object.entries(spec.env)) {
        if (!k.trim() || !v) continue
        envKeys.push(k.trim())
        secrets[`${id}:env:${k.trim()}`] = v
      }
    }

    const headerKeys: string[] = []
    if (spec.headers) {
      for (const [k, v] of Object.entries(spec.headers)) {
        if (!k.trim() || !v) continue
        headerKeys.push(k.trim())
        secrets[`${id}:hdr:${k.trim()}`] = v
      }
    }
    this.writeSecretsMap(secrets)

    const nextCfg: McpCustomServerConfig = {
      id,
      name,
      transport: spec.transport,
      command: spec.command?.trim() || undefined,
      args: spec.args?.length ? spec.args : undefined,
      envKeys,
      url: spec.url?.trim() || undefined,
      headerKeys,
      enabled: true,
    }
    configs.push(nextCfg)
    this.writeCustomConfigs(configs)

    await this.reconnectServer(project, id)
    return this.listServers(project)
  }

  public async removeCustomServer(id: string): Promise<boolean> {
    if (id === 'agent-workspace' || id === 'workspace') {
      throw new Error('Cannot remove built-in workbench MCP server')
    }
    const existing = this.customConns.get(id)
    if (existing) {
      await existing.transport.close().catch(() => {})
      this.customConns.delete(id)
    }
    this.customErrors.delete(id)
    const configs = this.readCustomConfigs()
    const next = configs.filter((c) => c.id !== id)
    if (next.length === configs.length) return false
    this.writeCustomConfigs(next)

    const secrets = this.readSecretsMap()
    for (const k of Object.keys(secrets)) {
      if (k.startsWith(`${id}:`)) delete secrets[k]
    }
    this.writeSecretsMap(secrets)
    return true
  }

  public async reconnectServer(project: ProjectSummary, id: string): Promise<McpServerSummary[]> {
    if (id === 'agent-workspace') {
      await this.disconnectBuiltin()
      await this.ensureConnected(project.rootPath)
      return this.listServers(project)
    }
    if (id === 'workspace') {
      return this.listServers(project)
    }
    const cfg = this.readCustomConfigs().find((c) => c.id === id)
    if (!cfg) throw new Error(`Unknown MCP server '${id}'`)

    const prev = this.customConns.get(id)
    if (prev) {
      await prev.transport.close().catch(() => {})
      this.customConns.delete(id)
    }

    const secrets = this.readSecretsMap()
    const env: Record<string, string> = {}
    for (const k of cfg.envKeys || []) {
      const val = secrets[`${id}:env:${k}`]
      if (val) env[k] = val
    }
    const headers: Record<string, string> = {}
    for (const k of cfg.headerKeys || []) {
      const val = secrets[`${id}:hdr:${k}`]
      if (val) headers[k] = val
    }

    try {
      const conn = await this.connectExternalSpec({
        id: cfg.id,
        name: cfg.name,
        transport: cfg.transport,
        command: cfg.command,
        args: cfg.args,
        env,
        url: cfg.url,
        headers,
        cwd: project.rootPath,
      })
      this.customErrors.delete(id)
      this.customConns.set(id, {
        client: conn.client,
        transport: conn.transport,
        tools: conn.tools,
        latencyMs: conn.latencyMs,
        connectedAt: Date.now(),
      })
      for (const l of conn.logs) this.appendLog(id, l)
    } catch (err: any) {
      const msg = err?.message || String(err)
      this.customErrors.set(id, msg)
      this.appendLog(id, `error: ${msg}`)
    }
    return this.listServers(project)
  }

  private async disconnectBuiltin(): Promise<void> {
    if (this.transport) {
      await this.transport.close().catch(() => {})
    }
    this.client = null
    this.transport = null
    this.connectedProjectRoot = null
  }

  public async disconnect(): Promise<void> {
    await this.disconnectBuiltin()
    for (const [, conn] of this.customConns) {
      await conn.transport.close().catch(() => {})
    }
    this.customConns.clear()
  }

  private decorateTools(projectId: string, serverId: string, tools: McpToolInfo[]): McpToolInfo[] {
    return tools.map((t) => {
      const pref = this.getToolPref(projectId, serverId, t.name)
      const m = this.metrics.get(`${serverId}:${t.name}`)
      return {
        ...t,
        enabled: pref.enabled,
        permOverride: pref.permOverride,
        calls: m?.calls ?? 0,
        errors: m?.errors ?? 0,
        p50Ms: this.p50(serverId, t.name),
      }
    })
  }

  public async listServers(project: ProjectSummary): Promise<McpServerSummary[]> {
    let status: 'connected' | 'error' = 'connected'
    try {
      await this.ensureConnected(project.rootPath)
    } catch (err: any) {
      status = 'error'
      this.lastError = err?.message || String(err)
    }

    const customConfigs = this.readCustomConfigs()
    for (const cfg of customConfigs) {
      if (cfg.enabled && !this.customConns.has(cfg.id) && !this.customErrors.has(cfg.id)) {
        await this.reconnectServer(project, cfg.id)
      }
    }

    const servers: McpServerSummary[] = [
      {
        id: 'agent-workspace',
        name: 'Agent Workspace MCP',
        status,
        transport: 'stdio',
        latency: this.lastLatencyMs,
        tools: this.decorateTools(project.id, 'agent-workspace', this.cachedTools),
        note: this.lastError,
        builtIn: true,
        command: `${process.execPath} mcp/dist/index.js`,
        protocolVersion: '2025-06-18',
        uptimeMs: this.connectedAt ? Date.now() - this.connectedAt : 0,
        history: this.history.get('agent-workspace') ?? [],
        logs: this.logs.get('agent-workspace') ?? [],
      },
      {
        id: 'workspace',
        name: 'Project Filesystem & Shell',
        status: 'connected',
        transport: 'stdio',
        latency: 2,
        tools: this.decorateTools(project.id, 'workspace', WORKSPACE_BUILTIN_TOOLS),
        note: `Jailed to ${project.displayRoot}`,
        builtIn: true,
        protocolVersion: '2025-06-18',
        uptimeMs: 1,
        history: this.history.get('workspace') ?? [],
        logs: this.logs.get('workspace') ?? [`[builtin] jailed root=${project.displayRoot}`],
      },
    ]

    for (const cfg of customConfigs) {
      const conn = this.customConns.get(cfg.id)
      const err = this.customErrors.get(cfg.id)
      servers.push({
        id: cfg.id,
        name: cfg.name,
        status: conn ? 'connected' : err ? 'error' : 'disconnected',
        transport: cfg.transport,
        latency: conn?.latencyMs ?? 0,
        tools: this.decorateTools(project.id, cfg.id, conn?.tools ?? []),
        note: err,
        builtIn: false,
        command: cfg.command,
        args: cfg.args,
        url: cfg.url,
        envKeys: cfg.envKeys,
        headerKeys: cfg.headerKeys,
        protocolVersion: '2025-06-18',
        uptimeMs: conn ? Date.now() - conn.connectedAt : 0,
        history: this.history.get(cfg.id) ?? [],
        logs: this.logs.get(cfg.id) ?? [],
      })
    }

    return servers
  }

  public isWriteTool(serverId: string, toolName: string): boolean {
    if (serverId === 'workspace') {
      return toolName === 'write_file' || toolName === 'run_command'
    }
    if (serverId === 'agent-workspace') {
      return WRITE_TOOLS.has(toolName)
    }
    const conn = this.customConns.get(serverId)
    const found = conn?.tools.find((t) => t.name === toolName)
    return found ? found.perm === 'write' : WRITE_TOOLS.has(toolName)
  }

  public async callTool(
    project: ProjectSummary,
    serverId: string,
    toolName: string,
    args: Record<string, unknown>,
    actor = 'Agent'
  ): Promise<{ result: string; ms: number; isError: boolean }> {
    const t0 = Date.now()
    const pref = this.getToolPref(project.id, serverId, toolName)
    if (!pref.enabled) {
      const msg = `Tool '${serverId}.${toolName}' is disabled in MCP Center for '${project.name}'.`
      this.recordMetric(serverId, toolName, 'denied', 0, actor)
      this.appendLog(serverId, `denied disabled tool ${toolName}`)
      return { result: msg, ms: 0, isError: true }
    }

    if (serverId === 'workspace') {
      try {
        let out = ''
        let isErr = false
        if (toolName === 'list_files') {
          const limit = typeof args.limit === 'number' ? args.limit : 60
          out = this.bridge.listProjectFiles(project, limit).join('\n') || '(no tracked files)'
        } else if (toolName === 'read_file') {
          out = this.bridge.readProjectFile(project, String(args.path || ''))
        } else if (toolName === 'write_file') {
          out = this.bridge.writeProjectFile(project, String(args.path || ''), String(args.content ?? ''))
        } else if (toolName === 'run_command') {
          const res = await this.bridge.runProjectCommand(project, String(args.command || ''))
          out = res.output
          isErr = res.exitCode !== 0
        } else {
          throw new Error(`Unknown workspace tool: ${toolName}`)
        }
        const ms = Math.max(1, Date.now() - t0)
        this.recordMetric(serverId, toolName, isErr ? 'error' : 'ok', ms, actor)
        this.appendLog(serverId, `tools/call ${toolName} (${ms}ms)`)
        return { result: out, ms, isError: isErr }
      } catch (err: any) {
        const ms = Math.max(1, Date.now() - t0)
        this.recordMetric(serverId, toolName, 'error', ms, actor)
        this.appendLog(serverId, `error ${toolName}: ${err?.message || err}`)
        return { result: err?.message || String(err), ms, isError: true }
      }
    }

    try {
      const client =
        serverId === 'agent-workspace'
          ? await this.ensureConnected(project.rootPath)
          : this.customConns.get(serverId)?.client
      if (!client) {
        throw new Error(`MCP server '${serverId}' is not connected. Reconnect it in MCP Center.`)
      }
      const res = await client.callTool({ name: toolName, arguments: args })
      const textParts = Array.isArray(res.content)
        ? res.content
            .map((c: any) => (c?.type === 'text' ? String(c.text) : JSON.stringify(c)))
            .join('\n')
        : JSON.stringify(res)

      const ms = Math.max(1, Date.now() - t0)
      const isError = Boolean(res.isError)
      this.recordMetric(serverId, toolName, isError ? 'error' : 'ok', ms, actor)
      this.appendLog(serverId, `tools/call ${toolName} ${isError ? 'error' : 'ok'} (${ms}ms)`)
      return { result: textParts, ms, isError }
    } catch (err: any) {
      const ms = Math.max(1, Date.now() - t0)
      this.recordMetric(serverId, toolName, 'error', ms, actor)
      this.appendLog(serverId, `error ${toolName}: ${err?.message || err}`)
      return { result: err?.message || String(err), ms, isError: true }
    }
  }
}
