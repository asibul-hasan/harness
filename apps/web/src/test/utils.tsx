import { render, screen, within } from '@testing-library/react'
import App from '../App'
import type { Route } from '../data'
import type { StoreTestSeed } from '../store'
import { DEFAULT_TEST_SEED } from './fixtures'

export function renderApp(route: Route = 'chat', testSeed: StoreTestSeed | null = DEFAULT_TEST_SEED) {
  localStorage.setItem('forge:route', JSON.stringify(route))
  return render(<App testSeed={testSeed ?? undefined} />)
}

export const sidebar = () => within(screen.getByRole('complementary', { name: 'Primary' }))
export const navTo = (label: string) => sidebar().getByRole('button', { name: new RegExp('^' + label) }).click()
export const widgetCost = () => screen.getByRole('button', { name: 'Open session usage' }).textContent!.match(/\$[\d.]+/)![0]
