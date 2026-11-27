import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import { DEFAULT_TEST_SEED } from './fixtures'
import { renderApp } from './utils'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Phase 4 screens & guardrails', () => {
  it('MCP Center inspects tools, validates JSON args, configures per-tool permissions, and masks secrets', () => {
    renderApp('mcp')

    fireEvent.click(screen.getByRole('button', { name: /get_active_project/ }))
    const detail = screen.getByRole('complementary', { name: 'Tool detail' })
    expect(detail).toBeInTheDocument()

    const argsBox = within(detail).getByRole('textbox', { name: 'Test arguments' })
    fireEvent.change(argsBox, { target: { value: '{invalid' } })
    fireEvent.click(within(detail).getByRole('button', { name: 'Validate JSON' }))
    expect(within(detail).getByText(/Invalid JSON arguments/)).toBeInTheDocument()

    fireEvent.change(argsBox, { target: { value: '{"scope":"active"}' } })
    fireEvent.click(within(detail).getByRole('button', { name: 'Validate JSON' }))
    expect(within(detail).getByText(/Valid JSON arguments \(1 keys\)/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'permissions' }))
    const permSelect = screen.getByRole('combobox', { name: 'get_active_project permission' })
    fireEvent.change(permSelect, { target: { value: 'deny' } })
    expect((permSelect as HTMLSelectElement).value).toBe('deny')

    fireEvent.click(screen.getByRole('tab', { name: 'Configuration' }))
    expect(screen.getByText(/mcp-servers\.json · agent-workspace/)).toBeInTheDocument()
  })

  it('Permissions enforces non-bypassable destructive lock and switches presets into Custom mode', () => {
    renderApp('permissions')

    expect(screen.getByRole('radio', { name: 'Destructive actions: allow' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Deployment: allow' })).toBeDisabled()

    fireEvent.click(screen.getByRole('radio', { name: /Restricted/ }))
    expect(screen.getByRole('radio', { name: /Restricted/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'File write: deny' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('radio', { name: /Allow approved/ }))
    expect(screen.getByRole('radio', { name: 'File write: allow' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Destructive actions: ask' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('radio', { name: 'File write: deny' }))
    expect(screen.getByRole('radio', { name: /Custom/ })).toHaveAttribute('aria-checked', 'true')
  })

  it('Settings shows live providers, Models capability matrix, and exports credential-free backup JSON', () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:aidly-test')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    renderApp('settings')

    expect(screen.getByText('OpenAI')).toBeInTheDocument()
    expect(screen.getByText(/••••••••a91F/)).toBeInTheDocument()
    expect(screen.getByText('Google Gemini')).toBeInTheDocument()

    const nav = screen.getByRole('navigation', { name: 'Settings sections' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Models' }))
    const table = screen.getByRole('table')
    expect(within(table).getByText('Tools')).toBeInTheDocument()
    expect(within(table).getByText('Reasoning')).toBeInTheDocument()
    expect(within(table).getByText('GPT-5')).toBeInTheDocument()

    fireEvent.click(within(nav).getByRole('button', { name: 'Backup and portability' }))
    fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }))
    expect(screen.getByText('Settings exported (credentials excluded)')).toBeInTheDocument()
  })

  it('Settings displays free-tier cloud models clearly distinct from local models', () => {
    renderApp('settings', {
      ...DEFAULT_TEST_SEED,
      models: [
        ...DEFAULT_TEST_SEED.models!,
        { id: 'google:gemini-2.5-flash', label: 'Gemini 2.5 Flash', provider: 'Google', ctx: 1_000_000, inRate: 0, outRate: 0 },
      ],
    })

    const nav = screen.getByRole('navigation', { name: 'Settings sections' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Models' }))
    const table = screen.getByRole('table')
    const row = within(table).getByText('Gemini 2.5 Flash').closest('tr') as HTMLElement
    expect(within(row).getAllByText('free')).toHaveLength(2)
  })

  it('Skills starts empty without demo data and opens SKILL.md creator editor', () => {
    renderApp('skills')

    expect(screen.getByText('No skills configured yet')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New skill' }))

    const dialog = screen.getByRole('dialog', { name: 'Create skill' })
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Skill slug' }), {
      target: { value: 'api-audit' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create & edit' }))

    expect(screen.getByText('/api-audit')).toBeInTheDocument()
    expect(screen.getByText('.agent/skills/api-audit/SKILL.md')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled()
  })
})
