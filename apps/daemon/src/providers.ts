import * as fs from 'node:fs'
import * as path from 'node:path'
import type { DaemonConfig } from './config.js'
import type { SettingsStore } from './settings-store.js'
import type { ModelInfo, ProviderId, ProviderSummary } from './types.js'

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
      toolCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }>
    }
  | { role: 'tool'; toolCallId: string; name: string; content: string }

export interface StreamTurnResult {
  text: string
  reasoning: string
  toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }>
  usage: { input: number; output: number; cached: number; reasoning: number }
}

const CLOUD_MODELS: ModelInfo[] = [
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
    id: 'claude-sonnet',
    providerId: 'anthropic',
    provider: 'Anthropic',
    modelName: 'claude-sonnet-4-5',
    label: 'Claude Sonnet 4.5',
    ctx: 200_000,
    inRate: 3,
    outRate: 15,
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
    caps: ['tools', 'vision', 'reasoning'],
  },
]

const FALLBACK_OLLAMA_MODEL: ModelInfo = {
  id: 'ollama:qwen3-coder',
  providerId: 'ollama',
  provider: 'Ollama (local)',
  modelName: 'qwen3-coder',
  label: 'Qwen3 Coder (local)',
  ctx: 128_000,
  inRate: 0,
  outRate: 0,
  caps: ['tools'],
  local: true,
}

export class ProviderRegistry {
  private keysFile: string

  constructor(
    private config: DaemonConfig,
    private settingsStore?: SettingsStore
  ) {
    this.keysFile = path.join(this.config.dataDir, 'provider-keys.json')
  }

  private getOllamaUrl(): string {
    return (this.settingsStore?.getSettings().ollamaBaseUrl || this.config.ollamaBaseUrl).replace(/\/$/, '')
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
    return { keyHint: trimmed ? trimmed.slice(-4) : null }
  }

  public deleteProviderKey(providerId: ProviderId): void {
    this.saveProviderKey(providerId, '')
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
        const data = (await res.json()) as { models?: unknown[] }
        const count = Array.isArray(data.models) ? data.models.length : 0
        return {
          ok: true,
          latencyMs: Date.now() - t0,
          modelCount: count,
          message: `Ollama connected (${count} model${count === 1 ? '' : 's'})`,
        }
      }

      const apiKey = candidateKey?.trim() || this.getApiKey(providerId)
      if (!apiKey) {
        return { ok: false, latencyMs: 0, modelCount: 0, message: 'No API key configured' }
      }

      if (providerId === 'openai') {
        const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
        const res = await fetch(`${base}/models`, {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: ac.signal,
        })
        if (!res.ok) {
          return { ok: false, latencyMs: Date.now() - t0, modelCount: 0, message: `OpenAI HTTP ${res.status}` }
        }
        const data = (await res.json()) as { data?: unknown[] }
        const count = Array.isArray(data.data) ? data.data.length : 0
        return { ok: true, latencyMs: Date.now() - t0, modelCount: count, message: `OpenAI verified (${count} models)` }
      }

      if (providerId === 'anthropic') {
        const res = await fetch('https://api.anthropic.com/v1/models', {
          headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          signal: ac.signal,
        })
        if (!res.ok) {
          return { ok: false, latencyMs: Date.now() - t0, modelCount: 0, message: `Anthropic HTTP ${res.status}` }
        }
        const data = (await res.json()) as { data?: unknown[] }
        const count = Array.isArray(data.data) ? data.data.length : 0
        return { ok: true, latencyMs: Date.now() - t0, modelCount: count, message: `Anthropic verified (${count} models)` }
      }

      if (providerId === 'google') {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
          { signal: ac.signal }
        )
        if (!res.ok) {
          return { ok: false, latencyMs: Date.now() - t0, modelCount: 0, message: `Google Gemini HTTP ${res.status}` }
        }
        const data = (await res.json()) as { models?: unknown[] }
        const count = Array.isArray(data.models) ? data.models.length : 0
        return { ok: true, latencyMs: Date.now() - t0, modelCount: count, message: `Gemini verified (${count} models)` }
      }

      return { ok: false, latencyMs: 0, modelCount: 0, message: `Unsupported provider '${providerId}'` }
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
        return { ok: false, models: [FALLBACK_OLLAMA_MODEL], error: `HTTP ${res.status}` }
      }
      const data = (await res.json()) as {
        models?: Array<{
          name: string
          details?: { context_length?: number }
          capabilities?: string[]
        }>
      }
      const list = (data.models || []).map((m) => ({
        id: `ollama:${m.name}`,
        providerId: 'ollama' as const,
        provider: 'Ollama (local)',
        modelName: m.name,
        label: `${m.name} (Ollama)`,
        ctx: m.details?.context_length || 128_000,
        inRate: 0,
        outRate: 0,
        caps: m.capabilities || ['tools'],
        local: true,
      }))
      return { ok: true, models: list.length > 0 ? list : [FALLBACK_OLLAMA_MODEL] }
    } catch (err: any) {
      return {
        ok: false,
        models: [FALLBACK_OLLAMA_MODEL],
        error: err?.message || 'Ollama not reachable',
      }
    }
  }

  public async listProvidersAndModels(): Promise<{
    providers: ProviderSummary[]
    models: ModelInfo[]
  }> {
    const ollama = await this.fetchOllamaModels()
    const openaiKey = this.getApiKey('openai')
    const anthropicKey = this.getApiKey('anthropic')
    const googleKey = this.getApiKey('google')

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
        status: openaiKey ? 'ready' : 'not_configured',
        endpoint: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
        keyHint: openaiKey ? openaiKey.slice(-4) : null,
        local: false,
        models: CLOUD_MODELS.filter((m) => m.providerId === 'openai'),
      },
      {
        id: 'anthropic',
        name: 'Anthropic',
        status: anthropicKey ? 'ready' : 'not_configured',
        endpoint: 'https://api.anthropic.com/v1',
        keyHint: anthropicKey ? anthropicKey.slice(-4) : null,
        local: false,
        models: CLOUD_MODELS.filter((m) => m.providerId === 'anthropic'),
      },
      {
        id: 'google',
        name: 'Google Gemini',
        status: googleKey ? 'ready' : 'not_configured',
        endpoint: 'https://generativelanguage.googleapis.com',
        keyHint: googleKey ? googleKey.slice(-4) : null,
        local: false,
        models: CLOUD_MODELS.filter((m) => m.providerId === 'google'),
      },
    ]

    const models = [...ollama.models, ...CLOUD_MODELS]
    return { providers, models }
  }

  public async resolveModel(modelId?: string): Promise<ModelInfo> {
    const { models, providers } = await this.listProvidersAndModels()
    const targetId = modelId || this.settingsStore?.getSettings().roleModels.chat
    if (targetId) {
      const exact = models.find((m) => m.id === targetId || m.modelName === targetId)
      if (exact) return exact
    }
    const ollama = providers.find((p) => p.id === 'ollama')
    if (ollama?.status === 'connected' && ollama.models.length > 0) {
      return ollama.models[0]
    }
    for (const pid of ['google', 'openai', 'anthropic'] as const) {
      const p = providers.find((x) => x.id === pid)
      if (p?.status === 'ready' && p.models.length > 0) return p.models[0]
    }
    return models[0]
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
  }): Promise<StreamTurnResult> {
    const apiKey = this.getApiKey('openai')
    if (!apiKey) {
      throw new Error('OpenAI API key is not configured. Add it in Settings or OPENAI_API_KEY env.')
    }
    const baseUrl = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '')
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

    const res = await fetch(`${baseUrl}/chat/completions`, {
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
      throw new Error(`OpenAI error (${res.status}): ${errText}`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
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
      reasoning: '',
      toolCalls,
      usage: {
        input: input || Math.round(JSON.stringify(oaiMessages).length / 4),
        output: output || Math.max(1, Math.round(text.length / 4)),
        cached,
        reasoning,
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

    const nonSystem = params.messages
      .filter((m) => m.role !== 'system')
      .map((m) => {
        if (m.role === 'assistant' && m.toolCalls && m.toolCalls.length > 0) {
          const blocks: any[] = []
          if (m.content) blocks.push({ type: 'text', text: m.content })
          for (const tc of m.toolCalls) {
            blocks.push({ type: 'tool_use', id: tc.id, name: tc.name, input: tc.args })
          }
          return { role: 'assistant', content: blocks }
        }
        if (m.role === 'tool') {
          return {
            role: 'user',
            content: [{ type: 'tool_result', tool_use_id: m.toolCallId, content: m.content }],
          }
        }
        return { role: m.role, content: m.content }
      })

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

    const res = await fetch('https://api.anthropic.com/v1/messages', {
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
      throw new Error(`Anthropic error (${res.status}): ${errText}`)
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
      .join('\n\n')

    const contents = params.messages
      .filter((m) => m.role !== 'system')
      .map((m) => {
        if (m.role === 'assistant') {
          const parts: any[] = []
          if (m.content) parts.push({ text: m.content })
          for (const tc of m.toolCalls || []) {
            parts.push({ functionCall: { name: tc.name, args: tc.args } })
          }
          return { role: 'model', parts }
        }
        if (m.role === 'tool') {
          return {
            role: 'user',
            parts: [{ functionResponse: { name: m.name, response: { result: m.content } } }],
          }
        }
        return { role: 'user', parts: [{ text: m.content }] }
      })

    const body: Record<string, unknown> = {
      contents,
      ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
    }
    if (params.tools.length > 0) {
      body.tools = [
        {
          functionDeclarations: params.tools.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          })),
        },
      ]
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model.modelName
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: params.signal,
    })

    if (!res.ok || !res.body) {
      const errText = await res.text().catch(() => `HTTP ${res.status}`)
      throw new Error(`Google Gemini error (${res.status}): ${errText}`)
    }

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    const toolCalls: Array<{ id: string; name: string; args: Record<string, unknown> }> = []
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
