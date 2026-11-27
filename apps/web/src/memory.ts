// Memory, summary tree, and instruction conflict-detection utilities.
// Runtime entries and layers are supplied by the Aidly AI daemon.

import type { Route } from './data'

export type ContextPart = {
  k: string
  t: number
  c: string
  src: string
  origin: { route: Route; ref: string }
  sample: string
}

export type MemNode = {
  id: string
  title: string
  level: string
  tokens: number
  inCtx: boolean
  children?: MemNode[]
  text?: string
  who?: string
  summary?: string
  compacted?: string
}

export type MemoryEntry = {
  id: string
  text: string
  project: string
  source: string
  kind: 'fact' | 'decision' | 'preference' | 'constraint'
  pinned: boolean
  uses: number
  added: string
}

export type InstructionLayer = {
  id: 'global' | 'project' | 'path' | 'session'
  name: string
  file: string
  scope: string
  body: string
}

export type Conflict = {
  winner: { layer: string; text: string }
  loser: { layer: string; text: string }
  subject: string
}

export const rulesOf = (body: string) =>
  body
    .split('\n')
    .map((l) => l.replace(/^[-*]\s*/, '').trim())
    .filter(Boolean)

/**
 * Detects "never X" in a higher-precedence layer contradicting "use X" in a lower one.
 * The higher layer wins; the lower rule is marked overridden.
 */
export function detectConflicts(layers: { id: string; name: string; body: string }[]): Conflict[] {
  const out: Conflict[] = []
  layers.forEach((hi, hiIdx) => {
    for (const rule of rulesOf(hi.body)) {
      const m = rule.match(/never (\w+)/i)
      if (!m) continue
      const subject = m[1].toLowerCase()
      layers.slice(0, hiIdx).forEach((lo) => {
        for (const lr of rulesOf(lo.body)) {
          if (new RegExp(`\\buse ${subject}\\b`, 'i').test(lr)) {
            out.push({ winner: { layer: hi.name, text: rule }, loser: { layer: lo.name, text: lr }, subject })
          }
        }
      })
    }
  })
  return out
}
