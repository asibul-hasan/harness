import * as fs from 'node:fs'
import * as path from 'node:path'
import { safeStorage } from 'electron'
import type { ProviderId, SecretStoreAdapter } from '@aidly-ai/daemon'

interface EncryptedStoreShape {
  encrypted: boolean
  payload: Record<string, string>
}

export function createElectronSecretStore(dataDir: string): SecretStoreAdapter {
  const filePath = path.join(dataDir, 'provider-keys.enc.json')

  const loadKeys = (): Partial<Record<ProviderId, string>> => {
    if (!fs.existsSync(filePath)) return {}
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as EncryptedStoreShape
      const out: Partial<Record<ProviderId, string>> = {}
      const canDecrypt = safeStorage.isEncryptionAvailable()
      for (const [k, v] of Object.entries(parsed.payload || {})) {
        if (parsed.encrypted) {
          if (!canDecrypt) continue
          out[k as ProviderId] = safeStorage.decryptString(Buffer.from(v, 'base64'))
        } else {
          out[k as ProviderId] = v
        }
      }
      return out
    } catch {
      return {}
    }
  }

  const saveKeys = (keys: Partial<Record<ProviderId, string>>): void => {
    const canEncrypt = safeStorage.isEncryptionAvailable()
    const payload: Record<string, string> = {}
    for (const [k, v] of Object.entries(keys)) {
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

  return { loadKeys, saveKeys }
}
