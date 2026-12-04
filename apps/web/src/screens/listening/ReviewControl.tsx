import { useState } from 'react'
import type { Mention, ProviderResult, Sentiment } from '../../contracts'
import { cn } from '../../lib/cn'
import { SENTIMENT_LABELS } from './labels'

const ORDER: readonly Sentiment[] = ['positive', 'neutral', 'negative']

/**
 * Etichetarea sentimentului unei mențiuni (decizia BE). Apare doar celor care revizuiesc; cine are voie hotărăște serverul
 * (RLS și triggerul jurnalului), nu acest control. Eticheta curentă e apăsată și nu se poate trimite din nou; schimbarea
 * ei adaugă un rând nou în jurnal. Eroarea serverului se arată lângă butoane, fără să schimbe nimic pe card.
 */
export function ReviewControl({ mention, onReview, onDone }: { mention: Mention; onReview: (sentiment: Sentiment) => Promise<ProviderResult<null>>; onDone: () => void }) {
  const [busy, setBusy] = useState<Sentiment | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function pick(s: Sentiment) {
    setBusy(s)
    setError(null)
    const r = await onReview(s)
    setBusy(null)
    if (r.kind === 'ready') onDone()
    else setError(r.kind === 'error' ? r.message : r.reason)
  }

  return (
    <div className="flex basis-full flex-col gap-1.5">
      <div role="group" aria-label={mention.sentiment === null ? 'Etichetează sentimentul' : 'Schimbă eticheta de sentiment'} className="flex flex-wrap items-center gap-1.5">
        <span className="text-[12px] text-text-2">{mention.sentiment === null ? 'Etichetează:' : 'Schimbă eticheta:'}</span>
        {ORDER.map((s) => {
          const current = mention.sentiment === s
          return (
            <button
              key={s}
              type="button"
              aria-pressed={current}
              aria-busy={busy === s || undefined}
              disabled={current || busy !== null}
              onClick={() => void pick(s)}
              className={cn(
                'inline-flex h-7 items-center rounded-full border px-3 text-[12.5px] font-semibold transition-colors duration-150 disabled:cursor-not-allowed',
                current ? 'border-text bg-text text-bg' : 'border-border bg-transparent text-text-2 hover:border-text hover:text-text disabled:opacity-50',
              )}
            >
              {SENTIMENT_LABELS[s].label}
            </button>
          )
        })}
      </div>
      {error && <p role="alert" className="text-[12.5px] leading-snug text-neg-text">{error}</p>}
    </div>
  )
}
