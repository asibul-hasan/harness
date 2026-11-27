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
import type {
  GlobalMemoryFile,
  InstructionLayerItem,
  KnowledgeDocItem,
  PendingProposalItem,
  ProjectSummary,
  RepoSummary,
  UiMemoryEntry,
} from './types.js'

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
      const privateEntriesDir = path.join(
        process.env.WORKBENCH_MEMORY_DIR || path.join(os.homedir(), '.local', 'share', 'agent-memory'),
        ctx.manifest.profile,
        ctx.manifest.project_id.toLowerCase(),
        'entries'
      )
      let memEntries = 0
      if (fs.existsSync(privateEntriesDir)) {
        memEntries = fs.readdirSync(privateEntriesDir).filter((f) => f.endsWith('.md')).length
      }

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
        memEntries,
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

  public createProject(params: {
    profile: 'office' | 'personal'
    name: string
    dir?: string
    expectedEmail?: string
    remoteOrigin?: string
    description?: string
  }): ProjectSummary {
    const slugName = params.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
    if (!slugName) {
      throw new Error('Project name must contain alphanumeric characters.')
    }

    const { profileYaml } = this.getProfileConfig(params.profile)
    const defaultEmail =
      profileYaml?.git?.identity_email ||
      (params.profile === 'office' ? 'pridesys.8004@gmail.com' : 'asibulhasan23@gmail.com')
    const defaultName =
      profileYaml?.git?.identity_name ||
      (params.profile === 'office' ? 'Asibul Hasan (Office)' : 'Asibul Hasan (Personal)')
    const sshHost =
      profileYaml?.git?.ssh_host_alias ||
      (params.profile === 'office' ? 'github-office' : 'github-personal')

    const expectedEmail = (params.expectedEmail || defaultEmail).trim()
    const remoteOrigin = (params.remoteOrigin || `git@${sshHost}:${slugName}/${slugName}.git`).trim()

    let targetDir = params.dir?.trim()
      ? params.dir.trim().replace(/^~(?=$|[\\/])/, os.homedir())
      : path.join(
          os.homedir(),
          'Development',
          params.profile === 'office' ? 'Office' : 'Personal',
          slugName
        )
    targetDir = path.resolve(targetDir)

    fs.mkdirSync(path.join(targetDir, '.agent', 'memory'), { recursive: true })
    fs.mkdirSync(path.join(targetDir, '.agent', 'skills'), { recursive: true })
    fs.mkdirSync(path.join(targetDir, '.agent', 'runbooks', 'scripts'), { recursive: true })

    if (!fs.existsSync(path.join(targetDir, '.git'))) {
      execFileSync('git', ['init', '-b', 'main'], { cwd: targetDir, stdio: 'ignore' })
    }
    execFileSync('git', ['config', 'user.name', defaultName], { cwd: targetDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.email', expectedEmail], { cwd: targetDir, stdio: 'ignore' })
    const existingRemote = runGit(['remote', 'get-url', 'origin'], targetDir)
    if (!existingRemote && remoteOrigin) {
      execFileSync('git', ['remote', 'add', 'origin', remoteOrigin], { cwd: targetDir, stdio: 'ignore' })
    }

    const manifestYaml = [
      'schema_version: "1.0.0"',
      `project_id: "${slugName}"`,
      `name: "${slugName}"`,
      `description: "${(params.description || `Isolated project mind for ${slugName}`).replace(/"/g, '\\"')}"`,
      `profile: "${params.profile}"`,
      '',
      'repository:',
      `  remote_origin: "${remoteOrigin}"`,
      '  default_branch: "main"',
      `  expected_git_email: "${expectedEmail}"`,
      '',
      'stack:',
      '  language: "typescript"',
      '  framework: "nodejs"',
      '  database: "postgresql"',
      '  runtime: "node-24"',
      '',
      'commands:',
      '  install: "npm install"',
      '  lint: "npm run lint"',
      '  test: "npm test"',
      '  build: "npm run build"',
      '',
      'memory:',
      '  local_path: ".agent/memory"',
      '  allow_auto_sync: false',
      '',
      'servers:',
      '  allowed_server_ids: []',
      '',
    ].join('\n')
    fs.writeFileSync(path.join(targetDir, '.agent', 'project.yaml'), manifestYaml, 'utf-8')

    const copyTpl = (relSrc: string, relDst: string, fallback: string) => {
      const dst = path.join(targetDir, relDst)
      if (fs.existsSync(dst)) return
      const src = path.join(this.config.workbenchRoot, 'templates', relSrc)
      const content = fs.existsSync(src) ? fs.readFileSync(src, 'utf-8') : fallback
      fs.writeFileSync(dst, content, 'utf-8')
    }

    copyTpl('project/STATUS.md', '.agent/STATUS.md', `# Status: ${slugName}\n\n## Now\nInitialized.\n`)
    copyTpl('project/CONTEXT.md', '.agent/CONTEXT.md', `# Context: ${slugName}\n\nIsolated architecture context.\n`)
    copyTpl('project/DECISIONS.md', '.agent/DECISIONS.md', `# Architecture Decision Records: ${slugName}\n`)
    copyTpl('project/SERVER_RUNBOOK.md', '.agent/SERVER_RUNBOOK.md', `# Server Runbook: ${slugName}\n`)
    copyTpl('project/skills/README.md', '.agent/skills/README.md', '# Project Skills\n')
    copyTpl('project/runbooks/scripts/README.md', '.agent/runbooks/scripts/README.md', '# Runbook Scripts\n')
    copyTpl('memory/PENDING_MEMORY.md', '.agent/memory/pending-memory.md', '# Pending Memory Proposals\n')
    copyTpl('project/AGENTS.md', 'AGENTS.md', `# ${slugName}\n\n- Keep work scoped inside this repository.\n`)

    for (const memFile of ['architecture.md', 'development-rules.md', 'decisions.md', 'progress.md']) {
      const p = path.join(targetDir, '.agent', 'memory', memFile)
      if (!fs.existsSync(p)) fs.writeFileSync(p, '', 'utf-8')
    }

    const memReadme = path.join(targetDir, '.agent', 'memory', 'README.md')
    if (!fs.existsSync(memReadme)) {
      fs.writeFileSync(
        memReadme,
        `# Project Memory: ${slugName}\n\nIsolated project knowledge store.\n`,
        'utf-8'
      )
    }

    const gitignore = path.join(targetDir, '.gitignore')
    if (!fs.existsSync(gitignore)) {
      fs.writeFileSync(
        gitignore,
        '.env\n.env.*\nnode_modules/\ndist/\nbuild/\n*.log\n.DS_Store\n',
        'utf-8'
      )
    }

    return this.registerProject(targetDir)
  }

  public fixProjectIdentity(projectId: string): ProjectSummary {
    const target = this.listProjects().find((p) => p.id === projectId)
    if (!target) {
      throw new Error(`Project '${projectId}' is not registered.`)
    }
    const { profileYaml } = this.getProfileConfig(target.profile)
    const gitName =
      profileYaml?.git?.identity_name ||
      (target.profile === 'office' ? 'Asibul Hasan (Office)' : 'Asibul Hasan (Personal)')
    const gitEmail = target.expectedEmail || profileYaml?.git?.identity_email
    if (!gitEmail) {
      throw new Error(`No expected_git_email configured for '${projectId}'.`)
    }

    execFileSync('git', ['config', 'user.name', gitName], { cwd: target.rootPath, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.email', gitEmail], { cwd: target.rootPath, stdio: 'ignore' })
    const updated = this.summarizeProject(target.rootPath)
    if (!updated) throw new Error('Failed re-evaluating project after fixing identity.')
    return updated
  }

  public listRepositories(): RepoSummary[] {
    return this.listProjects().map((p) => {
      let ahead = 0
      let behind = 0
      const counts = runGit(['rev-list', '--left-right', '--count', '@{u}...HEAD'], p.rootPath)
      if (counts) {
        const [behindRaw, aheadRaw] = counts.split(/\s+/)
        behind = Number(behindRaw) || 0
        ahead = Number(aheadRaw) || 0
      }
      const lastActivity = runGit(['log', '-1', '--format=%cr'], p.rootPath) || 'No commits yet'
      const slug = p.remote.includes(':') && !p.remote.startsWith('http')
        ? p.remote.split(':')[1]?.replace(/\.git$/, '') || p.name
        : p.remote.replace(/^https?:\/\/[^/]+\//, '').replace(/\.git$/, '') || p.name

      return {
        projectId: p.id,
        projectName: p.name,
        projectColor: p.color,
        name: slug,
        path: p.rootPath,
        displayRoot: p.displayRoot,
        branch: p.branch,
        ahead,
        behind,
        dirtyCount: p.dirtyCount,
        remote: p.remote,
        lang: p.manifest.stack?.language || 'typescript',
        lastActivity,
        expectedEmail: p.expectedEmail,
        activeEmail: p.identity,
        identityMatch: p.verification.checks.find((c) => c.id === 'git_identity')?.status === 'pass',
        remoteValid: p.verification.checks.find((c) => c.id === 'remote_alignment')?.status !== 'fail',
      }
    })
  }

  public getInstructionLayers(project: ProjectSummary): InstructionLayerItem[] {
    const readOrEmpty = (p: string) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf-8') : '')
    return [
      {
        id: 'global',
        name: 'Global',
        file: toDisplayPath(path.join(this.config.workbenchRoot, 'core', 'GLOBAL_RULES.md')),
        scope: 'All projects',
        body: readOrEmpty(path.join(this.config.workbenchRoot, 'core', 'GLOBAL_RULES.md')),
      },
      {
        id: 'project',
        name: `Project · ${project.name}`,
        file: `${project.displayRoot}/AGENTS.md`,
        scope: project.name,
        body: readOrEmpty(path.join(project.rootPath, 'AGENTS.md')),
      },
      {
        id: 'path',
        name: 'Context · CONTEXT.md',
        file: `${project.displayRoot}/.agent/CONTEXT.md`,
        scope: '.agent/CONTEXT.md',
        body: readOrEmpty(path.join(project.rootPath, '.agent', 'CONTEXT.md')),
      },
      {
        id: 'session',
        name: 'Handoff · STATUS.md',
        file: `${project.displayRoot}/.agent/STATUS.md`,
        scope: '.agent/STATUS.md',
        body: readOrEmpty(path.join(project.rootPath, '.agent', 'STATUS.md')),
      },
    ]
  }

  public saveInstructionLayer(
    project: ProjectSummary,
    layerId: InstructionLayerItem['id'],
    body: string
  ): InstructionLayerItem[] {
    if (layerId === 'global') {
      const target = path.join(this.config.workbenchRoot, 'core', 'GLOBAL_RULES.md')
      fs.writeFileSync(target, body, 'utf-8')
      return this.getInstructionLayers(project)
    }

    if (!project.verification.passed) {
      throw new Error(
        `8-point boundary check failed for '${project.id}'. Editing project rules is blocked.`
      )
    }

    const rel =
      layerId === 'project'
        ? 'AGENTS.md'
        : layerId === 'path'
          ? '.agent/CONTEXT.md'
          : '.agent/STATUS.md'
    const abs = this.resolveJailedPath(project, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, body, 'utf-8')
    return this.getInstructionLayers(project)
  }

  public listDirectories(dirPath?: string): {
    current: string
    parent: string | null
    entries: Array<{ name: string; path: string; hasProject: boolean }>
  } {
    const start = dirPath?.trim()
      ? path.resolve(dirPath.trim().replace(/^~(?=$|[\\/])/, os.homedir()))
      : os.homedir()
    if (!fs.existsSync(start) || !fs.statSync(start).isDirectory()) {
      throw new Error(`Directory not found: ${start}`)
    }
    const parentRaw = path.dirname(start)
    const parent = parentRaw !== start ? parentRaw : null
    const entries: Array<{ name: string; path: string; hasProject: boolean }> = []
    for (const d of fs.readdirSync(start, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith('.')) continue
      const full = path.join(start, d.name)
      entries.push({
        name: d.name,
        path: full,
        hasProject: fs.existsSync(path.join(full, '.agent', 'project.yaml')),
      })
    }
    entries.sort((a, b) => Number(b.hasProject) - Number(a.hasProject) || a.name.localeCompare(b.name))
    return { current: start, parent, entries: entries.slice(0, 120) }
  }

  private readPinnedMemoryIds(privateDir: string): Set<string> {
    const p = path.join(privateDir, 'pinned.json')
    if (!fs.existsSync(p)) return new Set()
    try {
      const arr = JSON.parse(fs.readFileSync(p, 'utf-8')) as unknown
      return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [])
    } catch {
      return new Set()
    }
  }

  private writePinnedMemoryIds(privateDir: string, ids: Set<string>): void {
    fs.mkdirSync(privateDir, { recursive: true })
    fs.writeFileSync(path.join(privateDir, 'pinned.json'), JSON.stringify([...ids], null, 2), 'utf-8')
  }

  private mapCategoryToKind(cat: string): UiMemoryEntry['kind'] {
    if (cat === 'decision') return 'decision'
    if (cat === 'coding') return 'preference'
    if (cat === 'business_rule' || cat === 'server') return 'constraint'
    return 'fact'
  }

  public queryProjectMemory(
    project: ProjectSummary,
    query = '',
    category?: string
  ): {
    namespace: string
    privateDir: string
    entries: UiMemoryEntry[]
    pendingProposals: PendingProposalItem[]
    indexMd: string
  } {
    const memSvc = this.getMemoryService(project.rootPath)
    const privateDir = memSvc.getPrivateMemoryDir()
    const pinnedSet = this.readPinnedMemoryIds(privateDir)
    const results = memSvc.searchMemory(query, category || undefined, 50)
    const entries: UiMemoryEntry[] = results.map((r) => {
      let body = r.summary
      try {
        body = memSvc.readMemory(r.id).information
      } catch {
        // Keep summary if full file cannot be read
      }
      return {
        id: r.id,
        title: r.title,
        summary: r.summary,
        text: body,
        category: r.category,
        project: project.id,
        source: r.source,
        kind: this.mapCategoryToKind(r.category),
        confidence: r.confidence,
        pinned: pinnedSet.has(r.id),
        uses: 0,
        added: r.verified_date,
      }
    })
    entries.sort((a, b) => Number(b.pinned) - Number(a.pinned))

    return {
      namespace: `mem://${project.profile}/${project.id}`,
      privateDir: toDisplayPath(privateDir),
      entries,
      pendingProposals: memSvc.listPendingMemories(),
      indexMd: memSvc.getIndexMarkdown(),
    }
  }

  public saveProjectMemoryEntry(
    project: ProjectSummary,
    params: {
      id?: string
      category?: 'architecture' | 'business_rule' | 'coding' | 'server' | 'decision'
      title?: string
      information: string
      source?: string
      confidence?: 'verified' | 'assumed' | 'pending'
    }
  ): string {
    const memSvc = this.getMemoryService(project.rootPath)
    const slug =
      params.id?.trim() ||
      params.information
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 42) ||
      `mem-${Date.now().toString(36)}`

    return memSvc.saveMemory({
      id: `${slug}-${Math.random().toString(36).slice(2, 5)}`,
      project_id: project.id,
      category: params.category || 'architecture',
      title: params.title,
      information: params.information.trim(),
      source: params.source?.trim() || 'Added in Aidly AI',
      verified_date: new Date().toISOString().split('T')[0],
      confidence: params.confidence || 'verified',
    })
  }

  public toggleMemoryPin(project: ProjectSummary, id: string): boolean {
    const memSvc = this.getMemoryService(project.rootPath)
    const privateDir = memSvc.getPrivateMemoryDir()
    const pinned = this.readPinnedMemoryIds(privateDir)
    const next = !pinned.has(id)
    if (next) pinned.add(id)
    else pinned.delete(id)
    this.writePinnedMemoryIds(privateDir, pinned)
    return next
  }

  public deleteProjectMemory(project: ProjectSummary, id: string): boolean {
    const memSvc = this.getMemoryService(project.rootPath)
    const privateDir = memSvc.getPrivateMemoryDir()
    const safeId = id
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
    const atomicPath = path.join(privateDir, 'entries', `${safeId}.md`)
    if (!fs.existsSync(atomicPath)) return false
    fs.unlinkSync(atomicPath)
    const pinned = this.readPinnedMemoryIds(privateDir)
    if (pinned.delete(safeId)) {
      this.writePinnedMemoryIds(privateDir, pinned)
    }
    memSvc.syncIndex()
    return true
  }

  public getGlobalMemoryFiles(): GlobalMemoryFile[] {
    const dir = path.join(this.config.workbenchRoot, 'memory', 'global')
    if (!fs.existsSync(dir)) return []
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.md'))
      .sort()
      .map((f) => {
        const full = path.join(dir, f)
        return {
          name: f,
          path: toDisplayPath(full),
          content: fs.readFileSync(full, 'utf-8'),
        }
      })
  }

  public getKnowledgeDocs(project: ProjectSummary): KnowledgeDocItem[] {
    const candidates: Array<{ name: string; rel: string; kind: string; scope: string }> = [
      { name: 'AGENTS.md', rel: 'AGENTS.md', kind: 'Markdown', scope: project.name },
      { name: '.agent/CONTEXT.md', rel: '.agent/CONTEXT.md', kind: 'Markdown', scope: project.name },
      { name: '.agent/DECISIONS.md', rel: '.agent/DECISIONS.md', kind: 'ADR', scope: project.name },
      { name: '.agent/STATUS.md', rel: '.agent/STATUS.md', kind: 'Handoff', scope: project.name },
      { name: '.agent/SERVER_RUNBOOK.md', rel: '.agent/SERVER_RUNBOOK.md', kind: 'Runbook', scope: project.name },
    ]
    const out: KnowledgeDocItem[] = []
    for (const c of candidates) {
      const abs = path.join(project.rootPath, c.rel)
      if (!fs.existsSync(abs)) continue
      const stat = fs.statSync(abs)
      const content = fs.readFileSync(abs, 'utf-8')
      const chunks = Math.max(1, content.split(/^#{1,3}\s/m).length - 1)
      out.push({
        id: `DOC-${c.rel}`,
        name: c.name,
        kind: c.kind,
        size: stat.size >= 1024 ? `${(stat.size / 1024).toFixed(1)} KB` : `${stat.size} B`,
        chunks,
        status: 'indexed',
        updated: stat.mtime.toISOString().split('T')[0],
        project: c.scope,
        path: `${project.displayRoot}/${c.rel}`,
      })
    }

    try {
      const memSvc = this.getMemoryService(project.rootPath)
      const idxPath = path.join(memSvc.getPrivateMemoryDir(), 'INDEX.md')
      if (fs.existsSync(idxPath)) {
        const stat = fs.statSync(idxPath)
        const lines = fs.readFileSync(idxPath, 'utf-8').split(/\r?\n/).filter((l) => l.startsWith('- `')).length
        out.unshift({
          id: 'DOC-INDEX',
          name: 'Memory FTS5 Index (INDEX.md)',
          kind: 'SQLite FTS5',
          size: stat.size >= 1024 ? `${(stat.size / 1024).toFixed(1)} KB` : `${stat.size} B`,
          chunks: lines,
          status: 'indexed',
          updated: stat.mtime.toISOString().split('T')[0],
          project: project.name,
          path: toDisplayPath(idxPath),
        })
      }
    } catch {
      // Ignore if memory uninitialized
    }

    return out
  }
}
