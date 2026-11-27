import * as fs from 'node:fs'
import * as path from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import type { DaemonConfig } from './config.js'
import type { McpServerSummary, McpToolInfo, ProjectSummary } from './types.js'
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

export class McpManager {
  private client: Client | null = null
  private transport: StdioClientTransport | null = null
  private connectedProjectRoot: string | null = null
  private cachedTools: McpToolInfo[] = []
  private lastLatencyMs = 0
  private lastError: string | undefined

  constructor(
    private config: DaemonConfig,
    private bridge: WorkbenchBridge
  ) {}

  private getMcpEntrypoint(): string {
    return path.join(this.config.workbenchRoot, 'mcp', 'dist', 'index.js')
  }

  public async ensureConnected(projectRoot: string): Promise<Client> {
    if (this.client && this.connectedProjectRoot === projectRoot) {
      return this.client
    }

    await this.disconnect()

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

    const client = new Client(
      { name: 'aidly-ai-daemon', version: '1.0.0' },
      { capabilities: {} }
    )

    try {
      await client.connect(transport)
      const list = await client.listTools()
      this.lastLatencyMs = Math.max(1, Date.now() - t0)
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
      return client
    } catch (err: any) {
      this.lastError = err?.message || String(err)
      await transport.close().catch(() => {})
      throw err
    }
  }

  public async disconnect(): Promise<void> {
    if (this.transport) {
      await this.transport.close().catch(() => {})
    }
    this.client = null
    this.transport = null
    this.connectedProjectRoot = null
  }

  public async listServers(project: ProjectSummary): Promise<McpServerSummary[]> {
    let status: 'connected' | 'error' = 'connected'
    try {
      await this.ensureConnected(project.rootPath)
    } catch (err: any) {
      status = 'error'
      this.lastError = err?.message || String(err)
    }

    const { mcpYaml } = this.bridge.getProfileConfig(project.profile)
    const configured = mcpYaml?.mcp_servers || {}

    const servers: McpServerSummary[] = [
      {
        id: 'agent-workspace',
        name: 'Agent Workspace MCP',
        status,
        transport: 'stdio',
        latency: this.lastLatencyMs,
        tools: this.cachedTools,
        note: this.lastError,
      },
      {
        id: 'workspace',
        name: 'Project Filesystem & Shell',
        status: 'connected',
        transport: 'stdio',
        latency: 2,
        tools: WORKSPACE_BUILTIN_TOOLS,
        note: `Jailed to ${project.displayRoot}`,
      },
    ]

    if (configured.github?.enabled) {
      servers.push({
        id: 'github',
        name: `GitHub (${configured.github.account_alias || project.profile})`,
        status: 'disconnected',
        transport: 'stdio',
        latency: 0,
        tools: [],
        note: `Profile policy: ${configured.github.read_only ? 'read-only' : 'read-write'} (${(configured.github.allowed_orgs || []).join(', ')})`,
      })
    }

    return servers
  }

  public isWriteTool(serverId: string, toolName: string): boolean {
    if (serverId === 'workspace') {
      return toolName === 'write_file' || toolName === 'run_command'
    }
    return WRITE_TOOLS.has(toolName)
  }

  public async callTool(
    project: ProjectSummary,
    serverId: string,
    toolName: string,
    args: Record<string, unknown>
  ): Promise<{ result: string; ms: number; isError: boolean }> {
    const t0 = Date.now()

    if (serverId === 'workspace') {
      try {
        if (toolName === 'list_files') {
          const limit = typeof args.limit === 'number' ? args.limit : 60
          const files = this.bridge.listProjectFiles(project, limit)
          return { result: files.join('\n') || '(no tracked files)', ms: Date.now() - t0, isError: false }
        }
        if (toolName === 'read_file') {
          const filePath = String(args.path || '')
          const content = this.bridge.readProjectFile(project, filePath)
          return { result: content, ms: Date.now() - t0, isError: false }
        }
        if (toolName === 'write_file') {
          const filePath = String(args.path || '')
          const content = String(args.content ?? '')
          const res = this.bridge.writeProjectFile(project, filePath, content)
          return { result: res, ms: Date.now() - t0, isError: false }
        }
        if (toolName === 'run_command') {
          const cmd = String(args.command || '')
          const res = await this.bridge.runProjectCommand(project, cmd)
          return {
            result: res.output,
            ms: Date.now() - t0,
            isError: res.exitCode !== 0,
          }
        }
        throw new Error(`Unknown workspace tool: ${toolName}`)
      } catch (err: any) {
        return { result: err?.message || String(err), ms: Date.now() - t0, isError: true }
      }
    }

    if (serverId !== 'agent-workspace') {
      return {
        result: `MCP server '${serverId}' is not connected in Phase 1 (connect external servers in Phase 4).`,
        ms: Date.now() - t0,
        isError: true,
      }
    }

    try {
      const client = await this.ensureConnected(project.rootPath)
      const res = await client.callTool({ name: toolName, arguments: args })
      const textParts = Array.isArray(res.content)
        ? res.content
            .map((c: any) => (c?.type === 'text' ? String(c.text) : JSON.stringify(c)))
            .join('\n')
        : JSON.stringify(res)

      return {
        result: textParts,
        ms: Math.max(1, Date.now() - t0),
        isError: Boolean(res.isError),
      }
    } catch (err: any) {
      return {
        result: err?.message || String(err),
        ms: Math.max(1, Date.now() - t0),
        isError: true,
      }
    }
  }
}
