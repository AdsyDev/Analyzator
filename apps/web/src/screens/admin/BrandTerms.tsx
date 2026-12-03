import { PlusIcon, XIcon } from '@phosphor-icons/react'
import { useState, type FormEvent } from 'react'
import type { Brand, BrandTerm, BrandTermEntity, BrandTermsStatus } from '../../contracts'
import { Button } from '../../components/ui/Button'
import { StatusChip } from '../../components/ui/Chip'
import { useProviders } from '../../data/DataProvidersContext'
import { useAsync } from '../../data/useAsync'
import { formatInteger } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/**
 * Administrare → Configurare → „Termeni de brand” (decizia BA): cuvintele după care oamenii caută brandul și pe fiecare
 * competitor din set. Lista, volumele și dreptul de editare vin de la `brand_terms_status`; scrierea trece prin RLS, iar
 * forma comparabilă a termenului (litere mici, fără diacritice) o pune baza de date.
 */
export function BrandTermsSection({ brand }: { brand: Brand }) {
  const providers = useProviders()
  const initial = useAsync(() => providers.config.brandTerms(brand.id), [providers, brand.id])
  // După o schimbare, lista se recitește pe tăcute: secțiunea nu dispare sub un schelet la fiecare termen.
  const [fresh, setFresh] = useState<BrandTermsStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ key: string | null; message: string } | null>(null)

  async function change(key: string | null, run: () => Promise<{ kind: string; message?: string }>): Promise<boolean> {
    setBusy(true)
    setProblem(null)
    const result = await run()
    if (result.kind !== 'ready') {
      setProblem({ key, message: result.message ?? 'Schimbarea nu a putut fi salvată. Reîncearcă.' })
      setBusy(false)
      return false
    }
    const again = await providers.config.brandTerms(brand.id)
    if (again.kind === 'ready') setFresh(again.data)
    else setProblem({ key, message: 'Schimbarea a fost salvată, dar lista nu a putut fi recitită. Reîncarcă pagina.' })
    setBusy(false)
    return true
  }

  return (
    <Section
      id="brand-terms"
      title="Termeni de brand"
      description={`Cuvintele după care oamenii caută ${brand.name} și pe fiecare competitor din set. Din ele se calculează cota de căutare și se deosebesc căutările de brand de cele generice.`}
    >
      <Resolved state={initial.state} onRetry={initial.reload} loadingLabel="Se încarcă termenii de brand" skeletonClass="h-40">
        {(first) => {
          const d = fresh ?? first
          return (
            <div className="flex flex-col gap-4">
              <ul aria-label="Termeni de brand pe entități" className="flex flex-col divide-y divide-border">
                {d.entities.map((e) => (
                  <Entity
                    key={e.key ?? '(brand)'}
                    entity={e}
                    canEdit={d.can_edit}
                    busy={busy}
                    problem={problem && problem.key === e.key ? problem.message : null}
                    onAdd={(term) => change(e.key, () => providers.config.addBrandTerm(brand, e.key, term))}
                    onRemove={(t) => change(e.key, () => providers.config.removeBrandTerm(brand, t.id))}
                  />
                ))}
              </ul>
              <div className="flex flex-col gap-1 text-[12.5px] leading-snug text-text-2">
                <p>Un termen are volum de căutare doar dacă e și cuvânt urmărit în SEOmonitor, pentru acest brand. Adaugă acolo numele brandului și ale competitorilor; volumul apare aici după următoarea colectare.</p>
                <p>Scrie termenii cum îi caută oamenii. Literele mari și diacriticele nu contează: „Preț” și „pret” sunt același termen.</p>
                {!d.tracking_connected && <p>Pozițiile în căutări nu sunt colectate pentru acest brand, deci niciun termen nu are încă volum.</p>}
                {!d.has_set && <p>Brandul nu are un set de competitori; fără el, cota de căutare nu are cu cine să fie comparată.</p>}
                {!d.can_edit && <p>Doar administratorul agenției și strategistul pot schimba termenii.</p>}
              </div>
            </div>
          )
        }}
      </Resolved>
    </Section>
  )
}

const volumeText = (t: BrandTerm) => (t.volume !== null ? `${formatInteger(t.volume)} pe lună` : t.tracked ? 'fără volum' : 'neurmărit')
const volumeHelp = (t: BrandTerm) =>
  t.volume !== null ? 'Volumul lunar de căutare al cuvântului urmărit.' : t.tracked ? 'Cuvântul e urmărit, dar nu are încă un volum de căutare.' : 'Termenul nu e printre cuvintele urmărite, deci nu intră în cota de căutare.'

interface EntityProps {
  entity: BrandTermEntity
  canEdit: boolean
  busy: boolean
  problem: string | null
  onAdd: (term: string) => Promise<boolean>
  onRemove: (term: BrandTerm) => void
}

function Entity({ entity: e, canEdit, busy, problem, onAdd, onRemove }: EntityProps) {
  const [text, setText] = useState('')
  async function submit(ev: FormEvent) {
    ev.preventDefault()
    const term = text.trim()
    if (!term) return
    if (await onAdd(term)) setText('')
  }
  return (
    <li className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[14px] font-semibold">{e.name}</span>
        {e.kind === 'brand' ? <StatusChip tone="accent">Brandul</StatusChip> : !e.in_set && <StatusChip tone="warn">Nu mai e în set</StatusChip>}
      </div>
      {e.terms.length === 0 ? (
        <p className="text-[13px] text-text-3">{e.kind === 'brand' ? 'Niciun termen. Fără termenii brandului, cota de căutare și împărțirea brand și generic nu se calculează.' : 'Niciun termen. Competitorul nu intră în cota de căutare.'}</p>
      ) : (
        <ul aria-label={`Termenii pentru ${e.name}`} className="flex flex-wrap gap-1.5">
          {e.terms.map((t) => (
            <li key={t.id} title={volumeHelp(t)} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 py-1 pl-3 pr-1.5 text-[13px]">
              <span className="font-medium">{t.term}</span>
              <span className={t.volume !== null ? 'tabular-nums text-text-2' : 'text-text-3'}>{volumeText(t)}</span>
              {canEdit ? (
                <button type="button" disabled={busy} onClick={() => onRemove(t)} aria-label={`Șterge termenul ${t.term} de la ${e.name}`} className="grid size-5 place-items-center rounded-full text-text-2 hover:bg-border hover:text-text disabled:opacity-50">
                  <XIcon size={11} weight="bold" aria-hidden="true" />
                </button>
              ) : (
                <span className="w-1.5" />
              )}
            </li>
          ))}
        </ul>
      )}
      {/* Unui competitor scos din set nu i se mai adaugă termeni; cei rămași se pot doar șterge. */}
      {canEdit && e.in_set && (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <input
            value={text}
            onChange={(ev) => setText(ev.target.value)}
            maxLength={80}
            disabled={busy}
            aria-label={`Termen nou pentru ${e.name}`}
            placeholder="Termen nou"
            className="h-9 w-56 max-w-full rounded-[10px] border border-border-strong bg-surface px-3 text-[13px] disabled:opacity-60"
          />
          <Button type="submit" variant="secondary" disabled={busy || text.trim().length < 2} icon={<PlusIcon size={14} weight="bold" />}>
            Adaugă
          </Button>
        </form>
      )}
      {problem && (
        <p role="alert" className="text-[12.5px] leading-snug text-neg-text">
          {problem}
        </p>
      )}
    </li>
  )
}
