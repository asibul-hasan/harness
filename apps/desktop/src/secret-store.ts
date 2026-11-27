import * as fs from 'node:fs'
import * as path from 'node:path'
import { safeStorage } from 'electron'
import type { ProviderId, SecretStoreAdapter } from '@aidly-ai/daemon'

interface EncryptedStoreShape {
  encrypted: boolean
  payload: Record<string, string>
}

function readEncryptedMap(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {}
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as EncryptedStoreShape
    const out: Record<string, string> = {}
    const canDecrypt = safeStorage.isEncryptionAvailable()
    for (const [k, v] of Object.entries(parsed.payload || {})) {
      if (parsed.encrypted) {
        if (!canDecrypt) continue
        out[k] = safeStorage.decryptString(Buffer.from(v, 'base64'))
      } else {
        out[k] = v
      }
    }
    return out
  } catch {
    return {}
  }
}

function writeEncryptedMap(filePath: string, secrets: Record<string, string | undefined>): void {
  const canEncrypt = safeStorage.isEncryptionAvailable()
  const payload: Record<string, string> = {}
  for (const [k, v] of Object.entries(secrets)) {
    if (!v) continue
    payload[k] = canEncrypt ? safeStorage.encryptString(v).toString('base64') : v
  }
  const shape: EncryptedStoreShape = { encrypted: canEncrypt, payload }
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  fs.writeFileSync(filePath, JSON.stringify(shape, null, 2), {
    encoding: 'utf-8',
    mode: 0o600,
  })
  if (process.platform !== 'win32') {
    fs.chmodSync(filePath, 0o600)
  }
}

export function createElectronSecretStore(dataDir: string): SecretStoreAdapter {
  const keysFile = path.join(dataDir, 'provider-keys.enc.json')
  const mcpSecretsFile = path.join(dataDir, 'mcp-secrets.enc.json')

  return {
    loadKeys: () => readEncryptedMap(keysFile) as Partial<Record<ProviderId, string>>,
    saveKeys: (keys) => writeEncryptedMap(keysFile, keys),
    loadSecrets: () => readEncryptedMap(mcpSecretsFile),
    saveSecrets: (secrets) => writeEncryptedMap(mcpSecretsFile, secrets),
  }
}
