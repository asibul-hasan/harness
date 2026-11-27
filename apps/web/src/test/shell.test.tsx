import { describe, expect, it } from 'vitest'
import { act, fireEvent, screen } from '@testing-library/react'
import { navTo, renderApp, sidebar } from './utils'

describe('application shell', () => {
  it('collapses the sidebar and remembers the preference', () => {
    renderApp('overview')
    fireEvent.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(localStorage.getItem('forge:sidebar-collapsed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
  })

  it('toggles theme on the document root', () => {
    renderApp('overview')
    expect(document.documentElement).toHaveClass('dark')
    fireEvent.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement).not.toHaveClass('dark')
  })

  it('opens the command palette with Ctrl+K and navigates with Enter', () => {
    renderApp('overview')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    const input = screen.getByRole('textbox', { name: 'Command search' })
    fireEvent.change(input, { target: { value: 'Working' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Working', level: 1 })).toBeInTheDocument()
  })

  it('closes a modal with Escape even when focus is outside it', () => {
    renderApp('overview')
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(screen.getByRole('dialog', { name: 'Command palette' })).toBeInTheDocument()
    ;(document.activeElement as HTMLElement)?.blur()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument()
  })

  it('sidebar badges reflect live state', () => {
    renderApp('overview')
    expect(sidebar().getByRole('button', { name: /Permissions, 2 pending/ })).toBeInTheDocument()
    expect(sidebar().getByRole('button', { name: /Working, 2 active/ })).toBeInTheDocument()
  })

  it('every visible button has an accessible name on every built screen', () => {
    renderApp('overview')
    for (const r of ['Overview', 'Chats', 'Working', 'Automations', 'Projects', 'Repositories', 'MCP Servers', 'Skills', 'Memory', 'Instructions', 'Usage', 'Permissions', 'Settings', 'Design System']) {
      act(() => navTo(r))
      const unnamed = screen
        .getAllByRole('button')
        .filter((b) => !b.closest('.hidden'))
        .filter((b) => !(b.getAttribute('aria-label') || b.textContent?.trim() || b.getAttribute('title')))
      expect(unnamed, `unnamed buttons on ${r}`).toHaveLength(0)
    }
  })
})

describe('keyboard support', () => {
  it('popover: focus moves in, arrows move between items, Escape returns focus to trigger', () => {
    renderApp('chat')
    const trigger = screen.getByRole('button', { name: /^Model:/ })
    trigger.focus()
    fireEvent.click(trigger)
    const first = document.activeElement as HTMLElement
    expect(first.closest('.animate-forge-in')).not.toBeNull()
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    expect(document.activeElement).not.toBe(first)
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(document.activeElement).toBe(trigger)
  })

  it('modal: focus moves inside and returns to the opener on close', () => {
    renderApp('overview')
    const opener = screen.getAllByRole('button', { name: 'Review' })[0]
    opener.focus()
    fireEvent.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Approval required' })
    expect(dialog.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(document.activeElement).toBe(opener)
  })

  it('tabs: arrow keys change the selected tab and move focus', () => {
    renderApp('working')
    const board = screen.getByRole('tab', { name: 'Board' })
    board.focus()
    fireEvent.keyDown(board, { key: 'ArrowRight' })
    const list = screen.getByRole('tab', { name: 'List' })
    expect(list).toHaveAttribute('aria-selected', 'true')
    expect(document.activeElement).toBe(list)
  })
})
