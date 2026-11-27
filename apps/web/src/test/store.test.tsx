import { describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { StoreProvider, useStore } from '../store'
import { fmt } from '../data'
import { DEFAULT_TEST_SEED, TEST_APPROVALS } from './fixtures'

const cleanWrapper = ({ children }: { children: ReactNode }) => <StoreProvider>{children}</StoreProvider>
const seededWrapper = ({ children }: { children: ReactNode }) => (
  <StoreProvider testSeed={DEFAULT_TEST_SEED}>{children}</StoreProvider>
)

describe('clean production bootstrap', () => {
  it('boots with zero demo projects, tasks, approvals, automations, or fake token counters', () => {
    const { result } = renderHook(() => useStore(), { wrapper: cleanWrapper })
    expect(result.current.projects).toHaveLength(0)
    expect(result.current.tasks).toHaveLength(0)
    expect(result.current.pending).toHaveLength(0)
    expect(result.current.automations).toHaveLength(0)
    expect(result.current.audit).toHaveLength(0)
    expect(result.current.sessionsForUi).toHaveLength(0)
    expect(result.current.liveMcpServers).toHaveLength(0)
    expect(result.current.liveProviders).toHaveLength(0)
    expect(result.current.usage.input).toBe(0)
    expect(result.current.usage.output).toBe(0)
    expect(result.current.usage.lifetime).toBe(0)
  })
})

describe('usage math', () => {
  it('formats token counts', () => {
    expect(fmt(950)).toBe('950')
    expect(fmt(124_800)).toBe('124.8K')
    expect(fmt(18_420_000)).toBe('18.42M')
  })

  it('cost = main session (fresh + cached at 10% + output) + child agents', () => {
    const { result } = renderHook(() => useStore(), { wrapper: seededWrapper })
    const { usage: u, model: m, childModel: c } = result.current
    const main = ((u.input - u.cached) * m.inRate + u.cached * m.inRate * 0.1 + u.output * m.outRate) / 1e6
    const child = (u.children * 0.85 * c.inRate + u.children * 0.15 * c.outRate) / 1e6
    expect(result.current.mainCost).toBeCloseTo(main, 10)
    expect(result.current.childCost).toBeCloseTo(child, 10)
    expect(result.current.cost).toBeCloseTo(main + child, 10)
  })

  it('context % is relative to the selected model window, not lifetime tokens', () => {
    const { result } = renderHook(() => useStore(), { wrapper: seededWrapper })
    act(() => result.current.setModelId('claude-sonnet'))
    expect(result.current.ctxPct).toBe(Math.round((result.current.usage.context / 200_000) * 100))
    expect(result.current.ctxPct).not.toBe(Math.round((result.current.usage.lifetime / 200_000) * 100))
  })

  it('lifetime usage only grows', () => {
    const { result } = renderHook(() => useStore(), { wrapper: seededWrapper })
    const before = result.current.usage.lifetime
    act(() => result.current.addUsage({ input: 1000, output: 200 }))
    expect(result.current.usage.lifetime).toBe(before + 1200)
  })
})

describe('approvals', () => {
  it('pending is derived from decisions', () => {
    const { result } = renderHook(() => useStore(), { wrapper: seededWrapper })
    expect(result.current.pending).toHaveLength(TEST_APPROVALS.length)
    act(() => result.current.resolveApproval('APR-30', 'deny'))
    expect(result.current.pending.map((a) => a.id)).not.toContain('APR-30')
    expect(result.current.decisions['APR-30']).toBe('deny')
  })

  it('repeat requests get distinct ids so they are tracked separately', () => {
    const { result } = renderHook(() => useStore(), { wrapper: seededWrapper })
    let a = '', b = ''
    act(() => void (a = result.current.requestApproval(TEST_APPROVALS[0])))
    act(() => void (b = result.current.requestApproval(TEST_APPROVALS[0])))
    expect(a).not.toBe(b)
    expect(result.current.pending.filter((p) => p.action === TEST_APPROVALS[0].action).length).toBeGreaterThanOrEqual(3)
  })
})
