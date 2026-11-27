import * as fs from 'node:fs'
import * as path from 'node:path'
import type { DaemonConfig } from './config.js'
import type { AuditEntry, ChatSession, ProjectSummary } from './types.js'

function slug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export class SessionStore {
  constructor(private config: DaemonConfig) {}

  private sessionsDir(profile: 'office' | 'personal', projectId: string): string {
    const dir = path.join(this.config.dataDir, 'sessions', slug(profile), slug(projectId))
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }

  private auditFile(profile: 'office' | 'personal', projectId: string): string {
    const dir = path.join(this.config.dataDir, 'audit', slug(profile))
    fs.mkdirSync(dir, { recursive: true })
    return path.join(dir, `${slug(projectId)}.json`)
  }

  public listSessions(project: ProjectSummary): ChatSession[] {
    const dir = this.sessionsDir(project.profile, project.id)
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
    const sessions: ChatSession[] = []
    for (const f of files) {
      try {
        sessions.push(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')) as ChatSession)
      } catch {
        // Ignore corrupt file
      }
    }
    return sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  public getSession(project: ProjectSummary, sessionId: string): ChatSession | null {
    const safeId = slug(sessionId)
    if (!safeId) return null
    const file = path.join(this.sessionsDir(project.profile, project.id), `${safeId}.json`)
    if (!fs.existsSync(file)) return null
    try {
      return JSON.parse(fs.readFileSync(file, 'utf-8')) as ChatSession
    } catch {
      return null
    }
  }

  public createSession(project: ProjectSummary, modelId: string, title = 'New session'): ChatSession {
    const existing = this.listSessions(project)
    const nextNum = existing.length + 1
    const id = `SES-${String(nextNum).padStart(4, '0')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const now = new Date().toISOString()

    const session: ChatSession = {
      id,
      title,
      projectId: project.id,
      projectRoot: project.rootPath,
      profile: project.profile,
      modelId,
      execState: 'idle',
      createdAt: now,
      updatedAt: now,
      messages: [],
      usage: {
        input: 0,
        output: 0,
        cached: 0,
        reasoning: 0,
        context: 0,
        children: 0,
        lifetime: existing[0]?.usage.lifetime ?? 0,
      },
      contextParts: [],
      activity: [],
      files: [],
      summaryTree: [],
      compactions: [],
      sessionApprovedTools: [],
      pendingExecutions: {},
    }

    this.saveSession(project, session)
    return session
  }

  public ensureActiveSession(project: ProjectSummary, modelId: string): ChatSession {
    const existing = this.listSessions(project)
    if (existing.length > 0) return existing[0]
    return this.createSession(project, modelId, `${project.name} workspace session`)
  }

  public saveSession(project: ProjectSummary, session: ChatSession): ChatSession {
    session.updatedAt = new Date().toISOString()
    const safeId = slug(session.id)
    const file = path.join(this.sessionsDir(project.profile, project.id), `${safeId}.json`)
    fs.writeFileSync(file, JSON.stringify(session, null, 2), 'utf-8')
    return session
  }

  public deleteSession(project: ProjectSummary, sessionId: string): boolean {
    const safeId = slug(sessionId)
    const file = path.join(this.sessionsDir(project.profile, project.id), `${safeId}.json`)
    if (!fs.existsSync(file)) return false
    fs.unlinkSync(file)
    return true
  }

  public listAudit(project: ProjectSummary): AuditEntry[] {
    const file = this.auditFile(project.profile, project.id)
    if (!fs.existsSync(file)) return []
    try {
      return JSON.parse(fs.readFileSync(file, 'utf-8')) as AuditEntry[]
    } catch {
      return []
    }
  }

  public appendAudit(project: ProjectSummary, entry: Omit<AuditEntry, 'id' | 'at' | 'projectId'>): AuditEntry {
    const current = this.listAudit(project)
    const item: AuditEntry = {
      ...entry,
      id: `AUD-${Date.now().toString(36).toUpperCase()}`,
      at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      projectId: project.id,
    }
    const next = [item, ...current].slice(0, 200)
    fs.writeFileSync(this.auditFile(project.profile, project.id), JSON.stringify(next, null, 2), 'utf-8')
    return item
  }
}
