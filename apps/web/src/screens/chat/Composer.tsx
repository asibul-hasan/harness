import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  AtSign,
  ChevronRight,
  FileText,
  FolderGit2,
  Paperclip,
  Play,
  Plug,
  Sparkles,
  Square,
  X,
} from 'lucide-react'
import { SKILLS } from '../../data'
import type { LiveMcpServer, LiveMcpTool } from '../../lib/api'
import { useStore } from '../../store'
import { Badge, Button, cx, IconButton, Kbd } from '../../ui'
import { Popover } from '../../shell/Popover'
import type { ToolCall } from './types'

function McpPicker({ onRun, close }: { onRun: (c: ToolCall) => void; close: () => void }) {
  const s = useStore()
  const [server, setServer] = useState<LiveMcpServer | null>(null)
  const [tool, setTool] = useState<LiveMcpTool | null>(null)
  const [args, setArgs] = useState('')

  if (tool && server)
    return (
      <div className="w-[380px] p-1.5">
        <button
          onClick={() => setTool(null)}
          className="mb-2 flex items-center gap-1 text-[11.5px] text-muted hover:text-fg"
        >
          <ArrowLeft className="size-3" /> {server.name}
        </button>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[13px] font-medium">{tool.name}</span>
          <Badge tone={tool.perm === 'write' ? 'accent' : 'neutral'}>{tool.perm}</Badge>
        </div>
        <p className="mt-0.5 text-[12px] text-muted">{tool.desc}</p>
        <label
          className="mt-3 mb-1 block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted"
          htmlFor="mcp-args"
        >
          Review arguments
        </label>
        <textarea
          id="mcp-args"
          value={args}
          onChange={(e) => setArgs(e.target.value)}
          rows={5}
          className="w-full resize-none rounded-lg border border-line bg-bg p-2.5 font-mono text-[11.5px] leading-relaxed outline-none focus:border-action"
        />
        <div className="mt-2 flex items-center gap-2 text-[11px] text-muted">
          {tool.perm === 'write'
            ? 'Write tools require Plan-First approval in "Ask every time" mode.'
            : 'Read-only. Runs inside active project scope; no new permissions granted.'}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<Play className="size-3" />}
            onClick={() => {
              let parsed: Record<string, unknown> = tool.args
              try {
                parsed = JSON.parse(args)
              } catch {
                /* keep defaults on invalid JSON */
              }
              onRun({ server: server.id, tool: tool.name, args: parsed, status: 'running', perm: tool.perm })
              close()
            }}
          >
            Execute
          </Button>
        </div>
      </div>
    )

  if (server)
    return (
      <div className="max-h-[340px] w-[340px] overflow-y-auto">
        <button
          onClick={() => setServer(null)}
          className="mb-1 flex items-center gap-1 px-2.5 pt-1 text-[11.5px] text-muted hover:text-fg"
        >
          <ArrowLeft className="size-3" /> All servers
        </button>
        {server.tools.map((t) => (
          <button
            key={t.name}
            onClick={() => (setTool(t), setArgs(JSON.stringify(t.args, null, 2)))}
            className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-hover"
          >
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[12.5px]">{t.name}</div>
              <div className="truncate text-[11.5px] text-muted">{t.desc}</div>
            </div>
            <Badge tone={t.perm === 'write' ? 'accent' : 'neutral'}>{t.perm}</Badge>
          </button>
        ))}
      </div>
    )

  return (
    <div className="w-[320px]">
      <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
        MCP servers · {s.project.name} scope
      </div>
      {s.liveMcpServers.map((sv) => {
        const ok = sv.status === 'connected'
        return (
          <button
            key={sv.id}
            disabled={!ok}
            onClick={() => setServer(sv)}
            className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-hover disabled:opacity-50 disabled:hover:bg-transparent"
          >
            <span
              className={cx(
                'size-2 rounded-full',
                ok ? 'bg-success' : sv.status === 'error' ? 'bg-danger' : 'bg-muted'
              )}
            />
            <span className="flex-1 text-[13px]">{sv.name}</span>
            <span className="text-[11px] text-muted">{ok ? `${sv.tools.length} tools` : sv.status}</span>
            {ok && <ChevronRight className="size-3.5 text-muted" />}
          </button>
        )
      })}
    </div>
  )
}

export function Composer({
  busy,
  onSend,
  onStop,
  onTool,
}: {
  busy: boolean
  onSend: (text: string, files: string[]) => void
  onStop: () => void
  onTool: (c: ToolCall) => void
}) {
  const s = useStore()
  const [text, setText] = useState('')
  const [files, setFiles] = useState<string[]>([])
  const ref = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = Math.min(180, el.scrollHeight) + 'px'
  }, [text])

  const insert = (t: string) => {
    setText((x) => (x && !x.endsWith(' ') ? x + ' ' : x) + t + ' ')
    ref.current?.focus()
  }
  const send = () => {
    if (!text.trim() || busy) return
    onSend(text.trim(), files)
    setText('')
    setFiles([])
  }

  const mentionFiles =
    s.daemonConnected && s.projectFiles.length > 0
      ? s.projectFiles.slice(0, 8)
      : ['src/ledger/reconcile.ts', 'src/ledger/index.ts', 'db/schema.prisma']

  return (
    <div
      className={cx(
        'rounded-2xl border bg-surface shadow-card transition-colors focus-within:border-action/60',
        busy ? 'border-action/40' : 'border-line'
      )}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        aria-label="Select files to attach"
        onChange={(e) => {
          const picked = Array.from(e.target.files || []).map((f) => f.name)
          if (picked.length > 0) {
            setFiles((prev) => [...new Set([...prev, ...picked])])
          }
          e.target.value = ''
        }}
      />
      {files.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-3 pt-3">
          {files.map((f) => (
            <span
              key={f}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface-2 py-1 pr-1 pl-2 text-[12px]"
            >
              <FileText className="size-3.5 text-accent-fg" />
              {f}
              <button
                onClick={() => setFiles(files.filter((x) => x !== f))}
                className="rounded p-0.5 text-muted hover:bg-hover hover:text-fg"
                aria-label={`Remove ${f}`}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) (e.preventDefault(), send())
        }}
        rows={1}
        placeholder={`Ask ${s.model.label} to plan, build or verify in ${s.project.name}…`}
        aria-label="Message"
        className="block max-h-[180px] min-h-[52px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1 text-[14.5px] leading-relaxed outline-none placeholder:text-muted"
      />
      <div className="flex items-center gap-0.5 px-2 pb-2">
        <IconButton
          label="Attach files"
          onClick={() => {
            if (s.daemonConnected) {
              fileInputRef.current?.click()
            } else {
              setFiles((f) =>
                [...f, ['ledger-spec.pdf', 'schema.prisma', 'screenshot.png'][f.length % 3]].filter(
                  (v, i, a) => a.indexOf(v) === i
                )
              )
            }
          }}
        >
          <Paperclip />
        </IconButton>
        <Popover
          side="top"
          trigger={({ toggle, open }) => (
            <button
              onClick={toggle}
              className={cx(
                'flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px]',
                open ? 'bg-surface-2 text-fg' : 'text-muted hover:bg-hover hover:text-fg'
              )}
              aria-label="MCP tools"
            >
              <Plug className="size-4" /> MCP
            </button>
          )}
        >
          {(close) => <McpPicker onRun={onTool} close={close} />}
        </Popover>
        <Popover
          side="top"
          className="w-72"
          trigger={({ toggle, open }) => (
            <button
              onClick={toggle}
              className={cx(
                'flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12.5px]',
                open ? 'bg-surface-2 text-fg' : 'text-muted hover:bg-hover hover:text-fg'
              )}
              aria-label="Skills"
            >
              <Sparkles className="size-4" /> Skills
            </button>
          )}
        >
          {(close) => (
            <>
              <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Invoke a skill
              </div>
              {SKILLS.map((k) => (
                <button
                  key={k.name}
                  onClick={() => (insert('/' + k.name), close())}
                  className="flex w-full flex-col rounded-lg px-2.5 py-1.5 text-left hover:bg-hover"
                >
                  <span className="font-mono text-[12.5px]">/{k.name}</span>
                  <span className="text-[11.5px] text-muted">{k.desc}</span>
                </button>
              ))}
            </>
          )}
        </Popover>
        <Popover
          side="top"
          className="max-h-72 w-72 overflow-y-auto"
          trigger={({ toggle, open }) => (
            <IconButton label="Mention project, file or context" active={open} onClick={toggle}>
              <AtSign />
            </IconButton>
          )}
        >
          {(close) => (
            <>
              <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                Mention
              </div>
              {mentionFiles.map((f) => (
                <button
                  key={f}
                  onClick={() => (insert('@' + f), close())}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left font-mono text-[12px] hover:bg-hover"
                >
                  <FileText className="size-3.5 shrink-0 text-muted" />
                  <span className="truncate">{f}</span>
                </button>
              ))}
              {s.projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => (insert('@' + p.name), close())}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] hover:bg-hover"
                >
                  <FolderGit2 className="size-3.5 shrink-0 text-muted" />
                  {p.name}
                </button>
              ))}
            </>
          )}
        </Popover>

        <div className="flex-1" />
        <div className="mr-1.5 flex items-center gap-0.5 rounded-lg bg-surface-2 p-0.5" role="radiogroup" aria-label="Mode">
          {(['Chat', 'Plan', 'Agent'] as const).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={s.agentMode === m}
              onClick={() => s.setAgentMode(m)}
              className={cx(
                'h-6 rounded-md px-2 text-[11.5px] font-medium',
                s.agentMode === m ? 'bg-surface text-fg shadow-sm' : 'text-muted hover:text-fg'
              )}
            >
              {m}
            </button>
          ))}
        </div>
        <span className="mr-2 hidden items-center gap-1 text-[11px] text-muted xl:flex">
          <Kbd>↵</Kbd> send
        </span>
        {busy ? (
          <button
            onClick={onStop}
            className="flex size-8 items-center justify-center rounded-lg bg-fg text-bg hover:opacity-90"
            aria-label="Stop generation"
          >
            <Square className="size-3 fill-current" />
          </button>
        ) : (
          <button
            onClick={send}
            disabled={!text.trim()}
            className="flex size-8 items-center justify-center rounded-lg bg-accent text-[#111827] transition-opacity hover:brightness-110 disabled:opacity-35"
            aria-label="Send message"
          >
            <ArrowUp className="size-4" strokeWidth={2.5} />
          </button>
        )}
      </div>
    </div>
  )
}
