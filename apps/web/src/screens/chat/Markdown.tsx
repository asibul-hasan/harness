import { useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**')) return <strong key={i} className="font-semibold text-fg">{p.slice(2, -2)}</strong>
    if (p.startsWith('`') && p.endsWith('`'))
      return (
        <code key={i} className="rounded bg-surface-2 px-1 py-px font-mono text-[0.86em] text-accent-fg">
          {p.slice(1, -1)}
        </code>
      )
    return p
  })
}

export function CodeBlock({ code, lang }: { code: string; lang?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="group my-3 overflow-hidden rounded-xl border border-line bg-bg">
      <div className="flex h-8 items-center justify-between border-b border-line bg-surface-2/60 px-3">
        <span className="font-mono text-[11px] text-muted">{lang || 'text'}</span>
        <button
          onClick={() => {
            navigator.clipboard
              ?.writeText(code)
              .then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1400)
              })
              .catch(() => {})
          }}
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted hover:bg-hover hover:text-fg"
          aria-label="Copy code"
        >
          {copied ? <Check className="size-3 text-success-fg" /> : <Copy className="size-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-[1.65]">
        {code.split('\n').map((l, i) => (
          <div key={i} className="flex">
            <span className="mr-4 inline-block w-5 shrink-0 text-right text-muted/50 select-none">{i + 1}</span>
            <span className={l.trim().startsWith('//') ? 'text-muted' : ''}>{l || ' '}</span>
          </div>
        ))}
      </pre>
    </div>
  )
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.split(/```/)
  return (
    <div className="text-[14.5px] leading-[1.7] text-fg/90">
      {blocks.map((b, i) => {
        if (i % 2 === 1) {
          const [first, ...rest] = b.split('\n')
          return <CodeBlock key={i} lang={first.trim()} code={rest.join('\n').replace(/\n$/, '')} />
        }
        const lines = b.trim().split('\n')
        const out: ReactNode[] = []
        let list: { ordered: boolean; items: string[] } | null = null
        const flush = () => {
          if (!list) return
          const L = list
          out.push(
            L.ordered ? (
              <ol key={out.length} className="my-2 list-decimal space-y-1 pl-5 marker:text-muted">{L.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ol>
            ) : (
              <ul key={out.length} className="my-2 list-disc space-y-1 pl-5 marker:text-muted">{L.items.map((t, j) => <li key={j}>{inline(t)}</li>)}</ul>
            ),
          )
          list = null
        }
        lines.forEach((l) => {
          const ul = l.match(/^- (.*)/)
          const ol = l.match(/^\d+\. (.*)/)
          if (ul || ol) {
            const ordered = !!ol
            if (!list || list.ordered !== ordered) (flush(), (list = { ordered, items: [] }))
            list!.items.push((ul || ol)![1])
            return
          }
          flush()
          if (!l.trim()) return
          if (l.startsWith('### ')) out.push(<h4 key={out.length} className="mt-3 mb-1 text-[14px] font-semibold text-fg">{inline(l.slice(4))}</h4>)
          else out.push(<p key={out.length} className="my-1.5">{inline(l)}</p>)
        })
        flush()
        return <div key={i}>{out}</div>
      })}
    </div>
  )
}
