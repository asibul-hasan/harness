import * as fs from 'node:fs'
import * as path from 'node:path'
import type { DaemonConfig } from './config.js'
import type { SettingsStore } from './settings-store.js'
import type {
  EntitlementStatus,
  ModelEntitlementMap,
  ModelEntitlementRecord,
  ModelInfo,
  ProviderId,
  ProviderSummary,
} from './types.js'

export interface LlmToolDef {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export type LlmConversationItem =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | {
      role: 'assistant'
      content: string
      toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown>; thoughtSignature?: string }>
    }
  | { role: 'tool'; toolCallId: string; name: string; content: string }

export interface StreamTurnResult {
  text: string
  reasoning: string
  toolCalls: Array<{ id: string; name: string; args: Record<string, unknown>; thoughtSignature?: string }>
  usage: { input: number; output: number; cached: number; reasoning: number }
}

const OPENAI_FALLBACK_MODELS: ModelInfo[] = [
  {
    id: 'gpt-5',
    providerId: 'openai',
    provider: 'OpenAI',
    modelName: 'gpt-5',
    label: 'GPT-5',
    ctx: 400_000,
    inRate: 1.25,
    outRate: 10,
    caps: ['tools', 'vision', 'reasoning', 'cache'],
  },
  {
    id: 'openai:gpt-4.1',
    providerId: 'openai',
    provider: 'OpenAI',
    modelName: 'gpt-4.1',
    label: 'GPT-4.1',
    ctx: 1_000_000,
    inRate: 2,
    outRate: 8,
    caps: ['tools', 'vision', 'cache'],
  },
  {
    id: 'openai:gpt-4o-mini',
    providerId: 'openai',
    provider: 'OpenAI',
    modelName: 'gpt-4o-mini',
    label: 'GPT-4o mini',
    ctx: 128_000,
    inRate: 0.15,
    outRate: 0.6,
    caps: ['tools', 'vision', 'cache'],
  },
]

const ANTHROPIC_FALLBACK_MODELS: ModelInfo[] = [
  {
    id: 'claude-sonnet',
    providerId: 'anthropic',
    provider: 'Anthropic',
    modelName: 'claude-sonnet-4-5',
    label: 'Claude Sonnet 4.5',
    ctx: 200_000,
    inRate: 3,
    outRate: 15,
    caps: ['tools', 'vision', 'reasoning', 'cache'],
  },
  {
    id: 'anthropic:claude-haiku-4-5',
    providerId: 'anthropic',
    provider: 'Anthropic',
    modelName: 'claude-haiku-4-5',
    label: 'Claude Haiku 4.5',
    ctx: 200_000,
    inRate: 1,
    outRate: 5,
    caps: ['tools', 'vision', 'cache'],
  },
  {
    id: 'anthropic:claude-opus-4-5',
    providerId: 'anthropic',
    provider: 'Anthropic',
    modelName: 'claude-opus-4-5',
    label: 'Claude Opus 4.5',
    ctx: 200_000,
    inRate: 5,
    outRate: 25,
    caps: ['tools', 'vision', 'reasoning', 'cache'],
  },
]

const GOOGLE_FALLBACK_MODELS: ModelInfo[] = [
  {
    id: 'google:gemini-2.5-flash',
    providerId: 'google',
    provider: 'Google',
    modelName: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    ctx: 1_000_000,
    inRate: 0,
    outRate: 0,
    caps: ['tools', 'vision', 'reasoning', 'cache'],
  },
  {
    id: 'google:gemini-2.5-flash-lite',
    providerId: 'google',
    provider: 'Google',
    modelName: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash-Lite',
    ctx: 1_000_000,
    inRate: 0,
    outRate: 0,
    caps: ['tools', 'vision', 'cache'],
  },
  {
    id: 'google:gemini-2.0-flash',
    providerId: 'google',
    provider: 'Google',
    modelName: 'gemini-2.0-flash',
    label: 'Gemini 2.0 Flash',
    ctx: 1_000_000,
    inRate: 0,
    outRate: 0,
    caps: ['tools', 'vision', 'cache'],
  },
  {
    id: 'gemini-pro',
    providerId: 'google',
    provider: 'Google',
    modelName: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    ctx: 1_000_000,
    inRate: 1.25,
    outRate: 10,
    caps: ['tools', 'vision', 'reasoning', 'cache'],
  },
]

const OPENAI_SKIP_PATTERN =
  /^(text-embedding|dall-e|gpt-image|chatgpt-image|tts-|whisper-|omni-moderation|text-moderation|sora-|babbage-|davinci-)|-(embedding|moderation|audio|realtime|transcribe|search)|^chatgpt-4o-latest$|^gpt-3\.5/i
const GOOGLE_SKIP_PATTERN =
  /(imagen|veo|embedding|aqa|lyria|tts|native-audio|robotics|computer-use|image-preview|-image\b|^nano-banana|^deep-research|^learnlm|^gemini-1\.0|-customtools\b)/i
const GEMINI_SCHEMA_ALLOWED = new Set([
  'type',
  'description',
  'format',
  'enum',
  'properties',
  'required',
  'items',
  'minItems',
  'maxItems',
  'nullable',
])
const GEMINI_FORMAT_ALLOWED = new Set(['enum', 'date-time', 'date', 'float', 'double', 'int32', 'int64', 'byte'])
const SNAPSHOT_SUFFIX_PATTERN =
  /(?:-preview-\d{2}-\d{2}|-preview|-exp(?:-\d+)?|-latest|-00\d|-\d{4}-\d{2}-\d{2}|-\d{8}|-\d{4})$/i

function canonicalModelFamily(modelName: string): string {
  let cur = modelName.toLowerCase()
  for (let i = 0; i < 3; i++) {
    const next = cur.replace(SNAPSHOT_SUFFIX_PATTERN, '')
    if (next === cur) break
    cur = next
  }
  return cur
}

function isSnapshotVariant(modelName: string): boolean {
  return SNAPSHOT_SUFFIX_PATTERN.test(modelName)
}

function dedupeCanonicalModels(models: ModelInfo[], priorityFn: (modelName: string) => number): ModelInfo[] {
  const byFamily = new Map<string, ModelInfo[]>()
  for (const m of models) {
    const fam = canonicalModelFamily(m.modelName)
    const arr = byFamily.get(fam) || []
    arr.push(m)
    byFamily.set(fam, arr)
  }
  const curated: ModelInfo[] = []
  for (const group of byFamily.values()) {
    group.sort((a, b) => {
      const aSnap = isSnapshotVariant(a.modelName) ? 1 : 0
      const bSnap = isSnapshotVariant(b.modelName) ? 1 : 0
      if (aSnap !== bSnap) return aSnap - bSnap
      const pDiff = priorityFn(a.modelName) - priorityFn(b.modelName)
      if (pDiff !== 0) return pDiff
      return b.modelName.localeCompare(a.modelName)
    })
    curated.push(group[0])
  }
  return curated.sort((a, b) => priorityFn(a.modelName) - priorityFn(b.modelName))
}

function sanitizeGeminiSchema(node: unknown, isRoot = true): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => sanitizeGeminiSchema(item, false))
  }
  if (!node || typeof node !== 'object') {
    return node
  }
  const src = node as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(src)) {
    if (!GEMINI_SCHEMA_ALLOWED.has(k)) continue
    if (k === 'type' && Array.isArray(v)) {
      const nonNull = v.find((t) => typeof t === 'string' && t !== 'null')
      if (nonNull) out.type = nonNull
      if (v.includes('null')) out.nullable = true
      continue
    }
    if (k === 'format') {
      if (typeof v === 'string' && GEMINI_FORMAT_ALLOWED.has(v)) out.format = v
      continue
    }
    if (k === 'enum' && Array.isArray(v)) {
      const strEnum = v.filter((x) => typeof x === 'string')
      if (strEnum.length > 0) out.enum = strEnum
      continue
    }
    if (k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)) {
      const cleanedProps: Record<string, unknown> = {}
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        const cleaned = sanitizeGeminiSchema(pv, false)
        if (cleaned !== undefined) cleanedProps[pk] = cleaned
      }
      if (Object.keys(cleanedProps).length > 0) {
        out.properties = cleanedProps
      }
      continue
    }
    if (k === 'items') {
      const cleanedItems = sanitizeGeminiSchema(v, false)
      out.items = cleanedItems ?? { type: 'string' }
      continue
    }
    if (k === 'required' && Array.isArray(v)) {
      out.required = v.filter((x) => typeof x === 'string')
      continue
    }
    out[k] = v
  }
  if (out.type === 'array' && !out.items) {
    out.items = { type: 'string' }
  }
  if (Array.isArray(out.required)) {
    const propsObj = (out.properties as Record<string, unknown> | undefined) || {}
    const filtered = (out.required as string[]).filter((reqKey) => reqKey in propsObj)
    if (filtered.length > 0) out.required = filtered
    else delete out.required
  }
  if (out.type === 'object' && (!out.properties || Object.keys(out.properties as object).length === 0)) {
    delete out.required
    if (isRoot) return undefined
    return {
      type: 'string',
      description: typeof out.description === 'string' ? out.description : 'JSON object',
    }
  }
  return out
}

function googleModelPriority(modelName: string): number {
  const lower = modelName.toLowerCase()
  if (lower === 'gemini-2.5-flash') return 0
  if (lower === 'gemini-2.5-flash-lite') return 1
  if (lower === 'gemini-2.0-flash') return 2
  if (lower === 'gemini-2.0-flash-lite') return 3
  if (lower === 'gemini-2.5-pro') return 20
  let score = 40
  if (lower.startsWith('gemini-') && lower.includes('flash-lite')) score = 6
  else if (lower.startsWith('gemini-') && lower.includes('flash')) score = 8
  else if (lower.startsWith('gemini-') && lower.includes('pro')) score = 24
  else if (lower.startsWith('gemma-')) score = 70
  if (/(preview|exp|experimental|-00\d$|-\d{4,}$)/.test(lower)) score += 12
  return score
}

function openaiModelPriority(modelName: string): number {
  const lower = modelName.toLowerCase()
  if (lower.includes('glm-5.3-flash') || lower.includes('glm')) return 0
  if (lower.includes('deepseek')) return 1
  if (lower.endsWith(':free')) return 2
  if (lower === 'gpt-5') return 4
  if (lower === 'gpt-5-mini' || lower === 'gpt-4o-mini') return 6
  if (lower === 'gpt-4.1') return 8
  if (lower === 'gpt-4.1-mini') return 10
  if (lower === 'gpt-4o') return 12
  let score = 30
  if (lower.startsWith('gpt-5')) score = 14
  else if (lower.startsWith('o4-') || lower.startsWith('o3')) score = 16
  else if (lower.startsWith('gpt-4.1')) score = 18
  else if (lower.startsWith('gpt-4')) score = 22
  if (/(-\d{4}-\d{2}-\d{2}|preview|latest)$/.test(lower)) score += 10
  return score
}

function anthropicModelPriority(modelName: string): number {
  const lower = modelName.toLowerCase()
  if (lower.startsWith('claude-sonnet-4-5')) return 0
  if (lower.startsWith('claude-haiku-4-5')) return 2
  if (lower.startsWith('claude-opus-4-5')) return 4
  let score = 25
  if (lower.includes('sonnet')) score = 8
  else if (lower.includes('haiku')) score = 10
  else if (lower.includes('opus')) score = 12
  if (/-\d{8}$/.test(lower)) score += 6
  return score
}

const UNSELECTED_MODEL: ModelInfo = {
  id: 'unselected',
  providerId: 'ollama',
  provider: 'None configured',
  modelName: 'unselected',
  label: 'No model configured',
  ctx: 128_000,
  inRate: 0,
  outRate: 0,
  caps: [],
}

interface CachedProviderModels {
  keyHint: string
  fetchedAt: number
  models: ModelInfo[]
  statusError?: boolean
  error?: string
}

const ENTITLEMENT_CACHE_TTL_MS = 12 * 60 * 60 * 1000 // 12-hour probe cache

export class ProviderRegistry {
  private keysFile: string
  private entitlementsFile: string
  private entitlements: ModelEntitlementMap | null = null
  private cache = new Map<ProviderId, CachedProviderModels>()

  constructor(
    private config: DaemonConfig,
    private settingsStore?: SettingsStore
  ) {
    this.keysFile = path.join(this.config.dataDir, 'provider-keys.json')
    this.entitlementsFile = path.join(this.config.dataDir, 'model-entitlements.json')
  }

  private loadEntitlements(): ModelEntitlementMap {
    if (this.entitlements) return this.entitlements
    if (fs.existsSync(this.entitlementsFile)) {
      try {
        this.entitlements = JSON.parse(fs.readFileSync(this.entitlementsFile, 'utf-8')) as ModelEntitlementMap
        return this.entitlements
      } catch {
        // Fall back to empty cache
      }
    }
    this.entitlements = {}
    return this.entitlements
  }

  private saveEntitlements(): void {
    if (!this.entitlements) return
    try {
      fs.writeFileSync(this.entitlementsFile, JSON.stringify(this.entitlements, null, 2), {
        encoding: 'utf-8',
        mode: 0o600,
      })
      if (process.platform !== 'win32') {
        fs.chmodSync(this.entitlementsFile, 0o600)
      }
    } catch {
      // Ignore cache write errors
    }
  }

  public getEntitlement(providerId: string, modelName: string): ModelEntitlementRecord | undefined {
    const map = this.loadEntitlements()
    const rec = map[providerId]?.[modelName]
    if (rec && typeof rec.testedAt === 'number' && Date.now() - rec.testedAt < ENTITLEMENT_CACHE_TTL_MS) {
      return rec
    }
    return undefined
  }

  public recordEntitlement(providerId: string, modelName: string, rec: ModelEntitlementRecord): void {
    const map = this.loadEntitlements()
    if (!map[providerId]) map[providerId] = {}
    map[providerId][modelName] = rec
    this.saveEntitlements()
  }

  public clearProviderEntitlements(providerId: string): void {
    const map = this.loadEntitlements()
    delete map[providerId]
    this.saveEntitlements()
  }

  private getOllamaUrl(): string {
    return (this.settingsStore?.getSettings().ollamaBaseUrl || this.config.ollamaBaseUrl).replace(/\/$/, '')
  }

  private getOpenAIBaseUrl(): string {
    const fromSettings = this.settingsStore?.getSettings().openAiBaseUrl?.trim()
    return (
      fromSettings ||
      process.env.OPENAI_BASE_URL ||
      'https://api.openai.com/v1'
    ).replace(/\/$/, '')
  }

  private getAnthropicBaseUrl(): string {
    return (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com/v1').replace(/\/$/, '')
  }

  private getGoogleBaseUrl(): string {
    return (process.env.GOOGLE_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '')
  }

  private static parseProviderError(providerLabel: string, rawText: string, status: number): string {
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string }; message?: string }
      const msg = parsed?.error?.message || parsed?.message
      if (msg) {
        const hint =
          providerLabel === 'Google Gemini' && status === 429
            ? ' (Google AI Pro web subscriptions are separate from Gemini Developer API billing; try a free-tier Flash model like gemini-2.5-flash or link Cloud Billing in Google AI Studio.)'
            : providerLabel === 'Google Gemini' && status === 503
              ? ' (Retried automatically; HTTP 503 is temporary backend high demand across Google shared endpoints, including Pro accounts — retry shortly or switch to Gemini 2.5 Flash-Lite / Gemini 2.0 Flash.)'
              : ''
        return `${providerLabel} HTTP ${status}: ${msg}${hint}`
      }
    } catch {
      // Ignore parse failures
    }
    return `${providerLabel} HTTP ${status}`
  }

  private async fetchWithTransientRetry(url: string, init: RequestInit, maxRetries = 2): Promise<Response> {
    const rawBase = Number(process.env.AIDLY_RETRY_BASE_MS)
    const baseDelay = Number.isFinite(rawBase) && rawBase >= 0 ? rawBase : 900
    const transient = new Set([429, 500, 502, 503, 504, 529])
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(url, init)
      if (res.ok || attempt >= maxRetries || !transient.has(res.status) || init.signal?.aborted) {
        return res
      }
      await res.body?.cancel().catch(() => {})
      const retryAfterSec = Number(res.headers.get('retry-after') || '0')
      const delayMs =
        retryAfterSec > 0 && retryAfterSec <= 10
          ? retryAfterSec * 1000
          : Math.round(baseDelay * Math.pow(2, attempt) + Math.random() * Math.min(150, baseDelay))
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          clearTimeout(timer)
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
        }
        const timer = setTimeout(() => {
          init.signal?.removeEventListener('abort', onAbort)
          resolve()
        }, delayMs)
        init.signal?.addEventListener('abort', onAbort, { once: true })
      })
    }
  }

  private static mapOpenAIModel(raw: { id?: string }): ModelInfo | null {
    const modelName = String(raw.id || '').trim()
    if (!modelName) return null
    if (OPENAI_SKIP_PATTERN.test(modelName)) return null

    const lower = modelName.toLowerCase()
    const isFree = lower.endsWith(':free')
    const isMini = lower.includes('mini') || lower.includes('nano')
    const isReasoning = /^(o1|o3|o4)|gpt-5|reasoning|-r1\b|glm|deepseek|qwq|thinking/i.test(lower)
    const isVision = /gpt-4o|gpt-4\.1|gpt-5|vision|vl\b/i.test(lower)

    const caps: string[] = ['tools']
    if (isVision) caps.push('vision')
    if (isReasoning) caps.push('reasoning')
    caps.push('cache')

    const ctx = /gpt-4\.1/i.test(lower) ? 1_000_000 : /gpt-5/i.test(lower) ? 400_000 : 128_000
    const inRate = isFree ? 0 : isMini ? 0.15 : lower.startsWith('gpt-5') ? 1.25 : 2.5
    const outRate = isFree ? 0 : isMini ? 0.6 : lower.startsWith('gpt-5') ? 10 : 10

    return {
      id: modelName === 'gpt-5' ? 'gpt-5' : `openai:${modelName}`,
      providerId: 'openai',
      provider: 'OpenAI',
      modelName,
      label: modelName,
      ctx,
      inRate,
      outRate,
      caps,
    }
  }

  private static mapAnthropicModel(
    raw: {
      id?: string
      display_name?: string
      max_input_tokens?: number
      context_length?: number
      capabilities?: { vision?: boolean; reasoning?: boolean }
    },
    hasSonnetAlias: boolean
  ): ModelInfo | null {
    const modelName = String(raw.id || '').trim()
    if (!modelName) return null

    const lower = modelName.toLowerCase()
    const isHaiku = lower.includes('haiku')
    const isOpus = lower.includes('opus')
    const hasVision = raw.capabilities?.vision !== false && !/^claude-2/i.test(lower)
    const hasReasoning =
      raw.capabilities?.reasoning === true ||
      /(sonnet-4|opus-4|haiku-4|3-7|3\.7)/i.test(lower)

    const caps: string[] = ['tools']
    if (hasVision) caps.push('vision')
    if (hasReasoning) caps.push('reasoning')
    caps.push('cache')

    const useSonnetAlias = !hasSonnetAlias && lower.startsWith('claude-sonnet-4-5')

    return {
      id: useSonnetAlias ? 'claude-sonnet' : `anthropic:${modelName}`,
      providerId: 'anthropic',
      provider: 'Anthropic',
      modelName,
      label: raw.display_name?.trim() || modelName,
      ctx:
        typeof raw.max_input_tokens === 'number' && raw.max_input_tokens > 0
          ? raw.max_input_tokens
          : typeof raw.context_length === 'number' && raw.context_length > 0
            ? raw.context_length
            : 200_000,
      inRate: isHaiku ? 1 : isOpus ? 5 : 3,
      outRate: isHaiku ? 5 : isOpus ? 25 : 15,
      caps,
    }
  }

  private static mapGoogleModel(raw: {
    name?: string
    displayName?: string
    inputTokenLimit?: number
    thinking?: boolean
  }): ModelInfo | null {
    const rawName = String(raw.name || '').trim()
    const modelName = rawName.replace(/^models\//, '')
    if (!modelName) return null
    if (!/^(gemini|gemma)-/i.test(modelName)) return null
    if (GOOGLE_SKIP_PATTERN.test(modelName)) return null

    const lower = modelName.toLowerCase()
    const isGemini = lower.startsWith('gemini-')
    const isPro = isGemini && /\bpro\b/i.test(lower) && !lower.includes('flash')
    const hasReasoning = raw.thinking === true || isPro || /2\.5|3\.|thinking/i.test(lower)

    const caps: string[] = []
    if (isGemini) caps.push('tools', 'vision', 'cache')
    else if (/gemma-3/i.test(lower)) caps.push('vision')
    if (hasReasoning) caps.push('reasoning')

    return {
      id: modelName === 'gemini-2.5-pro' ? 'gemini-pro' : `google:${modelName}`,
      providerId: 'google',
      provider: 'Google',
      modelName,
      label: raw.displayName?.trim() || modelName,
      ctx: typeof raw.inputTokenLimit === 'number' && raw.inputTokenLimit > 0 ? raw.inputTokenLimit : 1_000_000,
      inRate: isPro ? 1.25 : 0,
      outRate: isPro ? 10 : 0,
      caps,
    }
  }

  private async listLiveOpenAIModels(apiKey: string, signal?: AbortSignal, customEndpoint?: string): Promise<ModelInfo[]> {
    const base = (customEndpoint || this.getOpenAIBaseUrl()).replace(/\/$/, '')
    const res = await fetch(`${base}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal,
    })
    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      const err = new Error(ProviderRegistry.parseProviderError('OpenAI', errText, res.status)) as Error & { status?: number }
      err.status = res.status
      throw err
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> }
    const dedup = new Map<string, ModelInfo>()
    for (const raw of data.data || []) {
      const mapped = ProviderRegistry.mapOpenAIModel(raw)
      if (mapped && !dedup.has(mapped.modelName)) dedup.set(mapped.modelName, mapped)
    }
    return dedupeCanonicalModels(Array.from(dedup.values()), openaiModelPriority)
  }

  private async listLiveAnthropicModels(apiKey: string, signal?: AbortSignal): Promise<ModelInfo[]> {
    const base = this.getAnthropicBaseUrl()
    const rawItems: Array<{
      id?: string
      display_name?: string
      max_input_tokens?: number
      context_length?: number
      capabilities?: { vision?: boolean; reasoning?: boolean }
    }> = []
    let afterId = ''

    for (let page = 0; page < 3; page++) {
      const qs = new URLSearchParams({ limit: '100' })
      if (afterId) qs.set('after_id', afterId)
      const res = await fetch(`${base}/models?${qs.toString()}`, {
        headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        signal,
      })
      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        const err = new Error(ProviderRegistry.parseProviderError('Anthropic', errText, res.status)) as Error & { status?: number }
        err.status = res.status
        throw err
      }
      const data = (await res.json()) as {
        data?: typeof rawItems
        has_more?: boolean
        last_id?: string
      }
      if (Array.isArray(data.data)) rawItems.push(...data.data)
      if (!data.has_more || !data.last_id) break
      afterId = data.last_id
    }

    const dedup = new Map<string, ModelInfo>()
    let usedSonnetAlias = false
    for (const raw of rawItems) {
      const mapped = ProviderRegistry.mapAnthropicModel(raw, usedSonnetAlias)
      if (mapped && !dedup.has(mapped.modelName)) {
        if (mapped.id === 'claude-sonnet') usedSonnetAlias = true
        dedup.set(mapped.modelName, mapped)
      }
    }
    return dedupeCanonicalModels(Array.from(dedup.values()), anthropicModelPriority)
  }

  private async listLiveGoogleModels(apiKey: string, signal?: AbortSignal): Promise<ModelInfo[]> {
    const base = this.getGoogleBaseUrl()
    const collected: Array<{
      name?: string
      displayName?: string
      inputTokenLimit?: number
      supportedGenerationMethods?: string[]
      thinking?: boolean
    }> = []
    let pageToken = ''

    for (let page = 0; page < 3; page++) {
      const qs = new URLSearchParams({ pageSize: '100', key: apiKey })
      if (pageToken) qs.set('pageToken', pageToken)
      const res = await fetch(`${base}/v1beta/models?${qs.toString()}`, { signal })
      if (!res.ok) {
        const errText = await res.text().catch(() => '')
        const err = new Error(ProviderRegistry.parseProviderError('Google Gemini', errText, res.status)) as Error & { status?: number }
        err.status = res.status
        throw err
      }
      const data = (await res.json()) as {
        models?: typeof collected
        nextPageToken?: string
      }
      if (Array.isArray(data.models)) collected.push(...data.models)
      if (!data.nextPageToken) break
      pageToken = data.nextPageToken
    }

    const dedup = new Map<string, ModelInfo>()
    for (const m of collected) {
      if (!Array.isArray(m.supportedGenerationMethods) || !m.supportedGenerationMethods.includes('generateContent')) {
        continue
      }
      const mapped = ProviderRegistry.mapGoogleModel(m)
      if (mapped && !dedup.has(mapped.modelName)) dedup.set(mapped.modelName, mapped)
    }
    return dedupeCanonicalModels(Array.from(dedup.values()), googleModelPriority)
  }

  public async probeSingleModel(
    providerId: Exclude<ProviderId, 'ollama'>,
    modelName: string,
    apiKey: string,
    timeoutMs = 3000
  ): Promise<ModelEntitlementRecord> {
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), timeoutMs)

    let url = ''
    let init: RequestInit = {}

    if (providerId === 'google') {
      url = `${this.getGoogleBaseUrl()}/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`
      init = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: '1' }] }],
          generationConfig: { maxOutputTokens: 1 },
        }),
      }
    } else if (providerId === 'openai') {
      url = `${this.getOpenAIBaseUrl()}/chat/completions`
      init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: modelName,
          messages: [{ role: 'user', content: '1' }],
          max_tokens: 1,
        }),
      }
    } else if (providerId === 'anthropic') {
      url = `${this.getAnthropicBaseUrl()}/messages`
      init = {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: modelName,
          max_tokens: 1,
          messages: [{ role: 'user', content: '1' }],
        }),
      }
    }

    try {
      const res = await fetch(url, { ...init, signal: ac.signal })
      clearTimeout(timer)
      if (res.ok) {
        await res.text().catch(() => '')
        return { status: 'available', testedAt: Date.now() }
      }

      const errText = await res.text().catch(() => '')
      let msg = ''
      try {
        const j = JSON.parse(errText)
        msg = j.error?.message || j.message || ''
      } catch {
        msg = errText.slice(0, 200)
      }

      // 403 or 404: Not in user plan / no permission / model not found on key
      if (res.status === 403 || res.status === 404) {
        return {
          status: 'unsupported_plan',
          testedAt: Date.now(),
          error: msg || `HTTP ${res.status}: Not included in current plan`,
        }
      }

      // 401: Invalid API key
      if (res.status === 401) {
        return {
          status: 'unsupported_plan',
          testedAt: Date.now(),
          error: msg || 'HTTP 401: Invalid API key',
        }
      }

      // 429: Quota exhausted, but entitled!
      if (res.status === 429) {
        return {
          status: 'quota_exhausted',
          testedAt: Date.now(),
          error: msg || 'HTTP 429: Quota exceeded for this model',
        }
      }

      // 5xx or transient load: do NOT mark unavailable, keep available
      if (res.status >= 500) {
        return {
          status: 'available',
          testedAt: Date.now(),
          error: msg ? `Transient HTTP ${res.status}: ${msg}` : `Transient HTTP ${res.status}`,
        }
      }

      // Other 4xx
      const lowerMsg = (msg || '').toLowerCase()
      if (lowerMsg.includes('quota') || lowerMsg.includes('rate limit')) {
        return { status: 'quota_exhausted', testedAt: Date.now(), error: msg }
      }
      if (
        lowerMsg.includes('not found') ||
        lowerMsg.includes('permission') ||
        lowerMsg.includes('tier') ||
        lowerMsg.includes('plan')
      ) {
        return { status: 'unsupported_plan', testedAt: Date.now(), error: msg }
      }

      return { status: 'available', testedAt: Date.now() }
    } catch (err: any) {
      clearTimeout(timer)
      const isAbort = err?.name === 'AbortError' || err?.message === 'Aborted'
      return {
        status: 'available',
        testedAt: Date.now(),
        error: isAbort ? 'Probe timed out (transient)' : (err?.message || 'Network probe error'),
      }
    }
  }

  public async probeModelsParallel(
    providerId: Exclude<ProviderId, 'ollama'>,
    models: ModelInfo[],
    apiKey: string,
    concurrency = 4,
    force = false
  ): Promise<ModelInfo[]> {
    if (!apiKey || models.length === 0) return models

    const allowlist = new Set(
      (this.settingsStore?.getSettings().modelAllowlist || []).map((m) => m.toLowerCase())
    )

    const toProbe: ModelInfo[] = []
    const results = new Map<string, ModelEntitlementRecord>()

    for (const m of models) {
      if (!force) {
        const cached = this.getEntitlement(providerId, m.modelName)
        if (cached) {
          results.set(m.modelName, cached)
          continue
        }
      }
      toProbe.push(m)
    }

    if (toProbe.length > 0) {
      toProbe.sort((a, b) => {
        const aAllow = allowlist.has(a.modelName.toLowerCase()) ? 0 : 1
        const bAllow = allowlist.has(b.modelName.toLowerCase()) ? 0 : 1
        return aAllow - bAllow
      })
      const candidates = toProbe.slice(0, 12)

      for (let i = 0; i < candidates.length; i += concurrency) {
        const slice = candidates.slice(i, i + concurrency)
        await Promise.all(
          slice.map(async (model) => {
            const rec = await this.probeSingleModel(providerId, model.modelName, apiKey)
            this.recordEntitlement(providerId, model.modelName, rec)
            results.set(model.modelName, rec)
          })
        )
      }
    }

    return models.map((m) => {
      const rec = results.get(m.modelName) || this.getEntitlement(providerId, m.modelName)
      if (rec) {
        return {
          ...m,
          entitlement: rec.status,
          entitlementNote: rec.error,
        }
      }
      return {
        ...m,
        entitlement: 'untested',
      }
    })
  }

  private async fetchCachedCloudModels(
    providerId: Exclude<ProviderId, 'ollama'>,
    apiKey: string | null,
    fallback: ModelInfo[],
    loader: (key: string, signal: AbortSignal) => Promise<ModelInfo[]>,
    forceRefresh = false
  ): Promise<{ ok: boolean; models: ModelInfo[]; statusError?: boolean; error?: string }> {
    if (!apiKey) {
      this.cache.delete(providerId)
      return { ok: false, models: [] }
    }

    const keyHint = `${apiKey.length}:${apiKey.slice(-4)}`
    const cached = this.cache.get(providerId)
    if (!forceRefresh && cached && cached.keyHint === keyHint && Date.now() - cached.fetchedAt < 60_000) {
      return {
        ok: !cached.error,
        models: cached.models,
        statusError: cached.statusError,
        error: cached.error,
      }
    }

    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), 4500)
    try {
      const live = await loader(apiKey, ac.signal)
      const rawModels = live.length > 0 ? live : fallback
      clearTimeout(timer)

      const probed = await this.probeModelsParallel(providerId, rawModels, apiKey, 4, forceRefresh)
      const usable = probed.filter((m) => m.entitlement !== 'unsupported_plan')
      const models = usable.length > 0 ? usable : probed

      this.cache.set(providerId, { keyHint, fetchedAt: Date.now(), models })
      return { ok: true, models }
    } catch (err: any) {
      clearTimeout(timer)
      const status = typeof err?.status === 'number' ? err.status : 0
      const statusError = status === 400 || status === 401 || status === 403
      const msg = err?.message || `Unable to fetch ${providerId} models`
      const rawModels = statusError ? [] : fallback
      const models = rawModels.map((m) => ({ ...m, entitlement: 'untested' as const }))
      this.cache.set(providerId, {
        keyHint,
        fetchedAt: Date.now(),
        models,
        statusError,
        error: msg,
      })
      return { ok: false, models, statusError, error: msg }
    }
  }

  private readSavedKeys(): Partial<Record<ProviderId, string>> {
    if (this.config.secretStore) {
      return this.config.secretStore.loadKeys()
    }
    if (!fs.existsSync(this.keysFile)) return {}
    try {
      return JSON.parse(fs.readFileSync(this.keysFile, 'utf-8')) as Partial<Record<ProviderId, string>>
    } catch {
      return {}
    }
  }

  public saveProviderKey(providerId: ProviderId, apiKey: string): { keyHint: string | null } {
    const keys = this.readSavedKeys()
    const trimmed = apiKey.trim()
    if (!trimmed) {
      delete keys[providerId]
    } else {
      keys[providerId] = trimmed
    }
    if (this.config.secretStore) {
      this.config.secretStore.saveKeys(keys)
    } else {
      fs.writeFileSync(this.keysFile, JSON.stringify(keys, null, 2), {
        encoding: 'utf-8',
        mode: 0o600,
      })
      if (process.platform !== 'win32') {
        fs.chmodSync(this.keysFile, 0o600)
      }
    }
    this.cache.delete(providerId)
    this.clearProviderEntitlements(providerId)
    return { keyHint: trimmed ? trimmed.slice(-4) : null }
  }

  public deleteProviderKey(providerId: ProviderId): void {
    this.saveProviderKey(providerId, '')
    this.clearProviderEntitlements(providerId)
  }

  public async testProviderConnection(
    providerId: ProviderId,
    candidateKey?: string,
    candidateEndpoint?: string
  ): Promise<{ ok: boolean; latencyMs: number; modelCount: number; message: string }> {
    const t0 = Date.now()
    const ac = new AbortController()
    const timer = setTimeout(() => ac.abort(), 5000)

    try {
      if (providerId === 'ollama') {
        const base = (candidateEndpoint || this.getOllamaUrl()).replace(/\/$/, '')
        const res = await fetch(`${base}/api/tags`, { signal: ac.signal })
        if (!res.ok) {
          return { ok: false, latencyMs: Date.now() - t0, modelCount: 0, message: `HTTP ${res.status}` }
        }
        const data = (await res.json()) as { models?: Array<{ name?: string }> }
        const names = (data.models || []).map((m) => m.name).filter(Boolean)
        const sample = names.slice(0, 3).join(', ')
        return {
          ok: true,
          latencyMs: Date.now() - t0,
          modelCount: names.length,
          message: sample
            ? `Ollama connected (${names.length} models: ${sample})`
            : `Ollama connected (${names.length} model${names.length === 1 ? '' : 's'})`,
        }
      }

      const apiKey = candidateKey?.trim() || this.getApiKey(providerId)
      if (!apiKey) {
        return { ok: false, latencyMs: 0, modelCount: 0, message: 'No API key configured' }
      }
      if (!candidateKey) this.cache.delete(providerId)

      const loader =
        providerId === 'openai'
          ? (k: string, s: AbortSignal) => this.listLiveOpenAIModels(k, s, candidateEndpoint)
          : providerId === 'anthropic'
            ? (k: string, s: AbortSignal) => this.listLiveAnthropicModels(k, s)
            : (k: string, s: AbortSignal) => this.listLiveGoogleModels(k, s)

      const label = providerId === 'openai' ? 'OpenAI' : providerId === 'anthropic' ? 'Anthropic' : 'Gemini'
      const models = await loader(apiKey, ac.signal)
      let entitlementNote = ''
      if (models.length > 0) {
        const topModel = models[0].modelName
        try {
          const probe = await this.probeSingleModel(providerId as Exclude<ProviderId, 'ollama'>, topModel, apiKey, 3000)
          this.recordEntitlement(providerId, topModel, probe)
          if (probe.status === 'unsupported_plan') {
            entitlementNote = ` · Note: ${topModel} outside current plan`
          } else if (probe.status === 'quota_exhausted') {
            entitlementNote = ` · Note: ${topModel} quota limited`
          }
        } catch {
          // Probe error during test connection is non-fatal
        }
      }
      const sample = models.slice(0, 3).map((m) => m.modelName).join(', ')
      return {
        ok: true,
        latencyMs: Date.now() - t0,
        modelCount: models.length,
        message: sample ? `${label} verified (${models.length} models: ${sample})${entitlementNote}` : `${label} verified (${models.length} models)${entitlementNote}`,
      }
    } catch (err: any) {
      return {
        ok: false,
        latencyMs: Date.now() - t0,
        modelCount: 0,
        message: err?.message || 'Connection failed',
      }
    } finally {
      clearTimeout(timer)
    }
  }

  private getApiKey(providerId: ProviderId): string | null {
    const saved = this.readSavedKeys()[providerId]
    if (saved) return saved
    if (providerId === 'openai') return process.env.OPENAI_API_KEY || null
    if (providerId === 'anthropic') return process.env.ANTHROPIC_API_KEY || null
    if (providerId === 'google') return process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || null
    return null
  }

  private async fetchOllamaModels(): Promise<{ ok: boolean; models: ModelInfo[]; error?: string }> {
    const ollamaUrl = this.getOllamaUrl()
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 1800)
      const res = await fetch(`${ollamaUrl}/api/tags`, {
        signal: controller.signal,
      })
      clearTimeout(timer)
      if (!res.ok) {
        return { ok: false, models: [], error: `HTTP ${res.status}` }
      }
      const data = (await res.json()) as {
        models?: Array<{
          name: string
          details?: { context_length?: number }
          capabilities?: string[]
        }>
      }
      const list = (data.models || []).map((m) => {
        const lower = m.name.toLowerCase()
        const caps =
          m.capabilities && m.capabilities.length > 0
            ? m.capabilities
            : [
                'tools',
                ...(/(vision|llava|vl\b)/i.test(lower) ? ['vision'] : []),
                ...(/(r1|qwen3|thinking|qwq)/i.test(lower) ? ['reasoning'] : []),
              ]
        return {
          id: `ollama:${m.name}`,
          providerId: 'ollama' as const,
          provider: 'Ollama (local)',
          modelName: m.name,
          label: `${m.name} (Ollama)`,
          ctx: m.details?.context_length || 128_000,
          inRate: 0,
          outRate: 0,
          caps,
          local: true,
          entitlement: 'available' as const,
        }
      })
      return list.length > 0
        ? { ok: true, models: list }
        : { ok: true, models: [], error: 'No local Ollama models pulled yet (run `ollama pull <model>`).' }
    } catch (err: any) {
      return {
        ok: false,
        models: [],
        error: err?.message || 'Ollama not reachable',
      }
    }
  }

  public async listProvidersAndModels(forceRefresh = false): Promise<{
    providers: ProviderSummary[]
    models: ModelInfo[]
  }> {
    const openaiKey = this.getApiKey('openai')
    const anthropicKey = this.getApiKey('anthropic')
    const googleKey = this.getApiKey('google')
    const [ollama, openai, anthropic, google] = await Promise.all([
      this.fetchOllamaModels(),
      this.fetchCachedCloudModels(
        'openai',
        openaiKey,
        OPENAI_FALLBACK_MODELS,
        (k, s) => this.listLiveOpenAIModels(k, s),
        forceRefresh
      ),
      this.fetchCachedCloudModels(
        'anthropic',
        anthropicKey,
        ANTHROPIC_FALLBACK_MODELS,
        (k, s) => this.listLiveAnthropicModels(k, s),
        forceRefresh
      ),
      this.fetchCachedCloudModels(
        'google',
        googleKey,
        GOOGLE_FALLBACK_MODELS,
        (k, s) => this.listLiveGoogleModels(k, s),
        forceRefresh
      ),
    ])

    const providers: ProviderSummary[] = [
      {
        id: 'ollama',
        name: 'Ollama (local)',
        status: ollama.ok ? 'connected' : 'not_configured',
        endpoint: this.getOllamaUrl(),
        keyHint: null,
        local: true,
        models: ollama.models,
        note: ollama.error,
      },
      {
        id: 'openai',
        name: 'OpenAI',
        status: !openaiKey ? 'not_configured' : openai.statusError ? 'error' : 'ready',
        endpoint: this.getOpenAIBaseUrl(),
        keyHint: openaiKey ? openaiKey.slice(-4) : null,
        local: false,
        models: openai.models,
        note: openai.error,
      },
      {
        id: 'anthropic',
        name: 'Anthropic',
        status: !anthropicKey ? 'not_configured' : anthropic.statusError ? 'error' : 'ready',
        endpoint: this.getAnthropicBaseUrl(),
        keyHint: anthropicKey ? anthropicKey.slice(-4) : null,
        local: false,
        models: anthropic.models,
        note: anthropic.error,
      },
      {
        id: 'google',
        name: 'Google Gemini',
        status: !googleKey ? 'not_configured' : google.statusError ? 'error' : 'ready',
        endpoint: this.getGoogleBaseUrl(),
        keyHint: googleKey ? googleKey.slice(-4) : null,
        local: false,
        models: google.models,
        note: google.error,
      },
    ]

    const models = [...ollama.models, ...openai.models, ...anthropic.models, ...google.models]
    return { providers, models }
  }

  public async resolveModel(modelId?: string): Promise<ModelInfo> {
    const { models, providers } = await this.listProvidersAndModels()
    const targetId = modelId || this.settingsStore?.getSettings().roleModels.chat
    if (targetId) {
      let candidate = models.find((m) => m.id === targetId || m.modelName === targetId)
      if (!candidate && targetId === 'gemini-pro') {
        candidate = models.find((m) => m.modelName === 'gemini-2.5-pro') || GOOGLE_FALLBACK_MODELS.find((m) => m.id === 'gemini-pro')
      }
      if (!candidate && targetId === 'claude-sonnet') {
        candidate = models.find((m) => m.id === 'claude-sonnet') || ANTHROPIC_FALLBACK_MODELS.find((m) => m.id === 'claude-sonnet')
      }
      if (!candidate && targetId === 'gpt-5') {
        candidate = models.find((m) => m.id === 'gpt-5') || OPENAI_FALLBACK_MODELS.find((m) => m.id === 'gpt-5')
      }
      if (candidate) {
        if (candidate.entitlement === 'untested' && candidate.providerId !== 'ollama') {
          const key = this.getApiKey(candidate.providerId)
          if (key) {
            const probe = await this.probeSingleModel(candidate.providerId, candidate.modelName, key)
            this.recordEntitlement(candidate.providerId, candidate.modelName, probe)
            candidate = { ...candidate, entitlement: probe.status, entitlementNote: probe.error }
          }
        }
        if (candidate.entitlement !== 'unsupported_plan') {
          return candidate
        }
      }
    }
    const ollama = providers.find((p) => p.id === 'ollama')
    if (ollama?.status === 'connected' && ollama.models.length > 0) {
      return ollama.models[0]
    }
    for (const pid of ['google', 'openai', 'anthropic'] as const) {
      const p = providers.find((x) => x.id === pid)
      if (p?.status === 'ready' && p.models.length > 0) {
        const available = p.models.find((m) => m.entitlement === 'available')
        if (available) return available
        const notBlocked = p.models.find((m) => m.entitlement !== 'unsupported_plan')
        if (notBlocked) return notBlocked
      }
    }
    const anyAvailable = models.find((m) => m.entitlement === 'available')
    if (anyAvailable) return anyAvailable
    return models.find((m) => m.entitlement !== 'unsupported_plan') ?? models[0] ?? UNSELECTED_MODEL
  }

  public async streamChat(params: {
    model: ModelInfo
    messages: LlmConversationItem[]
    tools: LlmToolDef[]
    signal?: AbortSignal
    onTextDelta: (chunk: string) => void
    onReasoningDelta?: (chunk: string) => void
  }): Promise<StreamTurnResult> {
    const { model } = params
    if (model.id === 'unselected' || model.modelName === 'unselected') {
      throw new Error('No active AI provider configured. Add an API key or start local Ollama in Settings -> AI providers.')
    }
    if (model.providerId === 'ollama') {
      return this.streamOllama(params)
    }
    if (model.providerId === 'openai') {
      return this.streamOpenAI(params)
    }
    if (model.providerId === 'anthropic') {
      return this.streamAnthropic(params)
    }
    if (model.providerId === 'google') {
      return this.streamGoogle(params)
    }
    throw new Error(`Unsupported provider: ${model.providerId}`)
  }

  private async streamOllama(params: {
    model: ModelInfo
    messages: LlmConversationItem[]
    tools: LlmToolDef[]
    signal?: AbortSignal
    onTextDelta: (chunk: string) => void
    onReasoningDelta?: (chunk: string) => void
  }): Promise<StreamTurnResult> {
    const ollamaMessages = params.messages.map((m) => {
      if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
        return {
          role: 'assistant',
          content: m.content,
          tool_calls: m.toolCalls.map((tc) => ({
            type: 'function',
            function: { name: tc.name, arguments: tc.args },
          })),
        }
      }
      if (m.role === 'tool') {
        return { role: 'tool', content: m.content }
      }
      return { role: m.role, content: m.content }
    })

    const body: Record<string, unknown> = {
      model: params.model.modelName,
      messages: ollamaMessages,
      stream: true,
    }
    if (params.tools.length > 0) {
      body.tools = params.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }))
    }

    const res = await fetch(`${this.getOllamaUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: params.signal,
    })

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`)
      throw new Error(`Ollama error (${res.status}): ${errText}`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    let reasoning = ''
    let input = 0
    let output = 0
    const toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = []

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed) continue
        try {
          const chunk = JSON.parse(trimmed) as {
            message?: {
              content?: string
              thinking?: string
              tool_calls?: Array<{ id?: string; function?: { name: string; arguments?: unknown } }>
            }
            done?: boolean
            prompt_eval_count?: number
            eval_count?: number
            error?: string
          }
          if (chunk.error) throw new Error(chunk.error)
          const deltaText = chunk.message?.content || ''
          if (deltaText) {
            text += deltaText
            params.onTextDelta(deltaText)
          }
          const deltaThink = chunk.message?.thinking || ''
          if (deltaThink) {
            reasoning += deltaThink
            params.onReasoningDelta?.(deltaThink)
          }
          if (Array.isArray(chunk.message?.tool_calls)) {
            for (const tc of chunk.message.tool_calls) {
              if (!tc.function?.name) continue
              let parsedArgs: Record<string, unknown> = {}
              if (typeof tc.function.arguments === 'string') {
                try {
                  parsedArgs = JSON.parse(tc.function.arguments)
                } catch {
                  parsedArgs = {}
                }
              } else if (tc.function.arguments && typeof tc.function.arguments === 'object') {
                parsedArgs = tc.function.arguments as Record<string, unknown>
              }
              toolCalls.push({
                id: tc.id || `call_${Math.random().toString(36).slice(2, 9)}`,
                name: tc.function.name,
                args: parsedArgs,
              })
            }
          }
          if (chunk.done) {
            input = chunk.prompt_eval_count || Math.round(JSON.stringify(ollamaMessages).length / 4)
            output = chunk.eval_count || Math.max(1, Math.round((text.length + reasoning.length) / 4))
          }
        } catch (err) {
          if (err instanceof Error && !err.message.includes('JSON')) throw err
        }
      }
    }

    return {
      text,
      reasoning,
      toolCalls,
      usage: {
        input: input || Math.round(JSON.stringify(ollamaMessages).length / 4),
        output: output || Math.max(1, Math.round((text.length + reasoning.length) / 4)),
        cached: 0,
        reasoning: Math.round(reasoning.length / 4),
      },
    }
  }

  private async streamOpenAI(params: {
    model: ModelInfo
    messages: LlmConversationItem[]
    tools: LlmToolDef[]
    signal?: AbortSignal
    onTextDelta: (chunk: string) => void
    onReasoningDelta?: (chunk: string) => void
  }): Promise<StreamTurnResult> {
    const apiKey = this.getApiKey('openai')
    if (!apiKey) {
      throw new Error('OpenAI API key is not configured. Add it in Settings or OPENAI_API_KEY env.')
    }
    const baseUrl = this.getOpenAIBaseUrl()
    const oaiMessages = params.messages.map((m) => {
      if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
        return {
          role: 'assistant',
          content: m.content || null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function',
            function: { name: tc.name, arguments: JSON.stringify(tc.args) },
          })),
        }
      }
      if (m.role === 'tool') {
        return { role: 'tool', tool_call_id: m.toolCallId, content: m.content }
      }
      return { role: m.role, content: m.content }
    })

    const body: Record<string, unknown> = {
      model: params.model.modelName,
      messages: oaiMessages,
      stream: true,
      stream_options: { include_usage: true },
    }
    if (params.tools.length > 0) {
      body.tools = params.tools.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters },
      }))
    }

    const res = await this.fetchWithTransientRetry(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: params.signal,
    })

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`)
      throw new Error(ProviderRegistry.parseProviderError('OpenAI', errText, res.status))
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    let reasoningText = ''
    const tcMap = new Map<number, { id: string; name: string; rawArgs: string }>()
    let input = 0
    let output = 0
    let cached = 0
    let reasoning = 0

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (payload === '[DONE]') continue
        try {
          const parsed = JSON.parse(payload) as any
          const delta = parsed.choices?.[0]?.delta
          if (delta?.content) {
            text += delta.content
            params.onTextDelta(delta.content)
          }
          if (delta?.reasoning_content) {
            reasoningText += delta.reasoning_content
            params.onReasoningDelta?.(delta.reasoning_content)
          } else if (delta?.reasoning) {
            reasoningText += delta.reasoning
            params.onReasoningDelta?.(delta.reasoning)
          }
          if (Array.isArray(delta?.tool_calls)) {
            for (const item of delta.tool_calls) {
              const idx = item.index ?? 0
              const cur = tcMap.get(idx) || { id: item.id || `call_${idx}`, name: '', rawArgs: '' }
              if (item.id) cur.id = item.id
              if (item.function?.name) cur.name += item.function.name
              if (item.function?.arguments) cur.rawArgs += item.function.arguments
              tcMap.set(idx, cur)
            }
          }
          if (parsed.usage) {
            input = parsed.usage.prompt_tokens || 0
            output = parsed.usage.completion_tokens || 0
            cached = parsed.usage.prompt_tokens_details?.cached_tokens || 0
            reasoning = parsed.usage.completion_tokens_details?.reasoning_tokens || 0
          }
        } catch {
          // Ignore malformed keepalive lines
        }
      }
    }

    const toolCalls = Array.from(tcMap.values()).map((tc) => {
      let args: Record<string, unknown> = {}
      try {
        args = tc.rawArgs ? JSON.parse(tc.rawArgs) : {}
      } catch {
        args = {}
      }
      return { id: tc.id, name: tc.name, args }
    })

    return {
      text,
      reasoning: reasoningText,
      toolCalls,
      usage: {
        input: input || Math.round(JSON.stringify(oaiMessages).length / 4),
        output: output || Math.max(1, Math.round((text.length + reasoningText.length) / 4)),
        cached,
        reasoning: reasoning || Math.round(reasoningText.length / 4),
      },
    }
  }

  private async streamAnthropic(params: {
    model: ModelInfo
    messages: LlmConversationItem[]
    tools: LlmToolDef[]
    signal?: AbortSignal
    onTextDelta: (chunk: string) => void
  }): Promise<StreamTurnResult> {
    const apiKey = this.getApiKey('anthropic')
    if (!apiKey) {
      throw new Error('Anthropic API key is not configured. Add it in Settings or ANTHROPIC_API_KEY env.')
    }

    const systemText = params.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n')

    const rawNonSystem = params.messages
      .filter((m) => m.role !== 'system')
      .map((m) => {
        if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
          const blocks: any[] = []
          if (m.content) blocks.push({ type: 'text', text: m.content })
          for (const tc of m.toolCalls) {
            blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args })
          }
          return { role: 'assistant' as const, content: blocks }
        }
        if (m.role === 'tool') {
          return {
            role: 'user' as const,
            content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }],
          }
        }
        return {
          role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
          content: [{ type: 'text', text: m.content }] as any[],
        }
      })

    const nonSystem: Array<{ role: 'user' | 'assistant'; content: any[] }> = []
    for (const item of rawNonSystem) {
      const prev = nonSystem[nonSystem.length - 1]
      if (prev && prev.role === item.role) {
        prev.content.push(...item.content)
      } else {
        nonSystem.push({ role: item.role, content: [...item.content] })
      }
    }

    const body: Record<string, unknown> = {
      model: params.model.modelName,
      max_tokens: 4096,
      system: systemText,
      messages: nonSystem,
      stream: true,
    }
    if (params.tools.length > 0) {
      body.tools = params.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      }))
    }

    const res = await this.fetchWithTransientRetry(`${this.getAnthropicBaseUrl()}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(body),
      signal: params.signal,
    })

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`)
      throw new Error(ProviderRegistry.parseProviderError('Anthropic', errText, res.status))
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    const blocks = new Map<number, { type: string; id?: string; name?: string; rawJson: string }>()
    let input = 0
    let output = 0
    let cached = 0

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        try {
          const ev = JSON.parse(payload) as any
          if (ev.type === 'message_start' && ev.message?.usage) {
            input = ev.message.usage.input_tokens || 0
            cached = ev.message.usage.cache_read_input_tokens || 0
          }
          if (ev.type === 'content_block_start') {
            blocks.set(ev.index, {
              type: ev.content_block?.type,
              id: ev.content_block?.id,
              name: ev.content_block?.name,
              rawJson: '',
            })
          }
          if (ev.type === 'content_block_delta') {
            if (ev.delta?.type === 'text_delta' && ev.delta.text) {
              text += ev.delta.text
              params.onTextDelta(ev.delta.text)
            }
            if (ev.delta?.type === 'input_json_delta' && ev.delta.partial_json) {
              const blk = blocks.get(ev.index)
              if (blk) blk.rawJson += ev.delta.partial_json
            }
          }
          if (ev.type === 'message_delta' && ev.usage) {
            output = ev.usage.output_tokens || output
          }
        } catch {
          // Ignore malformed event
        }
      }
    }

    const toolCalls = Array.from(blocks.values())
      .filter((b) => b.type === 'tool_use' && b.name)
      .map((b) => {
        let args: Record<string, unknown> = {}
        try {
          args = b.rawJson ? JSON.parse(b.rawJson) : {}
        } catch {
          args = {}
        }
        return {
          id: b.id || `call_${Math.random().toString(36).slice(2, 9)}`,
          name: b.name!,
          args,
        }
      })

    return {
      text,
      reasoning: '',
      toolCalls,
      usage: { input, output, cached, reasoning: 0 },
    }
  }

  private async streamGoogle(params: {
    model: ModelInfo
    messages: LlmConversationItem[]
    tools: LlmToolDef[]
    signal?: AbortSignal
    onTextDelta: (chunk: string) => void
  }): Promise<StreamTurnResult> {
    const apiKey = this.getApiKey('google')
    if (!apiKey) {
      throw new Error('Google Gemini API key is not configured. Add it in Settings or GEMINI_API_KEY env.')
    }

    const systemText = params.messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .filter(Boolean)
      .join('\n\n')

    const rawContents: Array<{ role: 'user' | 'model'; parts: any[] }> = []
    for (const m of params.messages) {
      if (m.role === 'system') continue
      if (m.role === 'assistant') {
        const parts: any[] = []
        if (m.content) parts.push({ text: m.content })
        for (const tc of m.toolCalls || []) {
          parts.push({
            functionCall: { name: tc.name, args: tc.args },
            ...(tc.thoughtSignature ? { thoughtSignature: tc.thoughtSignature } : {}),
          })
        }
        if (parts.length > 0) rawContents.push({ role: 'model', parts })
      } else if (m.role === 'tool') {
        rawContents.push({
          role: 'user',
          parts: [{ functionResponse: { name: m.name, response: { result: m.content } } }],
        })
      } else if (m.content) {
        rawContents.push({ role: 'user', parts: [{ text: m.content }] })
      }
    }

    const contents: Array<{ role: 'user' | 'model'; parts: any[] }> = []
    for (const item of rawContents) {
      const prev = contents[contents.length - 1]
      if (prev && prev.role === item.role) {
        prev.parts.push(...item.parts)
      } else {
        contents.push({ role: item.role, parts: [...item.parts] })
      }
    }

    const body: Record<string, unknown> = {
      contents,
      ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
    }
    const supportsTools = params.model.caps.length === 0 || params.model.caps.includes('tools')
    if (params.tools.length > 0 && supportsTools) {
      body.tools = [
        {
          functionDeclarations: params.tools.map((t) => {
            const cleanSchema = sanitizeGeminiSchema(t.parameters) as Record<string, unknown> | undefined
            return {
              name: t.name,
              description: t.description,
              ...(cleanSchema ? { parameters: cleanSchema } : {}),
            }
          }),
        },
      ]
    }

    const modelName = params.model.modelName.replace(/^models\//, '')
    const url = `${this.getGoogleBaseUrl()}/v1beta/models/${encodeURIComponent(
      modelName
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`

    const res = await this.fetchWithTransientRetry(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: params.signal,
    })

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`)
      throw new Error(ProviderRegistry.parseProviderError('Google Gemini', errText, res.status))
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    const toolCalls: Array<{ id: string; name: string; args: Record<string, unknown>; thoughtSignature?: string }> = []
    let input = 0
    let output = 0
    let cached = 0

    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''

      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        try {
          const parsed = JSON.parse(payload) as any
          const parts = parsed.candidates?.[0]?.content?.parts || []
          for (const part of parts) {
            if (part.text) {
              text += part.text
              params.onTextDelta(part.text)
            }
            if (part.functionCall?.name) {
              toolCalls.push({
                id: `call_${Math.random().toString(36).slice(2, 9)}`,
                name: part.functionCall.name,
                args: (part.functionCall.args || {}) as Record<string, unknown>,
                ...(typeof part.thoughtSignature === 'string' ? { thoughtSignature: part.thoughtSignature } : {}),
              })
            }
          }
          if (parsed.usageMetadata) {
            input = parsed.usageMetadata.promptTokenCount || input
            output = parsed.usageMetadata.candidatesTokenCount || output
            cached = parsed.usageMetadata.cachedContentTokenCount || cached
          }
        } catch {
          // Ignore malformed lines
        }
      }
    }

    return {
      text,
      reasoning: '',
      toolCalls,
      usage: { input, output, cached, reasoning: 0 },
    }
  }
}
