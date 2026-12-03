import { useId, useMemo, useState, type FormEvent } from 'react'
import { ANNOTATION_MODULES, type AnnotationList, type AnnotationModule, type Brand, type ChartAnnotation } from '../../contracts'
import { Button } from '../../components/ui/Button'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import { useToast } from '../../components/ui/Toast'
import { useProviders } from '../../data/DataProvidersContext'
import { useAsync } from '../../data/useAsync'
import { formatDate, formatInteger } from '../../lib/format'
import { BRAND_NAV } from '../../lib/navigation'
import { todayBucharest } from '../../lib/period'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { useExportName } from '../shared/useExportName'

/**
 * Adnotări pe grafice (decizia BB): evenimentele notate de echipa agenției, care apar ca linii verticale pe graficele de
 * evoluție ale paginilor alese. Lista vine de la `brand_annotations`, cu schimbările setului de competitori recunoscute
 * automat; scrierea și ștergerea trec prin RLS (echipa agenției). Clientul vede lista, fără formular.
 */

export const LABEL_MAX = 30
const MODULE_LABEL = Object.fromEntries(ANNOTATION_MODULES.map((m) => [m, BRAND_NAV.find((i) => i.segment === m)?.label ?? m])) as Record<AnnotationModule, string>
/** Pe ce grafice apare o adnotare, în cuvinte; paginile, în ordinea meniului. */
export const annotationPlaces = (modules: readonly AnnotationModule[]): string => (modules.length === 0 ? 'Toate graficele de evoluție' : ANNOTATION_MODULES.filter((m) => modules.includes(m)).map((m) => MODULE_LABEL[m]).join(', '))

const field = 'w-full rounded-lg border border-border-strong bg-surface px-3 py-2 text-[13.5px] text-text outline-none focus-visible:border-accent'
const labelCls = 'text-[12.5px] font-semibold'

export function AnnotationsSection({ brand, agencyView }: { brand: Brand; agencyView: boolean }) {
  const providers = useProviders()
  const toast = useToast()
  const initial = useAsync(() => providers.insights.annotations(brand.id), [providers, brand.id])
  // După o scriere, lista se recitește pe tăcute: tabelul nu dispare sub un schelet.
  const [fresh, setFresh] = useState<AnnotationList | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  async function write(key: string, call: () => ReturnType<typeof providers.insights.addAnnotation>, done: string, failedText: string): Promise<boolean> {
    setBusy(key)
    setProblem(null)
    const r = await call().catch(() => ({ kind: 'error' as const, message: failedText }))
    if (r.kind !== 'ready') {
      setProblem(r.kind === 'error' ? r.message : r.reason)
      setBusy(null)
      return false
    }
    toast(done)
    const again = await providers.insights.annotations(brand.id).catch(() => null)
    if (again?.kind === 'ready') setFresh(again.data)
    else setProblem('Modificarea a fost salvată, dar lista nu a putut fi recitită. Reîncarcă pagina.')
    setBusy(null)
    return true
  }

  return (
    <Section
      id="annotations"
      title="Adnotări pe grafice"
      description={agencyView ? 'Evenimentele notate de echipă, care apar ca linii verticale pe graficele de evoluție.' : 'Evenimentele notate de echipa AdSymphony, care apar ca linii verticale pe graficele de evoluție.'}
    >
      <Resolved state={initial.state} onRetry={initial.reload} loadingLabel="Se încarcă adnotările" skeletonClass="h-40">
        {(first) => {
          const d = fresh ?? first
          return (
            <>
              <List
                data={d}
                busy={busy}
                onRemove={(a) => void write(`del:${a.id}`, () => providers.insights.removeAnnotation(brand, a.id), 'Adnotarea a fost ștearsă.', 'Adnotarea nu a putut fi ștearsă. Reîncearcă.')}
              />
              {problem && (
                <p role="alert" className="rounded-lg bg-neg-soft px-3 py-2 text-[12.5px] leading-snug text-neg-text">
                  {problem}
                </p>
              )}
              {d.can_edit && (
                <AddForm
                  busy={busy !== null}
                  saving={busy === 'add'}
                  onAdd={(a) => write('add', () => providers.insights.addAnnotation(brand, a), 'Adnotarea a fost adăugată. Apare pe grafice la următoarea deschidere a paginii.', 'Adnotarea nu a putut fi salvată. Reîncearcă.')}
                />
              )}
            </>
          )
        }}
      </Resolved>
    </Section>
  )
}

function List({ data: d, busy, onRemove }: { data: AnnotationList; busy: string | null; onRemove: (a: ChartAnnotation) => void }) {
  const exportName = useExportName('adnotari')
  const columns = useMemo<Column<ChartAnnotation>[]>(() => {
    const base: Column<ChartAnnotation>[] = [
      { key: 'date', header: 'Data', sortValue: (a) => a.date, render: (a) => <span className="whitespace-nowrap font-mono text-[12px]">{formatDate(a.date)}</span> },
      { key: 'label', header: 'Eveniment', cardTitle: true, sortValue: (a) => a.label, render: (a) => <span className="font-medium">{a.label}</span> },
      { key: 'places', header: 'Apare pe', sortValue: (a) => annotationPlaces(a.modules), render: (a) => <span className="text-text-2">{annotationPlaces(a.modules)}</span> },
      {
        key: 'author',
        header: 'Autor',
        sortValue: (a) => a.author?.name ?? 'Automat',
        render: (a) => (a.author ? a.author.name : <span className="text-text-2">Automat</span>),
      },
    ]
    if (!d.can_edit) return base
    return [
      ...base,
      {
        key: 'remove',
        header: 'Șterge',
        render: (a) =>
          a.kind === 'note' ? (
            <Button variant="ghost" loading={busy === `del:${a.id}`} disabled={busy !== null} onClick={() => onRemove(a)} aria-label={`Șterge adnotarea „${a.label}” din ${formatDate(a.date)}`}>
              Șterge
            </Button>
          ) : (
            <span className="text-text-3">Nu se șterge</span>
          ),
      },
    ]
  }, [d.can_edit, busy, onRemove])
  const notes = d.annotations.filter((a) => a.kind === 'note').length
  return (
    <>
      <SortableTable
        caption="Adnotări pe grafice"
        exportFileName={exportName}
        columns={columns}
        rows={d.annotations}
        rowKey={(a) => a.id}
        pageSize={8}
        emptyText={d.can_edit ? 'Nicio adnotare încă. Notează mai jos primul eveniment.' : 'Echipa nu a notat încă niciun eveniment.'}
      />
      <div className="flex flex-col gap-1 text-[12.5px] leading-snug text-text-2">
        {d.annotations.some((a) => a.kind === 'competitor_set') && <p>Schimbările setului de competitori apar automat, pe graficele care compară brandul cu competitorii{d.can_edit ? ', și nu se șterg de aici' : ''}.</p>}
        {d.total > notes && <p>{`Sunt afișate cele mai recente ${formatInteger(notes)} din ${formatInteger(d.total)} adnotări.`}</p>}
        {d.can_edit && <p>O adnotare nu se modifică: o ștergi și adaugi alta. Clientul le vede pe grafice și în această listă.</p>}
      </div>
    </>
  )
}

function AddForm({ busy, saving, onAdd }: { busy: boolean; saving: boolean; onAdd: (a: { date: string; label: string; modules: AnnotationModule[] }) => Promise<boolean> }) {
  const id = useId()
  const [date, setDate] = useState(() => todayBucharest())
  const [label, setLabel] = useState('')
  const [everywhere, setEverywhere] = useState(true)
  const [modules, setModules] = useState<AnnotationModule[]>([])
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    const text = label.trim().replace(/\s+/g, ' ')
    if (!date) return setError('Alege ziua evenimentului.')
    if (!text) return setError('Scrie o etichetă scurtă pentru eveniment.')
    if (text.length > LABEL_MAX) return setError(`Eticheta are cel mult ${LABEL_MAX} de caractere.`)
    if (!everywhere && modules.length === 0) return setError('Alege cel puțin o pagină sau lasă „Toate graficele de evoluție”.')
    setError(null)
    const saved = await onAdd({ date, label: text, modules: everywhere ? [] : modules })
    if (saved) setLabel('')
  }

  return (
    <form onSubmit={submit} noValidate aria-label="Adnotare nouă" className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 print:hidden">
      <h3 className="text-[14px] font-semibold">Adnotare nouă</h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-date`} className={labelCls}>Data evenimentului</label>
          <input id={`${id}-date`} type="date" value={date} onChange={(e) => setDate(e.target.value)} className={field} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-label`} className={labelCls}>Eveniment</label>
          <input id={`${id}-label`} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={LABEL_MAX} placeholder="de ex. Start campanie" aria-describedby={`${id}-count`} className={field} autoComplete="off" />
          <span id={`${id}-count`} className="text-[12px] tabular-nums text-text-2">{`${label.length} din ${LABEL_MAX} caractere`}</span>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className={`${labelCls} mb-1.5`}>Apare pe</legend>
        <label className="inline-flex items-center gap-2 text-[13.5px]">
          <input type="checkbox" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} className="size-4 accent-[var(--color-accent)]" />
          Toate graficele de evoluție
        </label>
        {!everywhere && (
          <div className="flex flex-wrap gap-x-4 gap-y-2 pl-6">
            {ANNOTATION_MODULES.map((m) => (
              <label key={m} className="inline-flex items-center gap-2 text-[13.5px]">
                <input
                  type="checkbox"
                  checked={modules.includes(m)}
                  onChange={(e) => setModules((cur) => (e.target.checked ? ANNOTATION_MODULES.filter((x) => x === m || cur.includes(x)) : cur.filter((x) => x !== m)))}
                  className="size-4 accent-[var(--color-accent)]"
                />
                {MODULE_LABEL[m]}
              </label>
            ))}
          </div>
        )}
      </fieldset>
      {error && (
        <p role="alert" className="rounded-lg bg-neg-soft px-3 py-2 text-[12.5px] leading-snug text-neg-text">
          {error}
        </p>
      )}
      <div>
        <Button variant="primary" type="submit" loading={saving} disabled={busy}>Adaugă adnotarea</Button>
      </div>
    </form>
  )
}
