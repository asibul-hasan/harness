import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import * as yaml from 'js-yaml'
import {
  ApprovalService,
  MemoryService,
  ProjectResolver,
  ServerService,
  verifyProject8Point,
  type ActiveProjectContext,
} from '@workbench/agent-workspace-mcp/core'
import type { DaemonConfig } from './config.js'
import type { ProjectSummary } from './types.js'

const PROFILE_COLORS: Record<'office' | 'personal', string[]> = {
  office: ['#F59E0B', '#D97706', '#EA580C'],
  personal: ['#3B82F6', '#22C55E', '#8B5CF6'],
}

const SENSITIVE_BASENAMES = new Set(['.env', '.env.local', '.env.production', 'id_rsa', 'id_ed25519'])

function isSensitiveRelPath(relPath: string): boolean {
  const normalized = relPath.replace(/\\/g, '/')
  const base = path.posix.basename(normalized).toLowerCase()
  if (SENSITIVE_BASENAMES.has(base) || base.startsWith('.env.')) return true
  if (base.endsWith('.pem') || base.endsWith('.key') || base.endsWith('.pkcs12') || base.endsWith('.pfx')) {
    return true
  }
  if (normalized.startsWith('.git/') || normalized === '.git' || normalized.includes('/.ssh/')) return true
  return false
}

function toDisplayPath(absPath: string): string {
  const home = os.homedir()
  if (absPath.toLowerCase().startsWith(home.toLowerCase())) {
    const rest = absPath.slice(home.length).replace(/\\/g, '/')
    return '~' + (rest.startsWith('/') ? rest : '/' + rest)
  }
  return absPath.replace(/\\/g, '/')
}

function colorForProject(id: string, profile: 'office' | 'personal'): string {
  const palette = PROFILE_COLORS[profile]
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return palette[hash % palette.length]
}

function runGit(args: string[], cwd: string): string {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return ''
  }
}

export class WorkbenchBridge {
  private resolver = new ProjectResolver()
  private registryFile: string
  private activeFile: string

  constructor(private config: DaemonConfig) {
    this.registryFile = path.join(this.config.dataDir, 'projects.json')
    this.activeFile = path.join(this.config.dataDir, 'active-project.json')
  }

  private readRegisteredPaths(): string[] {
    if (!fs.existsSync(this.registryFile)) return []
    try {
      const parsed = JSON.parse(fs.readFileSync(this.registryFile, 'utf-8')) as unknown
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
    } catch {
      return []
    }
  }

  private writeRegisteredPaths(paths: string[]): void {
    const unique = [...new Set(paths.map((p) => path.resolve(p)))]
    fs.writeFileSync(this.registryFile, JSON.stringify(unique, null, 2), 'utf-8')
  }

  private discoverCandidateRoots(): string[] {
    const candidates: string[] = [this.config.workbenchRoot, ...this.readRegisteredPaths()]

    // Only check direct child folders under standard Development/{Office,Personal} roots for .agent/project.yaml
    const devRoot = path.join(os.homedir(), 'Development')
    for (const tier of ['Office', 'Personal']) {
      const tierDir = path.join(devRoot, tier)
      if (!fs.existsSync(tierDir)) continue
      try {
        for (const entry of fs.readdirSync(tierDir, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue
          const candidate = path.join(tierDir, entry.name)
          if (fs.existsSync(path.join(candidate, '.agent', 'project.yaml'))) {
            candidates.push(candidate)
          }
        }
      } catch {
        // Ignore unreadable directories
      }
    }

    const seen = new Set<string>()
    const out: string[] = []
    for (const c of candidates) {
      const abs = path.resolve(c)
      const key = process.platform === 'win32' ? abs.toLowerCase() : abs
      if (seen.has(key)) continue
      if (fs.existsSync(path.join(abs, '.agent', 'project.yaml'))) {
        seen.add(key)
        out.push(abs)
      }
    }
    return out
  }

  public summarizeProject(rootDir: string): ProjectSummary | null {
    try {
      const ctx = this.resolver.resolve(rootDir, { fresh: true })
      const verification = verifyProject8Point(ctx.rootPath)
      const statusOut = runGit(['status', '--porcelain'], ctx.rootPath)
      const dirtyCount = statusOut ? statusOut.split(/\r?\n/).filter(Boolean).length : 0
      const branch = verification.branch || ctx.manifest.repository.default_branch || 'main'

      return {
        id: ctx.manifest.project_id,
        name: ctx.manifest.name,
        desc: ctx.manifest.description || `${ctx.manifest.profile} project mind`,
        profile: ctx.manifest.profile,
        rootPath: ctx.rootPath,
        displayRoot: toDisplayPath(ctx.rootPath),
        remote: ctx.remoteOrigin !== 'NONE' ? ctx.remoteOrigin : ctx.manifest.repository.remote_origin,
        branch,
        identity: ctx.activeGitEmail,
        expectedEmail: ctx.manifest.repository.expected_git_email,
        color: colorForProject(ctx.manifest.project_id, ctx.manifest.profile),
        dirtyCount,
        verification,
        manifest: ctx.manifest,
      }
    } catch {
      return null
    }
  }

  public listProjects(): ProjectSummary[] {
    const out: ProjectSummary[] = []
    const seenIds = new Set<string>()
    for (const dir of this.discoverCandidateRoots()) {
      const summary = this.summarizeProject(dir)
      if (!summary || seenIds.has(summary.id)) continue
      seenIds.add(summary.id)
      out.push(summary)
    }
    return out
  }

  public registerProject(dirPath: string): ProjectSummary {
    const abs = path.resolve(dirPath)
    const summary = this.summarizeProject(abs)
    if (!summary) {
      throw new Error(
        `Directory '${abs}' is missing a valid Git repo or .agent/project.yaml manifest.`
      )
    }
    const existing = this.readRegisteredPaths()
    existing.push(summary.rootPath)
    this.writeRegisteredPaths(existing)
    return summary
  }

  public getActiveProject(): ProjectSummary {
    const projects = this.listProjects()
    if (projects.length === 0) {
      throw new Error(`No workbench projects found (expected at least ${this.config.workbenchRoot}).`)
    }

    if (fs.existsSync(this.activeFile)) {
      try {
        const saved = JSON.parse(fs.readFileSync(this.activeFile, 'utf-8')) as { projectId?: string }
        const match = projects.find((p) => p.id === saved.projectId)
        if (match) return match
      } catch {
        // Fallback to first project
      }
    }
    return projects[0]
  }

  public setActiveProject(projectId: string): ProjectSummary {
    const projects = this.listProjects()
    const target = projects.find((p) => p.id === projectId)
    if (!target) {
      throw new Error(`Project '${projectId}' is not registered in the workbench.`)
    }
    fs.writeFileSync(this.activeFile, JSON.stringify({ projectId: target.id }, null, 2), 'utf-8')
    return target
  }

  public getProjectContextObject(projectRoot: string): ActiveProjectContext {
    return this.resolver.resolve(projectRoot, { fresh: true })
  }

  public getApprovalService(projectRoot: string): ApprovalService {
    return new ApprovalService(this.getProjectContextObject(projectRoot))
  }

  public getMemoryService(projectRoot: string): MemoryService {
    return new MemoryService(this.getProjectContextObject(projectRoot))
  }

  public getServerService(projectRoot: string): ServerService {
    return new ServerService(this.getProjectContextObject(projectRoot))
  }

  public getGlobalRules(): string {
    const p = path.join(this.config.workbenchRoot, 'core', 'GLOBAL_RULES.md')
    return fs.existsSync(p) ? fs.readFileSync(p, 'utf-8') : ''
  }

  public getProfileConfig(profile: 'office' | 'personal'): { profileYaml: any; mcpYaml: any } {
    const pYamlPath = path.join(this.config.workbenchRoot, 'profiles', profile, 'profile.yaml')
    const mYamlPath = path.join(this.config.workbenchRoot, 'profiles', profile, 'mcp.yaml')
    return {
      profileYaml: fs.existsSync(pYamlPath) ? yaml.load(fs.readFileSync(pYamlPath, 'utf-8')) : {},
      mcpYaml: fs.existsSync(mYamlPath) ? yaml.load(fs.readFileSync(mYamlPath, 'utf-8')) : {},
    }
  }

  public loadProjectMind(project: ProjectSummary): {
    globalRules: string
    agentsMd: string
    contextMd: string
    statusMd: string
    decisionsMd: string
    memoryIndexMd: string
  } {
    const readIfExists = (filePath: string) =>
      fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf-8') : ''

    let memoryIndexMd = ''
    try {
      memoryIndexMd = this.getMemoryService(project.rootPath).getIndexMarkdown()
    } catch {
      memoryIndexMd = ''
    }

    return {
      globalRules: this.getGlobalRules(),
      agentsMd: readIfExists(path.join(project.rootPath, 'AGENTS.md')),
      contextMd: readIfExists(path.join(project.rootPath, '.agent', 'CONTEXT.md')),
      statusMd: readIfExists(path.join(project.rootPath, '.agent', 'STATUS.md')),
      decisionsMd: readIfExists(path.join(project.rootPath, '.agent', 'DECISIONS.md')),
      memoryIndexMd,
    }
  }

  public listProjectFiles(project: ProjectSummary, limit = 150): string[] {
    const tracked = runGit(['ls-files'], project.rootPath)
    if (tracked) {
      return tracked
        .split(/\r?\n/)
        .filter((f) => f && !isSensitiveRelPath(f))
        .slice(0, limit)
    }
    return []
  }

  public getGitChanges(project: ProjectSummary): Array<{ path: string; kind: 'Created' | 'Modified' }> {
    const raw = runGit(['status', '--porcelain'], project.rootPath)
    if (!raw) return []
    return raw
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, 40)
      .map((line) => {
        const code = line.slice(0, 2)
        const file = line.slice(3).trim()
        return {
          path: file,
          kind: code.includes('?') || code.includes('A') ? ('Created' as const) : ('Modified' as const),
        }
      })
  }

  /** Resolves a relative path strictly inside the active project root. */
  public resolveJailedPath(project: ProjectSummary, relPath: string): string {
    if (!relPath || path.isAbsolute(relPath)) {
      throw new Error(`Path must be relative to project root '${project.id}'.`)
    }
    if (isSensitiveRelPath(relPath)) {
      throw new Error(`Access blocked by secret hygiene policy for '${relPath}'.`)
    }
    const target = path.resolve(project.rootPath, relPath)
    const rootWithSep = project.rootPath.endsWith(path.sep)
      ? project.rootPath
      : project.rootPath + path.sep

    const normTarget = process.platform === 'win32' ? target.toLowerCase() : target
    const normRoot = process.platform === 'win32' ? rootWithSep.toLowerCase() : rootWithSep
    const normExact = process.platform === 'win32' ? project.rootPath.toLowerCase() : project.rootPath

    if (normTarget !== normExact && !normTarget.startsWith(normRoot)) {
      throw new Error(`Boundary violation: '${relPath}' escapes active project root.`)
    }
    return target
  }

  public readProjectFile(project: ProjectSummary, relPath: string, maxChars = 16000): string {
    const abs = this.resolveJailedPath(project, relPath)
    if (!fs.existsSync(abs)) {
      throw new Error(`File not found: ${relPath}`)
    }
    const stat = fs.statSync(abs)
    if (!stat.isFile()) {
      throw new Error(`Not a regular file: ${relPath}`)
    }
    const content = fs.readFileSync(abs, 'utf-8')
    if (content.length > maxChars) {
      return content.slice(0, maxChars) + `\n... [truncated ${content.length - maxChars} chars]`
    }
    return content
  }

  public writeProjectFile(project: ProjectSummary, relPath: string, content: string): string {
    if (!project.verification.passed) {
      throw new Error(
        `8-point boundary check failed for '${project.id}'. Write operations are blocked.`
      )
    }
    const abs = this.resolveJailedPath(project, relPath)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content, 'utf-8')
    return `Wrote ${content.length} chars to ${relPath}`
  }

  public async runProjectCommand(
    project: ProjectSummary,
    command: string,
    timeoutMs = 30000
  ): Promise<{ exitCode: number; output: string }> {
    if (!project.verification.passed) {
      throw new Error(
        `8-point boundary check failed for '${project.id}'. Command execution is blocked.`
      )
    }
    return new Promise((resolve) => {
      const shellCmd =
        process.platform === 'win32'
          ? { cmd: 'cmd.exe', args: ['/d', '/s', '/c', command] }
          : { cmd: 'bash', args: ['-lc', command] }

      const child = spawn(shellCmd.cmd, shellCmd.args, {
        cwd: project.rootPath,
        env: { ...process.env, WORKBENCH_ACTIVE_PROJECT_DIR: project.rootPath },
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      let out = ''
      const append = (chunk: Buffer) => {
        if (out.length < 16000) out += chunk.toString('utf-8')
      }
      child.stdout.on('data', append)
      child.stderr.on('data', append)

      const timer = setTimeout(() => {
        child.kill()
        resolve({ exitCode: 124, output: out + '\n[timed out]' })
      }, timeoutMs)

      child.on('close', (code) => {
        clearTimeout(timer)
        resolve({ exitCode: code ?? 0, output: out.trim() || `(exit ${code ?? 0})` })
      })
      child.on('error', (err) => {
        clearTimeout(timer)
        resolve({ exitCode: 1, output: err.message })
      })
    })
  }
}
