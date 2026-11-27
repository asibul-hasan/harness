import { describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { draftFromText, insert, make, move, countActions } from '../screens/automations/flow'
import { detectConflicts } from '../memory'
import { TEST_INSTRUCTION_LAYERS } from './fixtures'
import { navTo, renderApp, sidebar } from './utils'

describe('workflow engine', () => {
  it('inserts into condition branches and never moves steps above the trigger', () => {
    const trig = make('trigger', 'manual', 'Manual', '')
    const cond = make('condition', 'condition', 'If', 'x')
    const a = make('action', 'notify', 'Notify', '')
    let nodes = insert(insert([trig], null, cond), { cond: cond.id, branch: 'yes' }, a)
    expect(nodes[1].yes?.[0].id).toBe(a.id)
    expect(countActions(nodes)).toBe(2)
    nodes = move(nodes, cond.id, -1)
    expect(nodes[0].kind).toBe('trigger')
  })

  it('drafts a workflow from natural language', () => {
    const d = draftFromText('Every night audit dependencies and if critical, open an issue')
    expect(d.nodes[0]).toMatchObject({ kind: 'trigger', type: 'schedule' })
    expect(d.nodes.some((n) => n.type === 'skill' && n.detail === '/dependency-audit')).toBe(true)
    const cond = d.nodes.find((n) => n.kind === 'condition')!
    expect(cond.yes?.[0].detail).toBe('github.create_issue')
    expect(draftFromText('When a pull request opens, review it').nodes[0].type).toBe('github')
  })
})

describe('instruction conflicts', () => {
  it('flags a lower layer rule overridden by a higher "never" rule', () => {
    const c = detectConflicts(TEST_INSTRUCTION_LAYERS)
    expect(c).toHaveLength(1)
    expect(c[0]).toMatchObject({ subject: 'npm', winner: { layer: 'Project · aidly-workbench' }, loser: { layer: 'Global' } })
  })
})

describe('automation journey (prototype flow 5)', () => {
  it('create → trigger → actions → permissions → save → enable', () => {
    renderApp('automations')
    fireEvent.click(screen.getByRole('button', { name: 'Create automation' }))
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Schedule' }))
    fireEvent.click(screen.getByRole('button', { name: 'Run skill' }))
    fireEvent.click(screen.getByRole('button', { name: 'MCP tool' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Automation name' }), { target: { value: 'QA nightly check' } })
    const approval = screen.getByRole('switch', { name: 'Write actions need approval' })
    expect(approval).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    const card = screen.getByText('QA nightly check').closest('div.rounded-xl') as HTMLElement
    expect(within(card).getByText('Paused')).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('switch', { name: 'Enable QA nightly check' }))
    expect(within(card).getByText('Active')).toBeInTheDocument()
  })

  it('natural-language draft fills the canvas with a conditional branch', () => {
    renderApp('automations')
    fireEvent.click(screen.getByRole('button', { name: 'Describe one' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Describe automation' }), { target: { value: 'Every night audit dependencies and if critical, open an issue' } })
    fireEvent.click(screen.getByRole('button', { name: 'Generate draft' }))
    expect(screen.getByRole('button', { name: 'If critical findings: result.critical > 0' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'MCP tool: github.create_issue' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save & enable' })).toBeEnabled()
  })
})

describe('security & permissions', () => {
  it('decisions land in the audit log and the queue shrinks', () => {
    renderApp('permissions')
    const queue = () => screen.getByText('Approval queue').closest('section') as HTMLElement
    expect(within(queue()).getAllByRole('button', { name: 'Review' })).toHaveLength(2)
    fireEvent.click(within(queue()).getAllByRole('button', { name: 'Review' })[1])
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Allow once/ }))
    expect(within(queue()).getAllByRole('button', { name: 'Review' })).toHaveLength(1)
    const firstRow = screen.getByText('Audit log').closest('section')!.querySelector('tbody tr') as HTMLElement
    expect(firstRow).toHaveTextContent('Push branch to remote')
    expect(firstRow).toHaveTextContent('Allowed once')
    expect(sidebar().getByRole('button', { name: /Permissions, 1 pending/ })).toBeInTheDocument()
  })

  it('destructive categories cannot be set to Allow; editing switches to Custom', () => {
    renderApp('permissions')
    expect(screen.getByRole('radio', { name: 'Destructive actions: allow' })).toBeDisabled()
    expect(screen.getByRole('radio', { name: 'Deployment: allow' })).toBeDisabled()
    fireEvent.click(screen.getByRole('radio', { name: 'Terminal: deny' }))
    expect(screen.getByRole('radio', { name: /^Custom/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('radio', { name: 'Terminal: deny' })).toHaveAttribute('aria-checked', 'true')
  })

  it('dialog variant previews do not change real state', () => {
    renderApp('permissions')
    fireEvent.click(screen.getByRole('button', { name: 'Normal' }))
    const d = screen.getByRole('dialog', { name: 'Approval required' })
    expect(within(d).getByText('Read · low risk')).toBeInTheDocument()
    expect(within(d).getByRole('button', { name: /Allow for session/ })).toBeEnabled()
    fireEvent.click(within(d).getByRole('button', { name: /Allow once/ }))
    expect(sidebar().getByRole('button', { name: /Permissions, 2 pending/ })).toBeInTheDocument()
  })
})

describe('memory & instructions', () => {
  it('context inspector traces project instructions to the Instructions layer', () => {
    renderApp('memory')
    fireEvent.click(screen.getByRole('tab', { name: 'Context Inspector' }))
    fireEvent.click(screen.getByRole('button', { name: 'Trace to source' }))
    expect(screen.getByRole('heading', { name: 'Instructions & Rules', level: 1 })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Project · aidly-workbench instructions' })).toHaveValue(TEST_INSTRUCTION_LAYERS[1].body)
  })

  it('resolving a conflict in the editor clears the warning', () => {
    renderApp('instructions')
    expect(screen.getByText('1 conflict')).toBeInTheDocument()
    act(() => screen.getByRole('button', { name: /Global/ }).click())
    const editor = screen.getByRole('textbox', { name: 'Global instructions' })
    fireEvent.change(editor, { target: { value: TEST_INSTRUCTION_LAYERS[0].body.replace('- Use npm for installs.', '') } })
    expect(screen.getByText('No conflicts')).toBeInTheDocument()
  })

  it('summary tree zooms from a summary to its original messages', () => {
    renderApp('memory')
    fireEvent.click(screen.getByRole('tab', { name: 'Summary Tree' }))
    expect(screen.getByText(/Mapped src\/ledger/)).toBeInTheDocument()
    fireEvent.click(screen.getAllByText(/Where does the ledger actually post entries/)[0])
    expect(screen.getByRole('dialog', { name: 'Original message' })).toBeInTheDocument()
  })

  it('adds a project memory entry scoped to the active project', () => {
    renderApp('memory')
    fireEvent.change(screen.getByRole('textbox', { name: 'New memory entry' }), { target: { value: 'Invoices are immutable once sent' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByText('Invoices are immutable once sent')).toBeInTheDocument()
    expect(screen.getByText('mem://personal/prj-main')).toBeInTheDocument()
  })
})

describe('settings & providers', () => {
  it('stores a replaced key in the keychain and only ever shows the last 4 characters', () => {
    renderApp('settings')
    fireEvent.click(screen.getAllByRole('button', { name: 'Replace key' })[0])
    const input = screen.getByLabelText('API key')
    expect(input).toHaveAttribute('type', 'password')
    fireEvent.change(input, { target: { value: 'sk-test-SECRET-9Z8Y' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save to keychain' }))
    expect(screen.queryByText(/SECRET/)).not.toBeInTheDocument()
    expect(screen.getByText(/••••••••9Z8Y/)).toBeInTheDocument()
  })

  it('chat default model in Settings drives the header model selector', () => {
    renderApp('settings')
    fireEvent.click(screen.getByRole('button', { name: 'Models' }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Chat default model' }), { target: { value: 'claude-sonnet' } })
    expect(screen.getByRole('button', { name: /^Model: Claude Sonnet 4\.5/ })).toBeInTheDocument()
  })

  it('theme can follow the system', () => {
    renderApp('settings')
    fireEvent.click(screen.getByRole('button', { name: 'Appearance' }))
    fireEvent.click(screen.getByRole('radio', { name: 'System' }))
    expect(localStorage.getItem('forge:theme')).toBe('"system"')
  })
})

describe('all routes are built', () => {
  it('no screen shows a placeholder', () => {
    renderApp('overview')
    for (const r of ['Automations', 'Memory', 'Instructions', 'Permissions', 'Settings']) {
      act(() => navTo(r))
      expect(screen.queryByText(/Milestone \d/)).not.toBeInTheDocument()
    }
  })
})
