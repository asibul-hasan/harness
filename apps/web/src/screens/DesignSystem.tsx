import { useState } from 'react'
import { Plus, Settings, Trash2 } from 'lucide-react'
import { useStore } from '../store'
import { Badge, Button, Card, IconButton, Kbd, Progress, SectionLabel, StatusBadge, Switch, Tabs } from '../ui'
import { ToolCard } from './chat/Cards'

const TOKENS = [
  ['Background', 'bg', '#111827', '#F7F8FA'],
  ['Sidebar', 'sidebar', '#172131', '#FFFFFF'],
  ['Surface', 'surface', '#1F2937', '#FFFFFF'],
  ['Secondary surface', 'surface-2', '#263548', '#F0F2F5'],
  ['Primary text', 'fg', '#F9FAFB', '#111827'],
  ['Secondary text', 'muted', '#9CA3AF', '#64748B'],
  ['Border', 'line', '#374151', '#E5E7EB'],
  ['Accent', 'accent', '#F59E0B', '#D97706'],
  ['Action', 'action', '#3B82F6', '#2563EB'],
  ['Success', 'success', '#22C55E', '#16A34A'],
  ['Danger', 'danger', '#EF4444', '#DC2626'],
]

export function DesignSystem() {
  const s = useStore()
  const [tab, setTab] = useState<'a' | 'b' | 'c'>('a')
  const [on, setOn] = useState(true)
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1100px] space-y-6 px-8 py-7">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Design System</h1>
          <p className="mt-0.5 text-[13.5px] text-muted">Tokens and components shared by every Aidly AI workspace. Toggle theme in the header to compare.</p>
        </div>

        <Card title="Color tokens">
          <div className="grid grid-cols-4 gap-3">
            {TOKENS.map(([name, v, d, l]) => (
              <div key={v} className="overflow-hidden rounded-lg border border-line">
                <div className="h-12 border-b border-line" style={{ background: `var(--forge-${v})` }} />
                <div className="px-2.5 py-2">
                  <div className="text-[12px] font-medium">{name}</div>
                  <div className="font-mono text-[10.5px] text-muted">{s.theme === 'dark' ? d : l} · {v}</div>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-4">
          <Card title="Typography">
            <div className="space-y-2.5">
              <div className="text-[28px] font-semibold tracking-tight">Page heading 28</div>
              <div className="text-[20px] font-semibold tracking-tight">Section heading 20</div>
              <div className="text-[16px]">Primary content 16 — Inter</div>
              <div className="text-[14px]">Standard UI 14 — Inter</div>
              <div className="text-[12px] text-muted">Compact label 12</div>
              <div className="font-mono text-[13px] text-accent-fg">IN 4.2K · OUT 840 — JetBrains Mono</div>
            </div>
          </Card>
          <Card title="Buttons & states">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                <Button variant="primary">Primary</Button>
                <Button variant="accent">Accent</Button>
                <Button>Secondary</Button>
                <Button variant="danger" icon={<Trash2 className="size-3.5" />}>Danger</Button>
                <Button variant="ghost">Ghost</Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" loading>Loading</Button>
                <Button disabled>Disabled</Button>
                <Button size="sm" icon={<Plus className="size-3.5" />}>Small</Button>
                <IconButton label="Settings"><Settings /></IconButton>
                <IconButton label="Active" active><Settings /></IconButton>
              </div>
              <div className="text-[11.5px] text-muted">Focus: press Tab to see the 2px action-blue focus ring.</div>
            </div>
          </Card>
          <Card title="Status & feedback">
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {(['running', 'waiting', 'queued', 'completed', 'failed', 'paused'] as const).map((x) => <StatusBadge key={x} status={x} />)}
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge>neutral</Badge><Badge tone="accent">write</Badge><Badge tone="action">info</Badge><Badge tone="success">ok</Badge><Badge tone="danger">critical</Badge>
              </div>
              <Progress value={64} />
              <Progress value={86} tone="accent" />
              <div className="flex items-center gap-3"><Switch checked={on} onChange={setOn} label="Demo switch" /><Kbd>⌘K</Kbd><Kbd>⌘B</Kbd><Kbd>⌘I</Kbd></div>
            </div>
          </Card>
          <Card title="Tabs & inputs">
            <div className="space-y-3">
              <Tabs value={tab} onChange={setTab} tabs={[{ id: 'a', label: 'Board' }, { id: 'b', label: 'List' }, { id: 'c', label: 'Timeline' }]} />
              <input placeholder="Default input" className="h-9 w-full rounded-lg border border-line bg-bg px-3 text-[13px] outline-none placeholder:text-muted focus:border-action" />
              <input aria-invalid defaultValue="invalid value" className="h-9 w-full rounded-lg border border-danger bg-bg px-3 text-[13px] outline-none" />
              <div className="text-[11.5px] text-danger-fg">Error state — field-level message</div>
            </div>
          </Card>
        </div>

        <Card title="Tool card variants">
          <SectionLabel className="mb-1">Collapsed · Running · Error</SectionLabel>
          <ToolCard call={{ server: 'agent-workspace', tool: 'get_active_project', args: { repo: 'aidly/workbench' }, status: 'done', ms: 18, perm: 'read', result: 'Verified · 8/8 checks passed' }} />
          <ToolCard call={{ server: 'workspace', tool: 'write_file', args: { path: 'src/a.ts' }, status: 'running', perm: 'write' }} />
          <ToolCard call={{ server: 'custom-mcp', tool: 'list_items', args: { scope: 'active' }, status: 'error', perm: 'read', result: 'ECONNREFUSED 127.0.0.1:7341' }} />
        </Card>
      </div>
    </div>
  )
}
