import { useEffect, useRef, useState } from 'react'
import { StoreProvider, useStore, type StoreTestSeed } from './store'
import { Sidebar } from './shell/Sidebar'
import { Header } from './shell/Header'
import { Inspector } from './shell/Inspector'
import { ApprovalDialog, CommandPalette, Toasts } from './shell/Overlays'
import { Overview } from './screens/Overview'
import { Chat } from './screens/Chat'
import { Working } from './screens/Working'
import { DesignSystem } from './screens/DesignSystem'
import { Projects, Repositories } from './screens/Projects'
import { Mcp } from './screens/Mcp'
import { Skills } from './screens/Skills'
import { Analytics } from './screens/Analytics'
import { Automations } from './screens/Automations'
import { Memory } from './screens/Memory'
import { Instructions } from './screens/Instructions'
import { Permissions } from './screens/Permissions'
import { Settings } from './screens/Settings'

// Below this width the inspector stops docking and floats over the chat instead.
const DOCK_MIN = 1280

function Shell() {
  const s = useStore()
  const [narrow, setNarrow] = useState(() => window.innerWidth < DOCK_MIN)

  useEffect(() => {
    const onResize = () => setNarrow(window.innerWidth < DOCK_MIN)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // Auto-hide the inspector when the viewport shrinks past the dock threshold, and bring it
  // back when there's room again — but only if it was the viewport (not the user) that hid it.
  const autoHidden = useRef(false)
  useEffect(() => {
    if (narrow && s.inspectorOpen) {
      autoHidden.current = true
      s.setInspectorOpen(false)
    } else if (!narrow && autoHidden.current) {
      autoHidden.current = false
      s.setInspectorOpen(true)
    }
  }, [narrow])
  useEffect(() => {
    if (s.inspectorOpen) autoHidden.current = false
  }, [s.inspectorOpen])

  // Keep stateful workspaces mounted after first visit so conversations and running
  // agents survive navigation (they are hidden, not destroyed).
  const [visited, setVisited] = useState<Set<string>>(() => new Set([s.route]))
  useEffect(() => {
    setVisited((v) => (v.has(s.route) ? v : new Set(v).add(s.route)))
  }, [s.route])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (!mod) return
      const k = e.key.toLowerCase()
      if (k === 'k') (e.preventDefault(), s.setPaletteOpen(!s.paletteOpen))
      if (k === 'b') (e.preventDefault(), s.setCollapsed(!s.collapsed))
      if (k === 'i' && s.route === 'chat') (e.preventDefault(), s.setInspectorOpen(!s.inspectorOpen))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [s])

  const r = s.route
  return (
    <div className="flex h-full min-w-[1100px] overflow-hidden bg-bg text-fg">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <div className="relative flex min-h-0 flex-1">
          <main className="min-w-0 flex-1">
            {r === 'overview' && <Overview />}
            {(r === 'chat' || visited.has('chat')) && (
              <div className={r === 'chat' ? 'contents' : 'hidden'}>
                <Chat />
              </div>
            )}
            {(r === 'working' || visited.has('working')) && (
              <div className={r === 'working' ? 'contents' : 'hidden'}>
                <Working />
              </div>
            )}
            {r === 'design' && <DesignSystem />}
            {r === 'projects' && <Projects />}
            {r === 'repositories' && <Repositories />}
            {r === 'mcp' && <Mcp />}
            {r === 'skills' && <Skills />}
            {r === 'analytics' && <Analytics />}
            {r === 'automations' && <Automations />}
            {r === 'memory' && <Memory />}
            {r === 'instructions' && <Instructions />}
            {r === 'permissions' && <Permissions />}
            {r === 'settings' && <Settings />}
          </main>
          {r === 'chat' && s.inspectorOpen && <Inspector overlay={narrow} />}
        </div>
      </div>
      <CommandPalette />
      <ApprovalDialog />
      <Toasts />
    </div>
  )
}

export default function App({ testSeed }: { testSeed?: StoreTestSeed } = {}) {
  return (
    <StoreProvider testSeed={testSeed}>
      <Shell />
    </StoreProvider>
  )
}
