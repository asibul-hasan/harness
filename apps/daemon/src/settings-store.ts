import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import type { DaemonConfig } from './config.js'
import type {
  AppSettings,
  CategoryMatrix,
  PermLevel,
  PermMode,
  PermissionsPolicy,
  ProjectSummary,
  ResourceCategory,
  SkillItem,
  StorageStats,
} from './types.js'

const RESOURCE_CATEGORIES: ResourceCategory[] = [
  'file_read',
  'file_write',
  'terminal',
  'git',
  'database',
  'network',
  'browser',
  'mcp',
  'deployment',
  'destructive',
]

export const PRESET_MATRICES: Record<Exclude<PermMode, 'Custom'>, CategoryMatrix> = {
  'Ask every time': {
    file_read: 'allow',
    file_write: 'ask',
    terminal: 'ask',
    git: 'ask',
    database: 'ask',
    network: 'ask',
    browser: 'ask',
    mcp: 'ask',
    deployment: 'ask',
    destructive: 'ask',
  },
  'Allow approved': {
    file_read: 'allow',
    file_write: 'allow',
    terminal: 'ask',
    git: 'ask',
    database: 'ask',
    network: 'allow',
    browser: 'ask',
    mcp: 'allow',
    deployment: 'ask',
    destructive: 'ask',
  },
  Restricted: {
    file_read: 'allow',
    file_write: 'deny',
    terminal: 'deny',
    git: 'deny',
    database: 'deny',
    network: 'deny',
    browser: 'deny',
    mcp: 'deny',
    deployment: 'deny',
    destructive: 'deny',
  },
}

const VALID_PERM_LEVELS = new Set<PermLevel>(['allow', 'ask', 'deny'])

function sanitizeMatrix(input?: Partial<Record<string, unknown>>): CategoryMatrix {
  const base: CategoryMatrix = { ...PRESET_MATRICES['Ask every time'] }
  if (!input || typeof input !== 'object') return base
  for (const cat of RESOURCE_CATEGORIES) {
    const val = input[cat]
    if (typeof val === 'string' && VALID_PERM_LEVELS.has(val as PermLevel)) {
      // Safety lock: destructive and deployment actions can never be set to 'allow'.
      if ((cat === 'destructive' || cat === 'deployment') && val === 'allow') {
        base[cat] = 'ask'
      } else {
        base[cat] = val as PermLevel
      }
    }
  }
  return base
}

function defaultSettings(config: DaemonConfig): AppSettings {
  return {
    workspaceName: 'Personal',
    language: 'English',
    restoreLastSession: true,
    sendCrashReports: false,
    theme: 'dark',
    density: 'comfortable',
    sidebarCollapsed: false,
    showTokenWidget: true,
    reduceMotion: false,
    ollamaBaseUrl: config.ollamaBaseUrl,
    openAiBaseUrl: undefined,
    modelAllowlist: [
      'zai-org/glm-5.3-flash',
      'deepseek-ai/deepseek-v4.1-flash-1017',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-2.0-flash',
      'gemini-2.5-pro',
      'gpt-5',
      'gpt-4.1',
      'gpt-4o-mini',
      'claude-sonnet-4-5',
      'claude-haiku-4-5',
    ],
    roleModels: {
      chat: '',
      agent: '',
      child: '',
      compaction: '',
    },
    agentDefaults: {
      defaultMode: 'Agent',
      maxParallelChildren: 3,
      defaultTaskBudget: '400K',
      compactionThreshold: '70%',
      requireVerifyChild: true,
    },
    mcpDefaults: {
      newToolDefault: 'disabled',
      toolTimeoutSec: 30,
      autoReconnectFailed: true,
      logFullArgs: true,
    },
    skillsDefaults: {
      installScope: 'global',
      allowCommunity: false,
      validateBeforeSave: true,
    },
    notifications: {
      onApproval: true,
      onTaskComplete: true,
      onFailure: true,
      onBudget80: true,
      weeklySummary: false,
    },
    backup: {
      nightlyEnabled: true,
      retentionDays: 14,
      logRetention: 'Forever',
    },
  }
}

function dirByteSize(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0
  let total = 0
  const stack = [dirPath]
  while (stack.length > 0) {
    const cur = stack.pop()!
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(cur, entry.name)
      try {
        if (entry.isDirectory()) {
          stack.push(full)
        } else if (entry.isFile()) {
          total += fs.statSync(full).size
        }
      } catch {
        // Ignore unreadable entries
      }
    }
  }
  return total
}

function toDisplay(p: string): string {
  const home = os.homedir()
  if (p.toLowerCase().startsWith(home.toLowerCase())) {
    const rest = p.slice(home.length).replace(/\\/g, '/')
    return '~' + (rest.startsWith('/') ? rest : '/' + rest)
  }
  return p.replace(/\\/g, '/')
}

function parseSkillMd(content: string, fallbackName: string): { name: string; desc: string; cat: string } {
  let name = fallbackName
  let desc = ''
  const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/)
  if (fm) {
    const block = fm[1]
    const nMatch = block.match(/^name:\s*(.+)$/m)
    const dMatch = block.match(/^description:\s*(.+)$/m)
    if (nMatch) name = nMatch[1].trim().replace(/^['"]|['"]$/g, '')
    if (dMatch) desc = dMatch[1].trim().replace(/^['"]|['"]$/g, '')
  }
  if (!desc) {
    const firstPara = content
      .replace(/^---[\s\S]*?---\s*/, '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'))
    if (firstPara) desc = firstPara.slice(0, 140)
  }
  return { name, desc: desc || `${name} skill`, cat: 'Development' }
}

export class SettingsStore {
  private settingsFile: string
  private permissionsFile: string
  private cacheDir: string
  private backupDir: string

  constructor(private config: DaemonConfig) {
    this.settingsFile = path.join(this.config.dataDir, 'settings.json')
    this.permissionsFile = path.join(this.config.dataDir, 'permissions.json')
    this.cacheDir = path.join(this.config.dataDir, 'cache')
    this.backupDir = path.join(this.config.dataDir, 'backups')
  }

  public getSettings(): AppSettings {
    const defaults = defaultSettings(this.config)
    if (!fs.existsSync(this.settingsFile)) return defaults
    try {
      const parsed = JSON.parse(fs.readFileSync(this.settingsFile, 'utf-8')) as Partial<AppSettings>
      return {
        ...defaults,
        ...parsed,
        roleModels: { ...defaults.roleModels, ...(parsed.roleModels || {}) },
        agentDefaults: { ...defaults.agentDefaults, ...(parsed.agentDefaults || {}) },
        mcpDefaults: { ...defaults.mcpDefaults, ...(parsed.mcpDefaults || {}) },
        skillsDefaults: { ...defaults.skillsDefaults, ...(parsed.skillsDefaults || {}) },
        notifications: { ...defaults.notifications, ...(parsed.notifications || {}) },
        backup: { ...defaults.backup, ...(parsed.backup || {}) },
      }
    } catch {
      return defaults
    }
  }

  public updateSettings(patch: Record<string, unknown>): AppSettings {
    const cur = this.getSettings()
    const next: AppSettings = {
      ...cur,
      ...(typeof patch.workspaceName === 'string' ? { workspaceName: patch.workspaceName } : {}),
      ...(typeof patch.language === 'string' ? { language: patch.language } : {}),
      ...(typeof patch.restoreLastSession === 'boolean' ? { restoreLastSession: patch.restoreLastSession } : {}),
      ...(typeof patch.sendCrashReports === 'boolean' ? { sendCrashReports: patch.sendCrashReports } : {}),
      ...(patch.theme === 'dark' || patch.theme === 'light' || patch.theme === 'system'
        ? { theme: patch.theme }
        : {}),
      ...(patch.density === 'comfortable' || patch.density === 'compact' ? { density: patch.density } : {}),
      ...(typeof patch.sidebarCollapsed === 'boolean' ? { sidebarCollapsed: patch.sidebarCollapsed } : {}),
      ...(typeof patch.showTokenWidget === 'boolean' ? { showTokenWidget: patch.showTokenWidget } : {}),
      ...(typeof patch.reduceMotion === 'boolean' ? { reduceMotion: patch.reduceMotion } : {}),
      ...(typeof patch.ollamaBaseUrl === 'string' && patch.ollamaBaseUrl.trim()
        ? { ollamaBaseUrl: patch.ollamaBaseUrl.trim().replace(/\/$/, '') }
        : {}),
      ...(typeof patch.openAiBaseUrl === 'string'
        ? { openAiBaseUrl: patch.openAiBaseUrl.trim() ? patch.openAiBaseUrl.trim().replace(/\/$/, '') : undefined }
        : {}),
      modelAllowlist: Array.isArray(patch.modelAllowlist)
        ? patch.modelAllowlist.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : cur.modelAllowlist,
      roleModels:
        patch.roleModels && typeof patch.roleModels === 'object'
          ? { ...cur.roleModels, ...(patch.roleModels as Partial<AppSettings['roleModels']>) }
          : cur.roleModels,
      agentDefaults:
        patch.agentDefaults && typeof patch.agentDefaults === 'object'
          ? { ...cur.agentDefaults, ...(patch.agentDefaults as Partial<AppSettings['agentDefaults']>) }
          : cur.agentDefaults,
      mcpDefaults:
        patch.mcpDefaults && typeof patch.mcpDefaults === 'object'
          ? { ...cur.mcpDefaults, ...(patch.mcpDefaults as Partial<AppSettings['mcpDefaults']>) }
          : cur.mcpDefaults,
      skillsDefaults:
        patch.skillsDefaults && typeof patch.skillsDefaults === 'object'
          ? { ...cur.skillsDefaults, ...(patch.skillsDefaults as Partial<AppSettings['skillsDefaults']>) }
          : cur.skillsDefaults,
      notifications:
        patch.notifications && typeof patch.notifications === 'object'
          ? { ...cur.notifications, ...(patch.notifications as Partial<AppSettings['notifications']>) }
          : cur.notifications,
      backup:
        patch.backup && typeof patch.backup === 'object'
          ? { ...cur.backup, ...(patch.backup as Partial<AppSettings['backup']>) }
          : cur.backup,
    }
    fs.writeFileSync(this.settingsFile, JSON.stringify(next, null, 2), 'utf-8')
    return next
  }

  public getPermissionsPolicy(): PermissionsPolicy {
    const defaults: PermissionsPolicy = { permMode: 'Ask every time', matrices: {} }
    if (!fs.existsSync(this.permissionsFile)) return defaults
    try {
      const parsed = JSON.parse(fs.readFileSync(this.permissionsFile, 'utf-8')) as Partial<PermissionsPolicy>
      const validMode: PermMode =
        parsed.permMode === 'Ask every time' ||
        parsed.permMode === 'Allow approved' ||
        parsed.permMode === 'Restricted' ||
        parsed.permMode === 'Custom'
          ? parsed.permMode
          : 'Ask every time'
      const matrices: Record<string, CategoryMatrix> = {}
      if (parsed.matrices && typeof parsed.matrices === 'object') {
        for (const [pid, m] of Object.entries(parsed.matrices)) {
          matrices[pid] = sanitizeMatrix(m)
        }
      }
      return { permMode: validMode, matrices }
    } catch {
      return defaults
    }
  }

  public updatePermissionsPolicy(patch: {
    permMode?: PermMode
    projectId?: string
    matrix?: Partial<Record<string, unknown>>
  }): PermissionsPolicy {
    const cur = this.getPermissionsPolicy()
    const next: PermissionsPolicy = {
      permMode:
        patch.permMode === 'Ask every time' ||
        patch.permMode === 'Allow approved' ||
        patch.permMode === 'Restricted' ||
        patch.permMode === 'Custom'
          ? patch.permMode
          : cur.permMode,
      matrices: { ...cur.matrices },
    }
    if (patch.projectId && patch.matrix) {
      next.matrices[patch.projectId] = sanitizeMatrix({
        ...(cur.matrices[patch.projectId] ?? PRESET_MATRICES['Ask every time']),
        ...patch.matrix,
      })
    }
    fs.writeFileSync(this.permissionsFile, JSON.stringify(next, null, 2), 'utf-8')
    return next
  }

  public getEffectiveMatrix(projectId: string, overridePermMode?: PermMode): CategoryMatrix {
    const policy = this.getPermissionsPolicy()
    const mode = overridePermMode || policy.permMode
    if (mode !== 'Custom') {
      return { ...PRESET_MATRICES[mode] }
    }
    return policy.matrices[projectId]
      ? sanitizeMatrix(policy.matrices[projectId])
      : { ...PRESET_MATRICES['Ask every time'] }
  }

  public resolveToolCategory(server: string, tool: string, args: Record<string, unknown>): ResourceCategory {
    const raw = `${server} ${tool} ${JSON.stringify(args)}`.toLowerCase()
    if (/(rm\s+-rf|drop\s+|reset\s+--hard|force|--force|kill|delete_project)/.test(raw)) {
      return 'destructive'
    }
    if (/(deploy|migrate|execute_approved_action|kubectl|helm)/.test(raw)) {
      return 'deployment'
    }
    if (server === 'workspace') {
      if (tool === 'list_files' || tool === 'read_file') return 'file_read'
      if (tool === 'write_file') return 'file_write'
      if (tool === 'run_command') {
        const cmd = String(args.command || '').trim().toLowerCase()
        if (cmd.startsWith('git ')) return 'git'
        return 'terminal'
      }
    }
    if (server === 'agent-workspace') {
      if (tool === 'propose_action_plan' || tool === 'record_user_approval') return 'deployment'
      if (tool === 'save_project_memory' || tool === 'propose_memory' || tool === 'promote_pending_memory') {
        return 'file_write'
      }
      if (tool.includes('server')) return 'mcp'
      return 'file_read'
    }
    if (/github|git/.test(server)) return 'git'
    if (/postgres|mysql|sqlite|db/.test(server)) return 'database'
    if (/browser|playwright|puppeteer/.test(server)) return 'browser'
    if (/fetch|http/.test(server) && tool.includes('fetch')) return 'network'
    return 'mcp'
  }

  public getStorageStats(projects: ProjectSummary[]): StorageStats {
    const sessionsDir = path.join(this.config.dataDir, 'sessions')
    const auditDir = path.join(this.config.dataDir, 'audit')
    const memoryRoot =
      process.env.WORKBENCH_MEMORY_DIR || path.join(os.homedir(), '.local', 'share', 'agent-memory')
    const cacheBytes = dirByteSize(this.cacheDir)
    const backupsBytes = dirByteSize(this.backupDir)

    const projectMemBytes = projects.reduce((sum, p) => {
      return sum + dirByteSize(path.join(memoryRoot, p.profile, p.id))
    }, 0)

    const items = [
      { label: 'Sessions & transcripts', bytes: dirByteSize(sessionsDir), path: toDisplay(sessionsDir) },
      { label: 'Audit logs', bytes: dirByteSize(auditDir), path: toDisplay(auditDir) },
      { label: 'Scoped FTS5 memory', bytes: projectMemBytes, path: toDisplay(memoryRoot) },
      { label: 'Backups', bytes: backupsBytes, path: toDisplay(this.backupDir) },
      { label: 'Caches', bytes: cacheBytes, path: toDisplay(this.cacheDir) },
    ]
    return {
      dataDir: toDisplay(this.config.dataDir),
      backupDir: toDisplay(this.backupDir),
      items,
      totalBytes: items.reduce((a, b) => a + b.bytes, 0),
      clearableCacheBytes: cacheBytes,
    }
  }

  public clearCaches(): { freedBytes: number } {
    const before = dirByteSize(this.cacheDir)
    if (fs.existsSync(this.cacheDir)) {
      fs.rmSync(this.cacheDir, { recursive: true, force: true })
    }
    fs.mkdirSync(this.cacheDir, { recursive: true })
    return { freedBytes: before }
  }

  public createBackup(): { file: string; path: string; createdAt: string } {
    fs.mkdirSync(this.backupDir, { recursive: true })
    const createdAt = new Date().toISOString()
    const stamp = createdAt.replace(/[:.]/g, '-')
    const name = `aidly-backup-${stamp}.json`
    const filePath = path.join(this.backupDir, name)

    const mcpServersFile = path.join(this.config.dataDir, 'mcp-servers.json')
    const mcpServers = fs.existsSync(mcpServersFile)
      ? JSON.parse(fs.readFileSync(mcpServersFile, 'utf-8'))
      : []

    // Credentials are never written into backup archives.
    const snapshot = {
      version: 1,
      createdAt,
      settings: this.getSettings(),
      permissions: this.getPermissionsPolicy(),
      mcpServers,
      credentials: 'excluded',
    }
    fs.writeFileSync(filePath, JSON.stringify(snapshot, null, 2), 'utf-8')
    return { file: name, path: toDisplay(filePath), createdAt }
  }

  public listSkills(activeProject?: ProjectSummary | null): SkillItem[] {
    const out: SkillItem[] = []
    const scanRoot = (baseDir: string, scope: 'global' | 'project', projectName?: string) => {
      if (!fs.existsSync(baseDir)) return
      let dirs: fs.Dirent[]
      try {
        dirs = fs.readdirSync(baseDir, { withFileTypes: true })
      } catch {
        return
      }
      for (const d of dirs) {
        if (!d.isDirectory()) continue
        const skillMd = path.join(baseDir, d.name, 'SKILL.md')
        if (!fs.existsSync(skillMd)) continue
        try {
          const body = fs.readFileSync(skillMd, 'utf-8')
          const meta = parseSkillMd(body, d.name)
          out.push({
            id: `${scope}:${d.name}`,
            name: meta.name,
            cat: meta.cat,
            desc: meta.desc,
            scope,
            project: projectName,
            path: toDisplay(skillMd),
            body,
            enabled: true,
          })
        } catch {
          // Ignore unreadable skill file
        }
      }
    }

    scanRoot(path.join(this.config.workbenchRoot, 'skills'), 'global')
    if (activeProject) {
      scanRoot(path.join(activeProject.rootPath, '.agent', 'skills'), 'project', activeProject.name)
    }
    return out
  }

  public saveSkill(
    activeProject: ProjectSummary | null,
    payload: { name: string; body: string; scope?: 'global' | 'project' }
  ): SkillItem[] {
    const slugName = payload.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
    if (!slugName) throw new Error('Skill name is required')
    const scope = payload.scope === 'project' && activeProject ? 'project' : 'global'
    const baseDir =
      scope === 'project' && activeProject
        ? path.join(activeProject.rootPath, '.agent', 'skills')
        : path.join(this.config.workbenchRoot, 'skills')
    const targetDir = path.join(baseDir, slugName)
    fs.mkdirSync(targetDir, { recursive: true })
    fs.writeFileSync(path.join(targetDir, 'SKILL.md'), payload.body, 'utf-8')
    return this.listSkills(activeProject)
  }
}
