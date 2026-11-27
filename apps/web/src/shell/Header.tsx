import { Bell, ChevronDown, ChevronRight, Cpu, Moon, PanelRight, Search, Shield, Sun, Zap } from 'lucide-react'
import { type Route } from '../data'
import { useStore } from '../store'
import { cx, IconButton, Kbd } from '../ui'
import { MenuItem, Popover } from './Popover'
import { TokenWidget } from './TokenWidget'

export const ROUTE_LABEL: Record<Route, string> = {
  overview: 'Overview',
  chat: 'Chats',
  working: 'Working',
  automations: 'Automations',
  projects: 'Projects',
  repositories: 'Repositories',
  mcp: 'MCP Center',
  skills: 'Skills',
  memory: 'Memory & Context',
  instructions: 'Instructions & Rules',
  analytics: 'Usage & Analytics',
  permissions: 'Security & Permissions',
  settings: 'Settings & Providers',
  design: 'Design System',
}

function Pill({
  icon,
  label,
  value,
  open,
  onClick,
  compact,
}: {
  icon: React.ReactNode
  label: string
  value: string
  open: boolean
  onClick: () => void
  compact?: boolean
}) {
  return (
    <button
      onClick={onClick}
      aria-expanded={open}
      aria-label={`${label}: ${value}`}
      title={`${label}: ${value}`}
      className={cx(
        'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] transition-colors [&>svg:first-child]:size-3.5 [&>svg:first-child]:text-muted',
        open ? 'bg-surface-2' : 'hover:bg-hover'
      )}
    >
      {icon}
      <span className={cx('font-medium', compact && 'hidden xl:inline')}>{value}</span>
      <ChevronDown className="size-3 text-muted" />
    </button>
  )
}

export function Header() {
  const s = useStore()
  const showInspectorToggle = s.route === 'chat'
  const chatTitle = s.activeSession?.title || s.sessionsForUi[0]?.title || 'New session'

  return (
    <header className="relative z-40 flex h-15 shrink-0 items-center gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]">
        <span className="flex shrink-0 items-center gap-1.5 rounded-md bg-surface-2 px-2 py-1 text-[12px] font-medium">
          <span className="size-2 rounded-sm" style={{ background: s.project.color }} />
          {s.project.name}
        </span>
        <ChevronRight className="size-3.5 shrink-0 text-muted" />
        <span className={cx('truncate', s.route === 'chat' ? 'text-muted' : 'font-medium')}>
          {ROUTE_LABEL[s.route]}
        </span>
        {s.route === 'chat' && (
          <>
            <ChevronRight className="size-3.5 shrink-0 text-muted" />
            <span className="truncate font-medium">{chatTitle}</span>
          </>
        )}
      </nav>

      {/* Center: model, mode, permissions */}
      <div className="flex items-center gap-0.5 rounded-xl border border-line bg-surface p-0.5">
        <Popover
          align="center"
          className="w-72"
          trigger={({ open, toggle }) => (
            <Pill icon={<Cpu />} label="Model" value={s.model.label} open={open} onClick={toggle} />
          )}
        >
          {(close) => (
            <>
              <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Model · active providers ({s.models.filter((m) => m.entitlement !== 'unsupported_plan').length})
              </div>
              {s.models.filter((m) => m.entitlement !== 'unsupported_plan').length === 0 ? (
                <MenuItem
                  onClick={() => {
                    s.setRoute('settings')
                    close()
                  }}
                >
                  <div>No active provider models</div>
                  <div className="text-[11px] text-muted">Configure an API key or Ollama in Settings</div>
                </MenuItem>
              ) : (
                s.models
                  .filter((m) => m.entitlement !== 'unsupported_plan')
                  .map((m) => (
                    <MenuItem
                      key={m.id}
                      selected={m.id === s.model.id}
                      hint={
                        <div className="flex items-center gap-1.5 font-mono">
                          {m.entitlement === 'quota_exhausted' && (
                            <span className="rounded bg-amber-500/10 px-1 py-0.5 text-[10px] font-medium text-amber-500">
                              quota limited
                            </span>
                          )}
                          {m.inRate === 0 && m.outRate === 0 && (
                            <span className="rounded bg-emerald-500/10 px-1 py-0.5 text-[10px] font-medium text-emerald-500">
                              free
                            </span>
                          )}
                          <span>{m.ctx >= 1e6 ? '1M' : Math.round(m.ctx / 1000) + 'K'}</span>
                        </div>
                      }
                      onClick={() => {
                        s.setModelId(m.id)
                        close()
                        s.toast(`Model switched to ${m.label}. Context and memory carried over.`)
                      }}
                    >
                      <div>{m.label}</div>
                      <div className="text-[11px] text-muted">{m.provider}</div>
                    </MenuItem>
                  ))
              )}
            </>
          )}
        </Popover>
        <span className="h-4 w-px bg-line" />
        <Popover
          align="center"
          trigger={({ open, toggle }) => (
            <Pill compact icon={<Zap />} label="Agent mode" value={s.agentMode} open={open} onClick={toggle} />
          )}
        >
          {(close) =>
            (['Chat', 'Plan', 'Agent'] as const).map((m) => (
              <MenuItem
                key={m}
                selected={s.agentMode === m}
                hint={m === 'Chat' ? 'No tools' : m === 'Plan' ? 'Read-only' : 'Tools + agents'}
                onClick={() => (s.setAgentMode(m), close())}
              >
                {m}
              </MenuItem>
            ))
          }
        </Popover>
        <span className="h-4 w-px bg-line" />
        <Popover
          align="center"
          className="w-60"
          trigger={({ open, toggle }) => (
            <Pill compact icon={<Shield />} label="Permission mode" value={s.permMode} open={open} onClick={toggle} />
          )}
        >
          {(close) =>
            (['Ask every time', 'Allow approved', 'Restricted', 'Custom'] as const).map((m) => (
              <MenuItem key={m} selected={s.permMode === m} onClick={() => (s.setPermMode(m), close())}>
                {m}
              </MenuItem>
            ))
          }
        </Popover>
      </div>

      {/* Right */}
      <div className="flex flex-1 items-center justify-end gap-1.5">
        <button
          onClick={() => s.setPaletteOpen(true)}
          className="hidden h-8 items-center gap-2 rounded-lg px-2 text-[12px] text-muted hover:bg-hover hover:text-fg 2xl:flex"
          aria-label="Open command palette"
        >
          <Search className="size-3.5" /> <Kbd>⌘K</Kbd>
        </button>
        <IconButton label="Search (⌘K)" className="2xl:hidden" onClick={() => s.setPaletteOpen(true)}>
          <Search />
        </IconButton>
        <TokenWidget />
        <IconButton
          label={s.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          onClick={() => s.setTheme(s.theme === 'dark' ? 'light' : 'dark')}
        >
          {s.theme === 'dark' ? <Sun /> : <Moon />}
        </IconButton>
        <Popover
          align="right"
          className="w-80"
          trigger={({ toggle, open }) => (
            <IconButton label="Notifications" active={open} onClick={toggle} className="relative">
              <Bell />
              {s.pending.length > 0 && (
                <span className="absolute top-1.5 right-1.5 size-2 rounded-full border-2 border-bg bg-accent" />
              )}
            </IconButton>
          )}
        >
          {(close) => (
            <>
              <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Needs attention
              </div>
              {s.pending.length === 0 && (
                <div className="px-2.5 py-3 text-[12.5px] text-muted">You're all caught up.</div>
              )}
              {s.pending.map((a) => (
                <MenuItem key={a.id} icon={<Shield />} onClick={() => (s.setApproval(a), close())}>
                  <div className="text-[12.5px] font-medium">{a.action}</div>
                  <div className="truncate text-[11px] text-muted">{a.agent}</div>
                </MenuItem>
              ))}
            </>
          )}
        </Popover>
        {showInspectorToggle && (
          <IconButton
            label={s.inspectorOpen ? 'Hide inspector  ⌘I' : 'Show inspector  ⌘I'}
            active={s.inspectorOpen}
            onClick={() => s.setInspectorOpen(!s.inspectorOpen)}
          >
            <PanelRight />
          </IconButton>
        )}
      </div>
    </header>
  )
}
