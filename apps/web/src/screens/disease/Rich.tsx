import { Fragment } from 'react'
import type { Rich as RichText } from '../../contracts'

const MARK = /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g

/** Textul raportului: doar `**accent**` și `[text](https://…)` (contractul CJ). Restul rămâne text simplu; HTML nu se interpretează. */
export function Rich({ text }: { text: RichText }) {
  const out = []
  let last = 0
  for (const m of text.matchAll(MARK)) {
    if (m.index > last) out.push(<Fragment key={last}>{text.slice(last, m.index)}</Fragment>)
    out.push(
      m[1] !== undefined ? (
        <strong key={m.index} className="font-medium text-accent-text in-[.bg-hero]:text-inherit in-[.bg-hero]:underline in-[.bg-hero]:decoration-2 in-[.bg-hero]:underline-offset-[6px]">{m[1]}</strong>
      ) : (
        <a key={m.index} href={m[3]} target="_blank" rel="noopener noreferrer" className="text-accent-text underline underline-offset-2 [overflow-wrap:anywhere] hover:no-underline">
          {m[2]}
          <span className="sr-only"> (se deschide într-o filă nouă)</span>
        </a>
      ),
    )
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(<Fragment key={last}>{text.slice(last)}</Fragment>)
  return <>{out}</>
}

export function Paragraphs({ text, className = 'text-[15px] leading-relaxed text-text-2' }: { text: readonly RichText[] | undefined; className?: string }) {
  if (!text) return null
  return <>{text.map((t, i) => <p key={i} className={`max-w-[78ch] ${className}`}><Rich text={t} /></p>)}</>
}
