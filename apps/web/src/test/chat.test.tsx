import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'
import { navTo, renderApp, widgetCost } from './utils'

const send = (text: string) => {
  const box = screen.getByRole('textbox', { name: 'Message' })
  fireEvent.change(box, { target: { value: text } })
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
}
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms))
const status = () => within(screen.getByRole('status', { name: 'Execution state' }))

describe('chat workspace', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('send → tool call → response, and usage updates', () => {
    renderApp('chat')
    const before = screen.getByRole('button', { name: 'Open session usage' }).textContent
    send('Summarize the ledger module')
    expect(screen.getByText('Summarize the ledger module')).toBeInTheDocument()
    expect(status().getByText('Generating')).toBeInTheDocument()
    for (let i = 0; i < 4; i++) advance(900)
    expect(status().getByText('Completed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open session usage' }).textContent).not.toBe(before)
  })

  it('does not send while an IME is composing', () => {
    renderApp('chat')
    const box = screen.getByRole('textbox', { name: 'Message' })
    fireEvent.change(box, { target: { value: 'にほんご' } })
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true })
    expect(box).toHaveValue('にほんご')
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(box).toHaveValue('')
  })

  it('risky requests stop for approval instead of executing', () => {
    renderApp('chat')
    send('Now run the migration')
    for (let i = 0; i < 3; i++) advance(900)
    expect(screen.getByText(/Approval required · Run database migration/)).toBeInTheDocument()
    expect(status().getByText('Waiting for approval')).toBeInTheDocument()
  })

  it('conversation survives navigating away and back', () => {
    renderApp('chat')
    send('Keep this message')
    act(() => navTo('Overview'))
    act(() => navTo('Chats'))
    expect(screen.getByText('Keep this message')).toBeInTheDocument()
  })

  it('summary tree opens the original message', () => {
    renderApp('chat')
    fireEvent.click(screen.getByRole('button', { name: 'Expand S2.1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand S1.1' }))
    fireEvent.click(screen.getByRole('button', { name: 'Where is posting logic?' }))
    expect(screen.getByRole('dialog', { name: 'Original message' })).toHaveTextContent('actually post entries')
  })

  it('usage details lands on Sessions and the cost breakdown adds up to the widget', () => {
    renderApp('chat')
    fireEvent.click(screen.getByRole('button', { name: 'Open session usage' }))
    fireEvent.click(screen.getByRole('button', { name: 'Usage details' }))
    expect(screen.getByRole('tab', { name: 'sessions' })).toHaveAttribute('aria-selected', 'true')
    fireEvent.click(screen.getByText('SES-000124'))
    const total = screen.getByText(/^Total · /).nextElementSibling!.textContent
    expect(total).toBe(widgetCost())
  })
})
