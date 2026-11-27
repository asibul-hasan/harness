import { render, screen, within } from '@testing-library/react'
import App from '../App'
import type { Route } from '../data'

export function renderApp(route: Route = 'chat') {
  localStorage.setItem('forge:route', JSON.stringify(route))
  return render(<App />)
}

export const sidebar = () => within(screen.getByRole('complementary', { name: 'Primary' }))
export const navTo = (label: string) => sidebar().getByRole('button', { name: new RegExp('^' + label) }).click()
export const widgetCost = () => screen.getByRole('button', { name: 'Open session usage' }).textContent!.match(/\$[\d.]+/)![0]
