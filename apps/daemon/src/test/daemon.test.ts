import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as http from 'node:http'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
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
  }, 15000)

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
})
