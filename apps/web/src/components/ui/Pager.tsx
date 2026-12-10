import { cn } from '../../lib/cn'
import { formatInteger } from '../../lib/format'

/** Pagina curentă dintr-o listă deja încărcată: elementele vizibile și poziția lor. Pagina cerută se limitează la ultima. */
export function paginate<T>(items: readonly T[], page: number, pageSize: number) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize))
  const current = Math.min(Math.max(1, page), pages)
  const start = (current - 1) * pageSize
  return { visible: items.slice(start, start + pageSize), current, pages, start }
}

/**
 * Numerele de pagină de arătat: prima, ultima și cele din jurul paginii curente; `null` e un gol („…”). Până la șapte
 * pagini se văd toate. Un gol de o singură pagină se înlocuiește cu pagina, ca „…” să nu ascundă un singur număr.
 */
export function pageWindow(current: number, pages: number): Array<number | null> {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const from = Math.max(2, Math.min(current - 1, pages - 4))
  const to = Math.min(pages - 1, Math.max(current + 1, 5))
  const out: Array<number | null> = [1]
  if (from === 3) out.push(2)
  else if (from > 3) out.push(null)
  for (let p = from; p <= to; p++) out.push(p)
  if (to === pages - 2) out.push(pages - 1)
  else if (to < pages - 2) out.push(null)
  out.push(pages)
  return out
}

interface PagerProps {
  current: number
  pages: number
  pageSize: number
  total: number
  onPage: (page: number) => void
  className?: string
  /** Numele listei pentru cititoarele de ecran, când pe pagină sunt mai multe (implicit „Paginare”). */
  label?: string
  /** Arată și numerele de pagină (pe ecrane înguste, „Pagina a din b”), pentru listele lungi în care se sare peste pagini. */
  numbers?: boolean
  /** O pagină nouă e pe drum: butoanele nu se mai pot apăsa până vine. */
  busy?: boolean
}

const STEP = 'min-h-10 rounded-md px-3 hover:bg-neutral-soft disabled:opacity-40 disabled:hover:bg-transparent sm:min-h-0 sm:px-2 sm:py-1'

/** „a-b din n”, „Înapoi”, „Înainte” și, la cerere, numerele de pagină; schimbă pagina pe loc. Nimic dacă totul încape pe o pagină. */
export function Pager({ current, pages, pageSize, total, onPage, className, label = 'Paginare', numbers = false, busy = false }: PagerProps) {
  if (pages <= 1) return null
  const start = (current - 1) * pageSize
  return (
    <nav aria-label={label} className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-text-2', className)}>
      <span className="tabular-nums">
        {formatInteger(start + 1)}-{formatInteger(Math.min(start + pageSize, total))} din {formatInteger(total)}
      </span>
      <span className="flex-1" />
      <button type="button" disabled={busy || current <= 1} onClick={() => onPage(current - 1)} className={STEP}>
        Înapoi
      </button>
      {numbers && (
        <>
          <ol className="hidden items-center gap-0.5 sm:flex">
            {pageWindow(current, pages).map((p, i) =>
              p === null ? (
                <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-text-3">
                  …
                </li>
              ) : (
                <li key={p}>
                  <button
                    type="button"
                    aria-label={`Pagina ${p}`}
                    aria-current={p === current ? 'page' : undefined}
                    disabled={busy && p !== current}
                    onClick={() => p !== current && onPage(p)}
                    className={cn(
                      'grid h-7 min-w-7 place-items-center rounded-md px-1.5 font-medium tabular-nums',
                      p === current ? 'bg-text text-bg' : 'text-text hover:bg-neutral-soft disabled:opacity-40',
                    )}
                  >
                    {formatInteger(p)}
                  </button>
                </li>
              ),
            )}
          </ol>
          <span className="tabular-nums sm:hidden">
            Pagina {formatInteger(current)} din {formatInteger(pages)}
          </span>
        </>
      )}
      <button type="button" disabled={busy || current >= pages} onClick={() => onPage(current + 1)} className={STEP}>
        Înainte
      </button>
    </nav>
  )
}
