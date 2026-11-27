import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// jsdom doesn't implement scrolling APIs used by the chat timeline and palette.
Element.prototype.scrollTo = function () {}
Element.prototype.scrollIntoView = function () {}

// Desktop viewport (the app docks the inspector at ≥1280px).
Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1440 })

beforeEach(() => {
  localStorage.clear()
  document.documentElement.className = ''
})
afterEach(() => cleanup())
