import { describe, expect, it } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { navTo, renderApp, sidebar } from './utils'

describe('approval journey', () => {
  it('destructive actions: Deny is primary and session-wide approval is disabled', () => {
    renderApp('overview')
    fireEvent.click(screen.getAllByRole('button', { name: 'Review' })[0]) // APR-31 · critical
    const d = screen.getByRole('dialog', { name: 'Approval required' })
    expect(within(d).getByText('Run database migration')).toBeInTheDocument()
    expect(within(d).getByText(/pnpm prisma migrate deploy/)).toBeInTheDocument()
    expect(within(d).getByRole('button', { name: /Deny/ }).className).toMatch(/bg-action-strong/)
    expect(within(d).getByRole('button', { name: /Allow for session/ })).toBeDisabled()
  })

  it('a decision made in Overview updates badges and the chat card', () => {
    renderApp('overview')
    fireEvent.click(screen.getAllByRole('button', { name: 'Review' })[1]) // APR-30 · git push
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Allow once/ }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(sidebar().getByRole('button', { name: /Permissions, 1 pending/ })).toBeInTheDocument()

    act(() => navTo('Chats'))
    expect(screen.getByText(/Push branch to remote — approved/)).toBeInTheDocument()
    expect(screen.getByText('Allowed once')).toBeInTheDocument()
    expect(screen.queryByText(/Approval required · Push branch/)).not.toBeInTheDocument()
  })
})
