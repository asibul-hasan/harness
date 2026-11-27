import {
  Activity,
  Blocks,
  Bot,
  ChevronsLeft,
  ChevronsRight,
  ChevronDown,
  FolderGit2,
  GitBranch,
  LayoutDashboard,
  MessageSquare,
  Palette,
  Plug,
  Plus,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Brain,
  Workflow,
  Hammer,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Route } from '../data'
import { useStore } from '../store'
import { cx } from '../ui'

const NAV: { group: string; items: { id: Route; label: string; icon: ReactNode; badge?: string }[] }[] = [
  {
    group: 'Workspace',
    items: [
      { id: 'overview', label: 'Overview', icon: <LayoutDashboard /> },
      { id: 'chat', label: 'Chats', icon: <MessageSquare /> },
      { id: 'working', label: 'Working', icon: <Bot /> },
      { id: 'automations', label: 'Automations', icon: <Workflow /> },
    ],
  },
  {
    group: 'Engineering',
    items: [
      { id: 'projects', label: 'Projects', icon: <Blocks /> },
      { id: 'repositories', label: 'Repositories', icon: <FolderGit2 /> },
      { id: 'mcp', label: 'MCP Servers & Tools', icon: <Plug /> },
      { id: 'skills', label: 'Skills', icon: <Sparkles /> },
      { id: 'memory', label: 'Memory', icon: <Brain /> },
      { id: 'instructions', label: 'Instructions & Rules', icon: <ScrollText /> },
    ],
  },
  {
    group: 'Control',
    items: [
      { id: 'analytics', label: 'Usage & Analytics', icon: <Activity /> },
      { id: 'permissions', label: 'Permissions', icon: <ShieldCheck /> },
      { id: 'settings', label: 'Settings', icon: <Settings /> },
      { id: 'design', label: 'Design System', icon: <Palette /> },
    ],
  },
]

export function Sidebar() {
  const s = useStore()
  const c = s.collapsed
  const [projOpen, setProjOpen] = useState(false)
  const active = s.tasks.filter((t) => t.status === 'running' || t.status === 'waiting').length
  const badges: Partial<Record<Route, number>> = { working: active, permissions: s.pending.length }

  const profileLabel = s.activeLiveProject?.profile
    ? s.activeLiveProject.profile === 'office'
      ? 'Office'
      : 'Personal'
    : 'Personal'

  const userName =
    s.activeLiveProject?.verification.activeGitName &&
    s.activeLiveProject.verification.activeGitName !== 'UNSET'
      ? s.activeLiveProject.verification.activeGitName
      : 'Developer'

  const initials = userName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || 'DV'

  return (
    <aside
      className="relative z-30 flex h-full shrink-0 flex-col border-r border-line bg-sidebar transition-[width] duration-200"
      style={{ width: c ? 68 : 248 }}
      aria-label="Primary"
    >
      {/* Brand */}
      <div className={cx('flex h-15 items-center gap-2.5 border-b border-line', c ? 'justify-center px-0' : 'px-4')}>
        <div className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-[#111827]">
          <Hammer className="size-4" strokeWidth={2.4} />
        </div>
        {!c && (
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[14px] font-bold tracking-tight">
              AIDLY <span className="font-mono text-[11px] font-medium text-accent-fg">AI</span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-muted">
              <span className={cx('size-1.5 rounded-full', s.daemonConnected ? 'bg-success' : 'bg-accent')} />
              {s.daemonConnected
                ? `${s.isDesktop ? 'Desktop' : 'Online'} · ${profileLabel}`
                : `Local preview · ${profileLabel}`}
            </div>
          </div>
        )}
      </div>

      {/* New chat */}
      <div className="px-3 pt-3">
        <button
          onClick={() => void s.createNewChat()}
          className={cx(
            'flex h-9 w-full items-center gap-2 rounded-lg border border-line bg-surface text-[13px] font-medium transition-colors hover:bg-surface-2',
            c ? 'justify-center' : 'px-3'
          )}
          title="New chat"
        >
          <Plus className="size-4 text-accent-fg" />
          {!c && <span className="flex-1 text-left">New chat</span>}
        </button>
      </div>

      {/* Nav */}
      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {NAV.map((g) => (
          <div key={g.group} className="mt-3 first:mt-1">
            {!c ? (
              <div className="mb-1 px-2.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                {g.group}
              </div>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-line" />
            )}
            {g.items.map((item) => {
              const it = { ...item, badge: badges[item.id] ? String(badges[item.id]) : undefined }
              const isActive = s.route === it.id
              return (
                <button
                  key={it.id}
                  onClick={() => s.setRoute(it.id)}
                  aria-current={isActive ? 'page' : undefined}
                  title={c ? it.label : undefined}
                  aria-label={
                    it.badge
                      ? `${it.label}, ${it.badge} ${it.id === 'permissions' ? 'pending approvals' : 'active tasks'}`
                      : c
                        ? it.label
                        : undefined
                  }
                  className={cx(
                    'group relative mb-px flex h-8 w-full items-center gap-2.5 rounded-lg text-[13px] transition-colors [&>svg]:size-4 [&>svg]:shrink-0',
                    c ? 'justify-center' : 'px-2.5',
                    isActive ? 'bg-surface-2 font-medium text-fg' : 'text-muted hover:bg-hover hover:text-fg'
                  )}
                >
                  {isActive && (
                    <span
                      className="absolute top-1.5 bottom-1.5 left-0 w-0.5 rounded-full bg-accent"
                      style={{ left: -12 }}
                    />
                  )}
                  <span className={cx('[&>svg]:size-4', isActive && 'text-accent-fg')}>{it.icon}</span>
                  {!c && <span className="flex-1 truncate text-left">{it.label}</span>}
                  {it.badge &&
                    (c ? (
                      <span className="absolute top-1 right-2 size-1.5 rounded-full bg-accent" />
                    ) : (
                      <span className="rounded bg-accent/15 px-1.5 font-mono text-[10.5px] font-semibold text-accent-fg">
                        {it.badge}
                      </span>
                    ))}
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      {/* Project selector */}
      <div className="border-t border-line p-3">
        {!c && (
          <div className="mb-1.5 flex items-center justify-between px-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
            <span>Active project</span>
            {s.activeLiveProject && (
              <span
                className={cx(
                  'flex items-center gap-1 font-mono text-[10px] normal-case',
                  s.activeLiveProject.verification.passed ? 'text-success-fg' : 'text-danger-fg'
                )}
              >
                {s.activeLiveProject.verification.passed ? (
                  <ShieldCheck className="size-3" />
                ) : (
                  <ShieldAlert className="size-3" />
                )}
                {s.activeLiveProject.verification.passed ? '8/8' : 'Check'}
              </span>
            )}
          </div>
        )}
        <div className="relative">
          <button
            onClick={() => setProjOpen((o) => !o)}
            aria-expanded={projOpen}
            className={cx(
              'flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface py-2 text-left transition-colors hover:bg-surface-2',
              c ? 'justify-center px-0' : 'px-2.5'
            )}
          >
            <span
              className="flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-[#111827]"
              style={{ background: s.project.color }}
            >
              {s.project.name[0]}
            </span>
            {!c && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{s.project.name}</span>
                  <span className="flex items-center gap-1 truncate font-mono text-[10.5px] text-muted">
                    <GitBranch className="size-3" />
                    {s.project.branch}
                  </span>
                </span>
                <ChevronDown className="size-3.5 text-muted" />
              </>
            )}
          </button>
          {projOpen && (
            <div className="animate-forge-in absolute bottom-full left-0 z-30 mb-2 w-64 rounded-xl border border-line bg-surface p-1.5 shadow-2xl">
              <div className="px-2 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Workbench projects
              </div>
              {s.projects.length === 0 && (
                <button
                  onClick={() => {
                    s.setRoute('projects')
                    setProjOpen(false)
                  }}
                  className="w-full rounded-lg px-2 py-2 text-left text-[12px] text-muted hover:bg-hover hover:text-fg"
                >
                  No projects registered yet — open Projects
                </button>
              )}
              {s.projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    void s.setProjectId(p.id)
                    setProjOpen(false)
                    s.toast(`Switched scope to ${p.name}`)
                  }}
                  className={cx(
                    'flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-hover',
                    p.id === s.project.id && 'bg-surface-2'
                  )}
                >
                  <span
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-bold text-[#111827]"
                    style={{ background: p.color }}
                  >
                    {p.name[0]}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px]">{p.name}</span>
                    <span className="block truncate font-mono text-[10.5px] text-muted">{p.root}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Profile */}
        <div className={cx('mt-2.5 flex items-center gap-2.5', c && 'flex-col')}>
          <div className="relative">
            <div className="flex size-8 items-center justify-center rounded-full bg-gradient-to-br from-action to-accent text-[12px] font-semibold text-white">
              {initials}
            </div>
            <span
              className={cx(
                'absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full border-2 border-sidebar',
                s.daemonConnected ? 'bg-success' : 'bg-accent'
              )}
            />
          </div>
          {!c && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-medium">{userName}</div>
              <div className="truncate text-[11px] text-muted">Aidly AI · {profileLabel}</div>
            </div>
          )}
          <button
            onClick={() => s.setCollapsed(!c)}
            className="flex size-7 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-fg"
            aria-label={c ? 'Expand sidebar' : 'Collapse sidebar'}
            title={c ? 'Expand sidebar  ⌘B' : 'Collapse sidebar  ⌘B'}
          >
            {c ? <ChevronsRight className="size-4" /> : <ChevronsLeft className="size-4" />}
          </button>
        </div>
      </div>
    </aside>
  )
}
