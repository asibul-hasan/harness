import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

import type { SecretStoreAdapter } from './types.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export interface DaemonConfig {
  workbenchRoot: string
  dataDir: string
  host: string
  port: number
  ollamaBaseUrl: string
  webDistDir: string
  authToken?: string
  secretStore?: SecretStoreAdapter
}

function parseDotEnv(filePath: string): void {
  if (!fs.existsSync(filePath)) return
  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/)
  for (const raw of lines) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1)
    }
    if (!(key in process.env)) {
      process.env[key] = val
    }
  }
}

export function resolveWorkbenchRoot(): string {
  if (process.env.WORKBENCH_HOME && fs.existsSync(process.env.WORKBENCH_HOME)) {
    return path.resolve(process.env.WORKBENCH_HOME)
  }
  // apps/daemon/src -> repo root
  const candidate = path.resolve(__dirname, '..', '..', '..')
  if (fs.existsSync(path.join(candidate, 'mcp')) && fs.existsSync(path.join(candidate, 'profiles'))) {
    return candidate
  }
  return process.cwd()
}

export function loadDaemonConfig(overrides?: Partial<DaemonConfig>): DaemonConfig {
  const workbenchRoot = overrides?.workbenchRoot || resolveWorkbenchRoot()
  if (process.env.NODE_ENV !== 'test') {
    parseDotEnv(path.join(workbenchRoot, '.env'))
    parseDotEnv(path.join(workbenchRoot, '.env.local'))
    parseDotEnv(path.join(workbenchRoot, 'apps', 'daemon', '.env'))
  }

  const dataDir =
    overrides?.dataDir ||
    process.env.AIDLY_DATA_DIR ||
    path.join(os.homedir(), '.local', 'share', 'aidly-ai')

  fs.mkdirSync(dataDir, { recursive: true })

  return {
    workbenchRoot,
    dataDir,
    host: overrides?.host || process.env.AIDLY_HOST || '127.0.0.1',
    port: overrides?.port ?? parseInt(process.env.AIDLY_PORT || '4310', 10),
    ollamaBaseUrl: overrides?.ollamaBaseUrl || process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434',
    webDistDir: overrides?.webDistDir || path.join(workbenchRoot, 'apps', 'web', 'dist'),
    authToken: overrides?.authToken ?? process.env.AIDLY_AUTH_TOKEN,
    secretStore: overrides?.secretStore,
  }
}
