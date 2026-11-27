import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { verifyProject8Point } from '@workbench/agent-workspace-mcp/core'
import { createDaemonServer, type DaemonRuntime } from '../index.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const WORKBENCH_ROOT = path.resolve(__dirname, '..', '..', '..', '..')

function makeTempProject(opts: {
  id: string
  profile: 'personal' | 'office'
  email: string
  actualEmail?: string
  remote?: string
}): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `aidly-test-${opts.id}-`))
  execFileSync('git', ['init', '-b', 'main'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'Test Dev'], { cwd: dir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', opts.actualEmail ?? opts.email], { cwd: dir, stdio: 'ignore' })
  if (opts.remote) {
    execFileSync('git', ['remote', 'add', 'origin', opts.remote], { cwd: dir, stdio: 'ignore' })
  }

  fs.mkdirSync(path.join(dir, '.agent', 'memory'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), '# Project Rules\n- Keep changes scoped.\n', 'utf-8')
  fs.writeFileSync(path.join(dir, '.agent', 'CONTEXT.md'), '# Context\nTest project.\n', 'utf-8')
  fs.writeFileSync(path.join(dir, '.agent', 'STATUS.md'), '# Status\nActive.\n', 'utf-8')
  fs.writeFileSync(
    path.join(dir, '.agent', 'project.yaml'),
    [
      'schema_version: "1.0.0"',
      `project_id: "${opts.id}"`,
      `name: "${opts.id}"`,
      `profile: "${opts.profile}"`,
      'repository:',
      `  remote_origin: "${opts.remote || 'git@github-personal:test/repo.git'}"`,
      '  default_branch: "main"',
      `  expected_git_email: "${opts.email}"`,
      'stack:',
      '  language: "typescript"',
      'commands:',
      '  test: "npm test"',
      'memory:',
      '  local_path: ".agent/memory"',
    ].join('\n'),
    'utf-8'
  )
  return dir
}

describe('Aidly AI Daemon & Workbench Bridge', () => {
  const cleanups: Array<() => Promise<void> | void> = []

  beforeEach(() => {
    delete process.env.OPENAI_API_KEY
    delete process.env.OPENAI_BASE_URL
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.ANTHROPIC_BASE_URL
    delete process.env.GEMINI_API_KEY
  })

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop()!
      await fn()
    }
  })

  it('8-point verifier passes valid project and rejects identity/remote mismatches', () => {
    const validDir = makeTempProject({
      id: 'valid-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/valid-proj.git',
    })
    cleanups.push(() => fs.rmSync(validDir, { recursive: true, force: true }))

    const validReport = verifyProject8Point(validDir)
    expect(validReport.passed).toBe(true)
    expect(validReport.failCount).toBe(0)

    const mismatchDir = makeTempProject({
      id: 'mismatch-proj',
      profile: 'office',
      email: 'pridesys.8004@gmail.com',
      actualEmail: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:wrong/repo.git',
    })
    cleanups.push(() => fs.rmSync(mismatchDir, { recursive: true, force: true }))

    const badReport = verifyProject8Point(mismatchDir)
    expect(badReport.passed).toBe(false)
    expect(badReport.checks.find((c) => c.id === 'git_identity')?.status).toBe('fail')
    expect(badReport.checks.find((c) => c.id === 'remote_alignment')?.status).toBe('fail')
  })

  it('enforces strict path jail and secret hygiene against traversal and .env files', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-data-'))
    const projDir = makeTempProject({
      id: 'jail-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
    })
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }))
    cleanups.push(() => fs.rmSync(projDir, { recursive: true, force: true }))

    const rt: DaemonRuntime = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      ollamaBaseUrl: 'http://127.0.0.1:9',
    })
    cleanups.push(() => rt.close())

    const proj = rt.bridge.registerProject(projDir)
    expect(() => rt.bridge.readProjectFile(proj, '../outside.txt')).toThrow(/Boundary violation/)
    expect(() => rt.bridge.readProjectFile(proj, '.env')).toThrow(/secret hygiene/)
    expect(rt.bridge.readProjectFile(proj, 'AGENTS.md')).toContain('Keep changes scoped')
  })

  it('runs MCP stdio bridge, Mode gates, and Plan-First approval pause/resume over HTTP/SSE', async () => {
    let seenToolsCountInChatMode = -1
    let round = 0
    const mockOllama = http.createServer(async (req, res) => {
      if (req.url === '/api/tags') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ models: [{ name: 'test-coder:latest', details: { context_length: 128000 } }] }))
        return
      }
      if (req.url === '/api/chat') {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(Buffer.from(c))
        const body = JSON.parse(Buffer.concat(chunks).toString('utf-8'))
        const toolCount = Array.isArray(body.tools) ? body.tools.length : 0

        res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
        if (toolCount === 0) {
          seenToolsCountInChatMode = 0
          res.write(JSON.stringify({ message: { content: 'Chat mode response without tools.' }, done: false }) + '\n')
          res.write(JSON.stringify({ message: { content: '' }, done: true, prompt_eval_count: 100, eval_count: 12 }) + '\n')
          res.end()
          return
        }

        round += 1
        if (round === 1) {
          res.write(
            JSON.stringify({
              message: {
                content: 'I will create hello.txt after approval.',
                tool_calls: [
                  {
                    id: 'tc_1',
                    function: {
                      name: 'workspace__write_file',
                      arguments: { path: 'hello.txt', content: 'hello from aidly ai' },
                    },
                  },
                ],
              },
              done: true,
              prompt_eval_count: 250,
              eval_count: 35,
            }) + '\n'
          )
          res.end()
          return
        }

        res.write(JSON.stringify({ message: { content: 'Created hello.txt cleanly.' }, done: false }) + '\n')
        res.write(JSON.stringify({ message: { content: '' }, done: true, prompt_eval_count: 300, eval_count: 18 }) + '\n')
        res.end()
        return
      }
      res.writeHead(404).end()
    })

    await new Promise<void>((resolve) => mockOllama.listen(0, '127.0.0.1', resolve))
    const ollamaPort = (mockOllama.address() as { port: number }).port
    cleanups.push(
      () =>
        new Promise<void>((r) => {
          mockOllama.closeAllConnections?.()
          mockOllama.close(() => r())
        })
    )

    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-data-sse-'))
    const projDir = makeTempProject({
      id: 'sse-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/sse-proj.git',
    })
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }))
    cleanups.push(() => fs.rmSync(projDir, { recursive: true, force: true }))

    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      ollamaBaseUrl: `http://127.0.0.1:${ollamaPort}`,
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    // 1. Register & switch active project
    const regRes = await fetch(`${baseUrl}/api/workbench/projects/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projDir }),
    })
    expect(regRes.status).toBe(200)

    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'sse-proj' }),
    })

    // 2. Verify real MCP stdio client connects and returns tools
    const mcpRes = await fetch(`${baseUrl}/api/mcp/servers`)
    const mcpData = (await mcpRes.json()) as any
    const agentWorkspace = mcpData.mcpServers.find((s: any) => s.id === 'agent-workspace')
    expect(agentWorkspace.status).toBe('connected')
    expect(agentWorkspace.tools.some((t: any) => t.name === 'get_active_project')).toBe(true)

    // 3. Create chat session & verify Chat mode sends 0 tools
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId: 'ollama:test-coder:latest' }),
    })
    const { session } = (await chatRes.json()) as any

    const chatModeTurn = await fetch(`${baseUrl}/api/chats/${session.id}/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hi', mode: 'Chat', permMode: 'Ask every time' }),
    })
    await chatModeTurn.text()
    expect(seenToolsCountInChatMode).toBe(0)

    // 4. Agent mode write tool pauses at Plan-First gate
    const agentTurn = await fetch(`${baseUrl}/api/chats/${session.id}/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Create hello.txt',
        mode: 'Agent',
        permMode: 'Ask every time',
        modelId: 'ollama:test-coder:latest',
      }),
    })
    const sseText = await agentTurn.text()
    expect(sseText).toContain('approval_required')
    expect(fs.existsSync(path.join(projDir, 'hello.txt'))).toBe(false)

    const approvalsRes = await fetch(`${baseUrl}/api/approvals`)
    const { approvals } = (await approvalsRes.json()) as any
    expect(approvals).toHaveLength(1)
    expect(approvals[0].status).toBe('PENDING_APPROVAL')

    // 5. Approving executes the jailed write and completes the turn
    const decideRes = await fetch(`${baseUrl}/api/approvals/${approvals[0].id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'once', sessionId: session.id, stream: true }),
    })
    const resumeSse = await decideRes.text()
    expect(resumeSse).toContain('Created hello.txt cleanly.')
    expect(fs.readFileSync(path.join(projDir, 'hello.txt'), 'utf-8')).toBe('hello from aidly ai')
  }, 20000)

  it('enforces X-Aidly-Token auth and Phase 2 project scaffold, identity fix, repos, and instructions', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-p2-data-'))
    const workspaceBase = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-p2-proj-'))
    const newProjDir = path.join(workspaceBase, 'demo-personal-app')
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }))
    cleanups.push(() => fs.rmSync(workspaceBase, { recursive: true, force: true }))

    const token = 'secret-desktop-token-123'
    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      authToken: token,
      ollamaBaseUrl: 'http://127.0.0.1:9',
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    // 1. Unauthenticated /api/* requests must fail with 401
    const unauth = await fetch(`${baseUrl}/api/health`)
    expect(unauth.status).toBe(401)

    const headers = { 'Content-Type': 'application/json', 'X-Aidly-Token': token }
    const authed = await fetch(`${baseUrl}/api/health`, { headers })
    expect(authed.status).toBe(200)

    // 2. Scaffold isolated project
    const createRes = await fetch(`${baseUrl}/api/workbench/projects/create`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        profile: 'personal',
        name: 'demo-personal-app',
        dir: newProjDir,
        expectedEmail: 'asibulhasan23@gmail.com',
      }),
    })
    expect(createRes.status).toBe(201)
    const created = (await createRes.json()) as any
    expect(created.project.id).toBe('demo-personal-app')
    expect(created.project.verification.passed).toBe(true)

    // 3. Break Git email -> verify fails -> fix-identity restores 8-point pass
    execFileSync('git', ['config', 'user.email', 'wrong@office.local'], { cwd: newProjDir, stdio: 'ignore' })
    const brokenRes = await fetch(`${baseUrl}/api/workbench/verify`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ projectId: 'demo-personal-app' }),
    })
    const broken = (await brokenRes.json()) as any
    expect(broken.project.verification.passed).toBe(false)

    const fixRes = await fetch(`${baseUrl}/api/workbench/projects/demo-personal-app/fix-identity`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    })
    const fixed = (await fixRes.json()) as any
    expect(fixed.project.verification.passed).toBe(true)

    // 4. Switch active project, check repos, and update AGENTS.md via instructions endpoint
    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ projectId: 'demo-personal-app' }),
    })

    const reposRes = await fetch(`${baseUrl}/api/workbench/repos`, { headers })
    const reposData = (await reposRes.json()) as any
    expect(reposData.repos.some((r: any) => r.projectId === 'demo-personal-app')).toBe(true)

    const putRes = await fetch(`${baseUrl}/api/workbench/instructions`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({ layerId: 'project', body: '# Demo Rules\n- Always run tests.\n' }),
    })
    expect(putRes.status).toBe(200)
    expect(fs.readFileSync(path.join(newProjDir, 'AGENTS.md'), 'utf-8')).toContain('Always run tests.')
  }, 35000)

  it('supports Phase 3 FTS5 project memory, pending proposal promotion, pin/delete, and session compaction', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-p3-data-'))
    const memDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-p3-mem-'))
    const projDir = makeTempProject({
      id: 'mem-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/mem-proj.git',
    })
    process.env.WORKBENCH_MEMORY_DIR = memDir
    cleanups.push(() => {
      delete process.env.WORKBENCH_MEMORY_DIR
      fs.rmSync(dataDir, { recursive: true, force: true })
      fs.rmSync(memDir, { recursive: true, force: true })
      fs.rmSync(projDir, { recursive: true, force: true })
    })

    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      ollamaBaseUrl: 'http://127.0.0.1:9',
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    await fetch(`${baseUrl}/api/workbench/projects/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projDir }),
    })
    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'mem-proj' }),
    })

    // 1. Save atomic memory + FTS5 search + pin + delete
    const addRes = await fetch(`${baseUrl}/api/workbench/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'decision',
        information: 'Use PostgreSQL advisory locks for nightly expiry sweeps.',
        source: 'Phase 3 test',
      }),
    })
    expect(addRes.status).toBe(201)
    const addedData = (await addRes.json()) as any
    expect(addedData.memory.entries).toHaveLength(1)
    const entryId = addedData.memory.entries[0].id

    const searchRes = await fetch(`${baseUrl}/api/workbench/memory?q=advisory`)
    const searchData = (await searchRes.json()) as any
    expect(searchData.entries).toHaveLength(1)

    const pinRes = await fetch(`${baseUrl}/api/workbench/memory/${entryId}/pin`, { method: 'POST' })
    const pinData = (await pinRes.json()) as any
    expect(pinData.pinned).toBe(true)

    // 2. Pending proposal queue + promotion
    const propRes = await fetch(`${baseUrl}/api/workbench/memory/propose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 'zero-db-defaults',
        category: 'coding',
        title: 'Zero DB Defaults',
        information: 'Never use DEFAULT values on table columns.',
        source: 'AGENTS.md',
      }),
    })
    expect(propRes.status).toBe(201)
    expect(((await propRes.json()) as any).memory.pendingProposals).toHaveLength(1)

    const promRes = await fetch(`${baseUrl}/api/workbench/memory/promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: ['zero-db-defaults'] }),
    })
    const promData = (await promRes.json()) as any
    expect(promData.promoted).toContain('zero-db-defaults')
    expect(promData.memory.pendingProposals).toHaveLength(0)

    const delRes = await fetch(`${baseUrl}/api/workbench/memory/${entryId}`, { method: 'DELETE' })
    expect(delRes.status).toBe(200)

    // 3. Session compaction builds L3->L1->msg summary tree
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Compaction test' }),
    })
    const { session } = (await chatRes.json()) as any
    const projSummary = rt.bridge.getActiveProject()
    session.messages = [
      { id: 'u1', kind: 'user', text: 'First prompt about ledger', createdAt: new Date().toISOString() },
      { id: 'a1', kind: 'assistant', model: 'GPT-5', text: 'First answer', createdAt: new Date().toISOString() },
      { id: 'u2', kind: 'user', text: 'Second prompt about tests', createdAt: new Date().toISOString() },
      { id: 'a2', kind: 'assistant', model: 'GPT-5', text: 'Second answer', createdAt: new Date().toISOString() },
      { id: 'u3', kind: 'user', text: 'Latest prompt', createdAt: new Date().toISOString() },
      { id: 'a3', kind: 'assistant', model: 'GPT-5', text: 'Latest answer', createdAt: new Date().toISOString() },
    ]
    rt.sessions.saveSession(projSummary, session)

    const compRes = await fetch(`${baseUrl}/api/chats/${session.id}/compact`, { method: 'POST' })
    const compData = (await compRes.json()) as any
    expect(compData.session.summaryTree).toHaveLength(1)
    expect(compData.session.compactions).toHaveLength(1)
    expect(compData.session.messages[0].kind).toBe('compaction')
  }, 35000)

  it('Phase 4 APIs enforce permission policy lock, settings/storage/backup, custom MCP lifecycle, and project skills', async () => {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-data-p4-'))
    const projDir = makeTempProject({
      id: 'p4-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/p4-proj.git',
    })
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }))
    cleanups.push(() => fs.rmSync(projDir, { recursive: true, force: true }))

    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      ollamaBaseUrl: 'http://127.0.0.1:9',
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    await fetch(`${baseUrl}/api/workbench/projects/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projDir }),
    })
    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'p4-proj' }),
    })

    // 1. Permission Policy safety lock coerces destructive/deployment 'allow' -> 'ask' & blocks denied writes
    const permPutRes = await fetch(`${baseUrl}/api/workbench/permissions`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        permMode: 'Custom',
        projectId: 'p4-proj',
        matrix: {
          file_read: 'allow',
          file_write: 'deny',
          destructive: 'allow',
          deployment: 'allow',
        },
      }),
    })
    expect(permPutRes.status).toBe(200)
    const permPutData = (await permPutRes.json()) as any
    expect(permPutData.permissions.permMode).toBe('Custom')
    expect(permPutData.permissions.matrices['p4-proj'].destructive).toBe('ask')
    expect(permPutData.permissions.matrices['p4-proj'].deployment).toBe('ask')
    expect(permPutData.permissions.matrices['p4-proj'].file_write).toBe('deny')

    const deniedWriteRes = await fetch(`${baseUrl}/api/mcp/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        server: 'workspace',
        tool: 'write_file',
        args: { path: 'blocked.txt', content: 'nope' },
        permMode: 'Custom',
      }),
    })
    const deniedWriteSse = await deniedWriteRes.text()
    expect(deniedWriteSse).toContain("Permission policy denies 'file_write' operations")
    expect(fs.existsSync(path.join(projDir, 'blocked.txt'))).toBe(false)

    // 2. Settings persistence, real storage telemetry, cache clearing, and credential-free backup
    const setPutRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        workspaceName: 'Phase 4 Lab',
        roleModels: { chat: 'gpt-5', agent: 'claude-sonnet' },
      }),
    })
    expect(setPutRes.status).toBe(200)
    const setPutData = (await setPutRes.json()) as any
    expect(setPutData.settings.workspaceName).toBe('Phase 4 Lab')
    expect(setPutData.settings.roleModels.agent).toBe('claude-sonnet')

    fs.mkdirSync(path.join(dataDir, 'cache'), { recursive: true })
    fs.writeFileSync(path.join(dataDir, 'cache', 'stale.tmp'), 'cached-bytes-0123456789', 'utf-8')
    const storRes = await fetch(`${baseUrl}/api/workbench/storage`)
    const storData = (await storRes.json()) as any
    expect(storData.storage.clearableCacheBytes).toBeGreaterThan(0)

    const clearRes = await fetch(`${baseUrl}/api/settings/clear-cache`, { method: 'POST' })
    const clearData = (await clearRes.json()) as any
    expect(clearData.freedBytes).toBeGreaterThan(0)
    expect(clearData.storage.clearableCacheBytes).toBe(0)

    const backupRes = await fetch(`${baseUrl}/api/settings/backup`, { method: 'POST' })
    const backupData = (await backupRes.json()) as any
    expect(backupData.file).toMatch(/^aidly-backup-.*\.json$/)
    const backupJson = JSON.parse(fs.readFileSync(path.join(dataDir, 'backups', backupData.file), 'utf-8'))
    expect(backupJson.credentials).toBe('excluded')
    expect(backupJson.settings.workspaceName).toBe('Phase 4 Lab')

    // 3. Provider key save + delete lifecycle (never leaks key, isolated offline endpoint)
    const prevOaiBase = process.env.OPENAI_BASE_URL
    process.env.OPENAI_BASE_URL = 'http://127.0.0.1:9'
    cleanups.push(() => {
      if (prevOaiBase === undefined) delete process.env.OPENAI_BASE_URL
      else process.env.OPENAI_BASE_URL = prevOaiBase
    })
    const saveKeyRes = await fetch(`${baseUrl}/api/providers/openai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'sk-test-1234567890abcd' }),
    })
    expect(saveKeyRes.status).toBe(200)
    const savedProv = ((await saveKeyRes.json()) as any).providers.find((p: any) => p.id === 'openai')
    expect(savedProv.keyHint).toBe('abcd')
    expect(savedProv.status).toBe('ready')

    const delKeyRes = await fetch(`${baseUrl}/api/providers/openai/key`, { method: 'DELETE' })
    expect(delKeyRes.status).toBe(200)
    const clearedProv = ((await delKeyRes.json()) as any).providers.find((p: any) => p.id === 'openai')
    expect(clearedProv.keyHint).toBeNull()
    expect(clearedProv.status).toBe('not_configured')

    // 4. Custom stdio MCP server test -> add -> disable tool -> block call -> remove
    const mcpEntry = path.join(WORKBENCH_ROOT, 'mcp', 'dist', 'index.js')
    const testMcpRes = await fetch(`${baseUrl}/api/mcp/servers/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Custom Studio MCP',
        transport: 'stdio',
        command: `"${process.execPath}"`,
        args: [mcpEntry],
        env: { SAMPLE_SECRET: 'super-secret-token' },
      }),
    })
    const testMcpData = (await testMcpRes.json()) as any
    expect(testMcpData.ok).toBe(true)
    expect(testMcpData.tools.some((t: any) => t.name === 'get_active_project')).toBe(true)

    const addMcpRes = await fetch(`${baseUrl}/api/mcp/servers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Custom Studio MCP',
        transport: 'stdio',
        command: `"${process.execPath}"`,
        args: [mcpEntry],
        env: { SAMPLE_SECRET: 'super-secret-token' },
      }),
    })
    expect(addMcpRes.status).toBe(201)
    const addMcpData = (await addMcpRes.json()) as any
    const customSrv = addMcpData.mcpServers.find((s: any) => s.id === 'custom-studio-mcp')
    expect(customSrv).toBeTruthy()
    expect(customSrv.status).toBe('connected')
    expect(customSrv.envKeys).toEqual(['SAMPLE_SECRET'])

    const disableToolRes = await fetch(
      `${baseUrl}/api/mcp/servers/custom-studio-mcp/tools/get_active_project`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: false }),
      }
    )
    expect(disableToolRes.status).toBe(200)

    const blockedToolRes = await fetch(`${baseUrl}/api/mcp/call`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        server: 'custom-studio-mcp',
        tool: 'get_active_project',
        args: {},
        permMode: 'Ask every time',
      }),
    })
    const blockedToolSse = await blockedToolRes.text()
    expect(blockedToolSse).toContain('disabled in MCP Center')

    const remMcpRes = await fetch(`${baseUrl}/api/mcp/servers/custom-studio-mcp`, { method: 'DELETE' })
    expect(remMcpRes.status).toBe(200)
    const remMcpData = (await remMcpRes.json()) as any
    expect(remMcpData.mcpServers.some((s: any) => s.id === 'custom-studio-mcp')).toBe(false)

    // 5. Project-scoped Skill save & list
    const saveSkillRes = await fetch(`${baseUrl}/api/workbench/skills`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'phase4-check',
        scope: 'project',
        body: '---\nname: phase4-check\ndescription: Verify Phase 4 workflow.\n---\n\n# phase4-check\n\n### When to use\n- Testing\n',
      }),
    })
    expect(saveSkillRes.status).toBe(201)
    const skillsData = (await saveSkillRes.json()) as any
    expect(skillsData.skills.some((k: any) => k.id === 'project:phase4-check')).toBe(true)
    expect(fs.existsSync(path.join(projDir, '.agent', 'skills', 'phase4-check', 'SKILL.md'))).toBe(true)
  }, 35000)

  it('fetches free-tier Gemini models dynamically and runs Agent turns with sanitized MCP schemas', async () => {
    let seenDeclIssues = 0
    let turnRound = 0
    let flash503Injected = false
    const mockGoogle = http.createServer(async (req, res) => {
      const chunks: Buffer[] = []
      for await (const c of req) chunks.push(c as Buffer)
      const bodyStr = Buffer.concat(chunks).toString('utf-8')
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')

      if (req.method === 'GET' && reqUrl.pathname === '/v1beta/models') {
        expect(reqUrl.searchParams.get('key')).toBe('AIza-test-free-key-9876')
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            models: [
              {
                name: 'models/text-embedding-004',
                displayName: 'Embedding 004',
                supportedGenerationMethods: ['embedContent'],
              },
              {
                name: 'models/gemini-2.5-pro',
                displayName: 'Gemini 2.5 Pro',
                inputTokenLimit: 1_048_576,
                supportedGenerationMethods: ['generateContent'],
                thinking: true,
              },
              {
                name: 'models/gemini-2.5-flash',
                displayName: 'Gemini 2.5 Flash',
                inputTokenLimit: 1_048_576,
                supportedGenerationMethods: ['generateContent'],
                thinking: true,
              },
              {
                name: 'models/gemini-2.5-flash-preview-05-20',
                displayName: 'Gemini 2.5 Flash Preview 05-20',
                inputTokenLimit: 1_048_576,
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash-image-preview',
                displayName: 'Gemini 2.5 Flash Image Preview',
                inputTokenLimit: 1_048_576,
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash-lite',
                displayName: 'Gemini 2.5 Flash-Lite',
                inputTokenLimit: 1_048_576,
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          })
        )
        return
      }

      if (req.method === 'POST' && reqUrl.pathname.startsWith('/v1beta/models/gemini-2.5-pro:')) {
        res.writeHead(429, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0' } }))
        return
      }

      if (req.method === 'POST' && reqUrl.pathname.includes(':generateContent') && !reqUrl.pathname.includes('streamGenerateContent')) {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '1' }] } }] }))
        return
      }

      if (req.method === 'POST' && reqUrl.pathname === '/v1beta/models/gemini-2.5-flash:streamGenerateContent') {
        const allowedKeys = new Set(['type', 'description', 'format', 'enum', 'properties', 'required', 'items', 'minItems', 'maxItems', 'nullable'])
        const checkSchema = (node: any) => {
          if (!node || typeof node !== 'object') return
          for (const k of Object.keys(node)) {
            if (!allowedKeys.has(k)) seenDeclIssues += 1
          }
          if (node.type === 'object' && (!node.properties || Object.keys(node.properties).length === 0)) {
            seenDeclIssues += 1
          }
          if (node.properties) {
            for (const v of Object.values(node.properties)) checkSchema(v)
          }
          if (node.items) checkSchema(node.items)
        }
        const parsed = JSON.parse(bodyStr) as {
          tools?: Array<{ functionDeclarations?: Array<{ name: string; parameters?: Record<string, unknown> }> }>
        }
        for (const decl of parsed.tools?.[0]?.functionDeclarations || []) {
          if (decl.parameters) checkSchema(decl.parameters)
        }
        if (!flash503Injected) {
          flash503Injected = true
          res.writeHead(503, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: { message: 'This model is currently experiencing high demand.' } }))
          return
        }
        turnRound += 1
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
        if (turnRound === 1) {
          res.write(
            `data: ${JSON.stringify({
              candidates: [
                {
                  content: {
                    role: 'model',
                    parts: [
                      {
                        functionCall: { name: 'workspace__list_files', args: { limit: 10 } },
                        thoughtSignature: 'sig-abc',
                      },
                    ],
                  },
                },
              ],
              usageMetadata: { promptTokenCount: 30, candidatesTokenCount: 12 },
            })}\n\n`
          )
        } else {
          res.write(
            `data: ${JSON.stringify({
              candidates: [
                {
                  content: { role: 'model', parts: [{ text: 'Listed repository files using Gemini 2.5 Flash.' }] },
                },
              ],
              usageMetadata: { promptTokenCount: 45, candidatesTokenCount: 15 },
            })}\n\n`
          )
        }
        res.end()
        return
      }
      if (req.method === 'POST' && reqUrl.pathname.startsWith('/v1beta/models/gemini-2.5-pro:')) {
        res.writeHead(429, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: { message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 0' } }))
        return
      }
      res.writeHead(404).end()
    })

    await new Promise<void>((resolve) => mockGoogle.listen(0, '127.0.0.1', resolve))
    const gPort = (mockGoogle.address() as { port: number }).port
    const prevGoogleBase = process.env.GOOGLE_BASE_URL
    const prevRetryBase = process.env.AIDLY_RETRY_BASE_MS
    process.env.GOOGLE_BASE_URL = `http://127.0.0.1:${gPort}`
    process.env.AIDLY_RETRY_BASE_MS = '10'
    cleanups.push(() => {
      if (prevGoogleBase === undefined) delete process.env.GOOGLE_BASE_URL
      else process.env.GOOGLE_BASE_URL = prevGoogleBase
      if (prevRetryBase === undefined) delete process.env.AIDLY_RETRY_BASE_MS
      else process.env.AIDLY_RETRY_BASE_MS = prevRetryBase
    })
    cleanups.push(
      () =>
        new Promise<void>((r) => {
          mockGoogle.closeAllConnections?.()
          mockGoogle.close(() => r())
        })
    )

    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-data-gemini-'))
    const projDir = makeTempProject({
      id: 'gem-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/gem-proj.git',
    })
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }))
    cleanups.push(() => fs.rmSync(projDir, { recursive: true, force: true }))

    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      ollamaBaseUrl: 'http://127.0.0.1:9',
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    await fetch(`${baseUrl}/api/workbench/projects/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projDir }),
    })
    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'gem-proj' }),
    })

    const keyRes = await fetch(`${baseUrl}/api/providers/google/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'AIza-test-free-key-9876' }),
    })
    expect(keyRes.status).toBe(200)
    const keyData = (await keyRes.json()) as any
    const gProv = keyData.providers.find((p: any) => p.id === 'google')
    expect(gProv.status).toBe('ready')
    expect(gProv.models[0].modelName).toBe('gemini-2.5-flash')
    expect(gProv.models[0].inRate).toBe(0)
    expect(gProv.models.some((m: any) => m.modelName === 'gemini-2.5-flash-lite')).toBe(true)
    expect(gProv.models.some((m: any) => m.modelName === 'gemini-2.5-flash-preview-05-20')).toBe(false)
    expect(gProv.models.some((m: any) => m.modelName === 'gemini-2.5-flash-image-preview')).toBe(false)
    expect(gProv.models.some((m: any) => m.modelName === 'text-embedding-004')).toBe(false)
    expect(keyData.providers.find((p: any) => p.id === 'openai').models).toHaveLength(0)
    expect(keyData.providers.find((p: any) => p.id === 'anthropic').models).toHaveLength(0)
    expect(keyData.providers.find((p: any) => p.id === 'ollama').models).toHaveLength(0)
    expect(keyData.models.every((m: any) => m.providerId === 'google')).toBe(true)

    const testRes = await fetch(`${baseUrl}/api/providers/google/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    })
    const testData = (await testRes.json()) as any
    expect(testData.ok).toBe(true)
    expect(testData.modelCount).toBe(3)
    expect(testData.message).toContain('gemini-2.5-flash')

    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId: 'google:gemini-2.5-flash' }),
    })
    const { session } = (await chatRes.json()) as any
    const turnRes = await fetch(`${baseUrl}/api/chats/${session.id}/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'List files in project',
        mode: 'Agent',
        permMode: 'Ask every time',
        modelId: 'google:gemini-2.5-flash',
      }),
    })
    const sse = await turnRes.text()
    expect(seenDeclIssues).toBe(0)
    expect(sse).toContain('Listed repository files using Gemini 2.5 Flash.')

    // Verify Pro 429 quota error surfaces actionable billing hint and persists session.lastError
    const proChatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId: 'gemini-pro' }),
    })
    const { session: proSession } = (await proChatRes.json()) as any
    const proTurnRes = await fetch(`${baseUrl}/api/chats/${proSession.id}/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Hello',
        mode: 'Agent',
        permMode: 'Ask every time',
        modelId: 'gemini-pro',
      }),
    })
    const proSse = await proTurnRes.text()
    expect(proSse).toContain('Google Gemini HTTP 429')
    expect(proSse).toContain('Google AI Pro web subscriptions')
    const savedPro = await (await fetch(`${baseUrl}/api/chats/${proSession.id}`)).json() as any
    expect(savedPro.session.execState).toBe('failed')
    expect(savedPro.session.lastError).toContain('Google Gemini HTTP 429')
  }, 35000)

  it('dynamically discovers models for OpenAI, Anthropic, and Ollama and handles 401 key errors cleanly', async () => {
    const mockOpenAI = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/v1/models') {
        if (req.headers.authorization === 'Bearer sk-bad-key') {
          res.writeHead(401, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: { message: 'Incorrect API key provided' } }))
          return
        }
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            data: [
              { id: 'text-embedding-3-large' },
              { id: 'whisper-1' },
              { id: 'gpt-4o-mini' },
              { id: 'meta-llama/llama-3.3-70b-instruct:free' },
            ],
          })
        )
        return
      }
      res.writeHead(404).end()
    })

    let seenAnthropicAlternatingOk = false
    const mockAnthropic = http.createServer(async (req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1')
      if (req.method === 'GET' && reqUrl.pathname === '/v1/models') {
        const after = reqUrl.searchParams.get('after_id')
        res.writeHead(200, { 'Content-Type': 'application/json' })
        if (!after) {
          res.end(
            JSON.stringify({
              data: [
                {
                  id: 'claude-sonnet-4-5-20250929',
                  display_name: 'Claude Sonnet 4.5',
                  max_input_tokens: 200_000,
                },
              ],
              has_more: true,
              last_id: 'claude-sonnet-4-5-20250929',
            })
          )
        } else {
          res.end(
            JSON.stringify({
              data: [
                {
                  id: 'claude-haiku-4-5-20251001',
                  display_name: 'Claude Haiku 4.5',
                  max_input_tokens: 200_000,
                },
              ],
              has_more: false,
            })
          )
        }
        return
      }
      if (req.method === 'POST' && reqUrl.pathname === '/v1/messages') {
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf-8')) as {
          messages: Array<{ role: string }>
        }
        seenAnthropicAlternatingOk = parsed.messages.every(
          (m, i) => i === 0 || m.role !== parsed.messages[i - 1].role
        )
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
        res.write(
          `data: ${JSON.stringify({
            type: 'message_start',
            message: { usage: { input_tokens: 20, cache_read_input_tokens: 0 } },
          })}\n\n`
        )
        res.write(
          `data: ${JSON.stringify({
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'text', text: '' },
          })}\n\n`
        )
        res.write(
          `data: ${JSON.stringify({
            type: 'content_block_delta',
            index: 0,
            delta: { type: 'text_delta', text: 'Anthropic stream ok.' },
          })}\n\n`
        )
        res.write(
          `data: ${JSON.stringify({
            type: 'message_delta',
            usage: { output_tokens: 4 },
          })}\n\n`
        )
        res.end()
        return
      }
      res.writeHead(404).end()
    })

    const mockOllama = http.createServer((req, res) => {
      if (req.method === 'GET' && req.url === '/api/tags') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            models: [{ name: 'qwen3:8b', details: { context_length: 65536 } }],
          })
        )
        return
      }
      res.writeHead(404).end()
    })

    await Promise.all([
      new Promise<void>((r) => mockOpenAI.listen(0, '127.0.0.1', r)),
      new Promise<void>((r) => mockAnthropic.listen(0, '127.0.0.1', r)),
      new Promise<void>((r) => mockOllama.listen(0, '127.0.0.1', r)),
    ])
    const oaiPort = (mockOpenAI.address() as { port: number }).port
    const antPort = (mockAnthropic.address() as { port: number }).port
    const ollPort = (mockOllama.address() as { port: number }).port

    const prevOai = process.env.OPENAI_BASE_URL
    const prevAnt = process.env.ANTHROPIC_BASE_URL
    process.env.OPENAI_BASE_URL = `http://127.0.0.1:${oaiPort}/v1`
    process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${antPort}/v1`
    cleanups.push(() => {
      if (prevOai === undefined) delete process.env.OPENAI_BASE_URL
      else process.env.OPENAI_BASE_URL = prevOai
      if (prevAnt === undefined) delete process.env.ANTHROPIC_BASE_URL
      else process.env.ANTHROPIC_BASE_URL = prevAnt
    })
    for (const s of [mockOpenAI, mockAnthropic, mockOllama]) {
      cleanups.push(
        () =>
          new Promise<void>((r) => {
            s.closeAllConnections?.()
            s.close(() => r())
          })
      )
    }

    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-data-allprov-'))
    const projDir = makeTempProject({
      id: 'allprov-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/allprov-proj.git',
    })
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }))
    cleanups.push(() => fs.rmSync(projDir, { recursive: true, force: true }))

    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      ollamaBaseUrl: `http://127.0.0.1:${ollPort}`,
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    await fetch(`${baseUrl}/api/workbench/projects/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projDir }),
    })
    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'allprov-proj' }),
    })

    // Bad OpenAI key surfaces 401 error note cleanly
    const badOaiRes = await fetch(`${baseUrl}/api/providers/openai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'sk-bad-key' }),
    })
    const badOaiProv = ((await badOaiRes.json()) as any).providers.find((p: any) => p.id === 'openai')
    expect(badOaiProv.status).toBe('error')
    expect(badOaiProv.note).toContain('Incorrect API key provided')

    // Valid OpenAI key filters non-chat models & keeps :free/chat models
    const goodOaiRes = await fetch(`${baseUrl}/api/providers/openai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'sk-good-key' }),
    })
    const goodOaiData = (await goodOaiRes.json()) as any
    const oaiProv = goodOaiData.providers.find((p: any) => p.id === 'openai')
    expect(oaiProv.status).toBe('ready')
    expect(oaiProv.models.some((m: any) => m.modelName === 'meta-llama/llama-3.3-70b-instruct:free' && m.inRate === 0)).toBe(true)
    expect(oaiProv.models.some((m: any) => m.modelName === 'gpt-4o-mini')).toBe(true)
    expect(oaiProv.models.some((m: any) => m.modelName === 'text-embedding-3-large')).toBe(false)

    // Anthropic key follows pagination and lists Sonnet + Haiku
    const antRes = await fetch(`${baseUrl}/api/providers/anthropic/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'sk-ant-valid-1234' }),
    })
    const antData = (await antRes.json()) as any
    const antProv = antData.providers.find((p: any) => p.id === 'anthropic')
    expect(antProv.status).toBe('ready')
    expect(antProv.models).toHaveLength(2)
    expect(antProv.models.some((m: any) => m.modelName === 'claude-haiku-4-5-20251001')).toBe(true)

    // Ollama discovered live qwen3:8b
    const ollProv = antData.providers.find((p: any) => p.id === 'ollama')
    expect(ollProv.status).toBe('connected')
    expect(ollProv.models[0].modelName).toBe('qwen3:8b')
    expect(ollProv.models[0].caps).toContain('reasoning')

    // Anthropic turn merges consecutive user/tool messages cleanly
    const chatRes = await fetch(`${baseUrl}/api/chats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId: 'claude-sonnet' }),
    })
    const { session } = (await chatRes.json()) as any
    const projSummary = rt.bridge.getActiveProject()
    session.messages = [
      { id: 'u1', kind: 'user', text: 'First msg', createdAt: new Date().toISOString() },
      {
        id: 't1',
        kind: 'tool',
        call: { id: 'c1', server: 'workspace', tool: 'list_files', args: {}, status: 'done', perm: 'read', result: 'ok' },
        createdAt: new Date().toISOString(),
      },
    ]
    rt.sessions.saveSession(projSummary, session)
    const antTurn = await fetch(`${baseUrl}/api/chats/${session.id}/turn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'Reply now',
        mode: 'Chat',
        permMode: 'Ask every time',
        modelId: 'claude-sonnet',
      }),
    })
    const antSse = await antTurn.text()
    expect(seenAnthropicAlternatingOk).toBe(true)
    expect(antSse).toContain('Anthropic stream ok.')
  }, 35000)

  it('probes candidate models, filters unentitled 403/404 models, marks quota limited 429, and persists to cache', async () => {
    let probeRequestsCount = 0
    const mockGoogle = http.createServer((req, res) => {
      req.resume()
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      if (req.method === 'GET' && url.pathname === '/v1beta/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-2.5-flash',
                displayName: 'Gemini 2.5 Flash',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-restricted-enterprise',
                displayName: 'Gemini Enterprise Plan Only',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-pro',
                displayName: 'Gemini 2.5 Pro',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          })
        )
        return
      }

      if (req.method === 'POST' && url.pathname.includes(':generateContent')) {
        probeRequestsCount++
        if (url.pathname.includes('gemini-2.5-flash')) {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '1' }] } }] }))
          return
        }
        if (url.pathname.includes('gemini-restricted-enterprise')) {
          res.writeHead(404, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              error: {
                code: 404,
                message: 'models/gemini-restricted-enterprise is not found for this API key or plan.',
              },
            })
          )
          return
        }
        if (url.pathname.includes('gemini-2.5-pro')) {
          res.writeHead(429, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              error: {
                code: 429,
                message: 'Resource has been exhausted (check quota).',
              },
            })
          )
          return
        }
      }

      res.writeHead(404).end()
    })

    await new Promise<void>((r) => mockGoogle.listen(0, '127.0.0.1', r))
    const googlePort = (mockGoogle.address() as { port: number }).port
    const prevGoogleUrl = process.env.GOOGLE_BASE_URL
    process.env.GOOGLE_BASE_URL = `http://127.0.0.1:${googlePort}`
    cleanups.push(() => {
      if (prevGoogleUrl === undefined) delete process.env.GOOGLE_BASE_URL
      else process.env.GOOGLE_BASE_URL = prevGoogleUrl
    })
    cleanups.push(
      () =>
        new Promise<void>((r) => {
          mockGoogle.closeAllConnections?.()
          mockGoogle.close(() => r())
        })
    )

    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-data-probe-'))
    const projDir = makeTempProject({
      id: 'probe-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/probe-proj.git',
    })
    cleanups.push(() => {
      fs.rmSync(dataDir, { recursive: true, force: true })
      fs.rmSync(projDir, { recursive: true, force: true })
    })

    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
      ollamaBaseUrl: 'http://127.0.0.1:9999',
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    await fetch(`${baseUrl}/api/workbench/projects/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projDir }),
    })
    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'probe-proj' }),
    })

    // 1. Save Google API key -> triggers model fetch + 1-token probes
    const keyRes = await fetch(`${baseUrl}/api/providers/google/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'AIzaSyMockKeyForProbes' }),
    })
    const keyData = (await keyRes.json()) as any
    const googleProv = keyData.providers.find((p: any) => p.id === 'google')
    expect(googleProv.status).toBe('ready')

    // 2. Assert unentitled 404 model was filtered out!
    expect(googleProv.models.some((m: any) => m.modelName === 'gemini-restricted-enterprise')).toBe(false)

    // 3. Assert 200 model is present with available status
    const flashModel = googleProv.models.find((m: any) => m.modelName === 'gemini-2.5-flash')
    expect(flashModel).toBeDefined()
    expect(flashModel.entitlement).toBe('available')

    // 4. Assert 429 model is kept with quota_exhausted status
    const proModel = googleProv.models.find((m: any) => m.modelName === 'gemini-2.5-pro')
    expect(proModel).toBeDefined()
    expect(proModel.entitlement).toBe('quota_exhausted')

    // 5. Assert disk cache was written to model-entitlements.json
    const cacheFile = path.join(dataDir, 'model-entitlements.json')
    expect(fs.existsSync(cacheFile)).toBe(true)
    const cachedMap = JSON.parse(fs.readFileSync(cacheFile, 'utf-8'))
    expect(cachedMap.google['gemini-2.5-flash'].status).toBe('available')
    expect(cachedMap.google['gemini-restricted-enterprise'].status).toBe('unsupported_plan')
    expect(cachedMap.google['gemini-2.5-pro'].status).toBe('quota_exhausted')

    // 6. Fast instant response on subsequent read (cache hit, 0 extra probe network requests)
    const currentProbes = probeRequestsCount
    const listRes = await fetch(`${baseUrl}/api/providers`)
    const listData = (await listRes.json()) as any
    const googleAgain = listData.providers.find((p: any) => p.id === 'google')
    expect(googleAgain.models.some((m: any) => m.modelName === 'gemini-restricted-enterprise')).toBe(false)
    expect(probeRequestsCount).toBe(currentProbes)

    // 7. resolveModel prefers available model over quota_exhausted
    const resolved = await rt.providers.resolveModel()
    expect(resolved.modelName).toBe('gemini-2.5-flash')
    expect(resolved.entitlement).toBe('available')
  }, 25000)

  it('supports custom OpenAI-compatible endpoint with reasoning content streaming', async () => {
    let capturedAuth = ''
    const mockCustomEndpoint = http.createServer((req, res) => {
      capturedAuth = req.headers.authorization || ''
      if (req.method === 'GET' && req.url === '/v1/models') {
        res.writeHead(200, { 'Content-Type': 'application/json' })
        res.end(
          JSON.stringify({
            object: 'list',
            data: [
              { id: 'zai-org/glm-5.3-flash', object: 'model', created: 1700000000, owned_by: 'custom' },
              { id: 'deepseek-ai/deepseek-v4.1-flash-1017', object: 'model', created: 1700000000, owned_by: 'custom' },
            ],
          })
        )
        return
      }

      if (req.method === 'POST' && req.url === '/v1/chat/completions') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' })
        res.write(`data: ${JSON.stringify({ id: 'c1', choices: [{ delta: { reasoning_content: 'Let me think about this...' } }] })}\n\n`)
        res.write(`data: ${JSON.stringify({ id: 'c1', choices: [{ delta: { content: 'Here is the final answer.' } }] })}\n\n`)
        res.write(`data: [DONE]\n\n`)
        res.end()
        return
      }
      res.writeHead(404).end()
    })

    await new Promise<void>((r) => mockCustomEndpoint.listen(0, '127.0.0.1', r))
    const customPort = (mockCustomEndpoint.address() as { port: number }).port
    cleanups.push(
      () =>
        new Promise<void>((r) => {
          mockCustomEndpoint.closeAllConnections?.()
          mockCustomEndpoint.close(() => r())
        })
    )

    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aidly-data-custom-oai-'))
    const projDir = makeTempProject({
      id: 'custom-oai-proj',
      profile: 'personal',
      email: 'asibulhasan23@gmail.com',
      remote: 'git@github-personal:asibul/custom-oai-proj.git',
    })
    cleanups.push(() => fs.rmSync(dataDir, { recursive: true, force: true }))
    cleanups.push(() => fs.rmSync(projDir, { recursive: true, force: true }))

    const rt = createDaemonServer({
      workbenchRoot: WORKBENCH_ROOT,
      dataDir,
      port: 0,
    })
    await new Promise<void>((resolve) => rt.server.listen(0, '127.0.0.1', resolve))
    const port = (rt.server.address() as { port: number }).port
    const baseUrl = `http://127.0.0.1:${port}`
    cleanups.push(() => rt.close())

    await fetch(`${baseUrl}/api/workbench/projects/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: projDir }),
    })
    await fetch(`${baseUrl}/api/workbench/active`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: 'custom-oai-proj' }),
    })

    // Configure openAiBaseUrl in settings
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ openAiBaseUrl: `http://127.0.0.1:${customPort}/v1` }),
    })

    // Save key
    const saveRes = await fetch(`${baseUrl}/api/providers/openai/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: 'custom-token-xyz' }),
    })
    const saveData = (await saveRes.json()) as any
    const oaiProv = saveData.providers.find((p: any) => p.id === 'openai')
    expect(oaiProv.status).toBe('ready')
    expect(oaiProv.models.some((m: any) => m.modelName === 'zai-org/glm-5.3-flash')).toBe(true)
    const glm = oaiProv.models.find((m: any) => m.modelName === 'zai-org/glm-5.3-flash')
    expect(glm.caps).toContain('reasoning')

    // Test stream with reasoning_content
    const reasoningDeltas: string[] = []
    const contentDeltas: string[] = []
    const streamRes = await rt.providers.streamChat({
      model: glm,
      messages: [{ role: 'user', content: 'Hello' }],
      tools: [],
      onReasoningDelta: (chunk) => reasoningDeltas.push(chunk),
      onTextDelta: (chunk) => contentDeltas.push(chunk),
    })

    expect(capturedAuth).toBe('Bearer custom-token-xyz')
    expect(reasoningDeltas.join('')).toBe('Let me think about this...')
    expect(contentDeltas.join('')).toBe('Here is the final answer.')
    expect(streamRes.reasoning).toBe('Let me think about this...')
    expect(streamRes.text).toBe('Here is the final answer.')
  }, 25000)
})
