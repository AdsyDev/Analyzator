import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DOMAIN_TYPES, type AiDomainRow, type AiDomainTypes, type Brand, type DomainType } from '../../contracts'
import { TagIcon } from '@phosphor-icons/react'
import { StatusChip } from '../../components/ui/Chip'
import { EmptyState } from '../../components/EmptyState'
import { Menu } from '../../components/ui/Menu'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import { useProviders } from '../../data/DataProvidersContext'
import { useAsync } from '../../data/useAsync'
import { DOMAIN_TYPE_LABELS, domainTypeLabel, domainTypeOrigin } from '../../lib/domainTypes'
import { formatDate, formatInteger } from '../../lib/format'
import { brandPath } from '../../lib/navigation'
import { useLayout } from '../../routing/AppLayout'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/**
 * Domenii citate (Etapa 5, punctul 1; decizia AZ): echipa agenției spune ce fel de sursă este fiecare domeniu citat în
 * răspunsurile AI. Site-ul propriu și competitorii din set sunt recunoscuți automat de server; aici se clasifică restul.
 * Lista, tipurile și numărătorile vin de la `brand_ai_domain_types`; scrierea trece prin RLS (administratorul agenției și
 * strategistul). Clientul nu ajunge pe ecran, iar serverul îl refuză.
 */
export function DomainTypesPage() {
  const { brand } = useLayout()
  if (!brand) return null
  return <DomainTypesView key={brand.id} brand={brand} />
}

function DomainTypesView({ brand }: { brand: Brand }) {
  const providers = useProviders()
  const initial = useAsync(() => providers.ai.domainTypes(brand.id), [providers, brand.id])
  // După o salvare, lista se recitește pe tăcute: tabelul nu dispare sub un schelet la fiecare domeniu clasificat.
  const [fresh, setFresh] = useState<AiDomainTypes | null>(null)
  const [saving, setSaving] = useState<string | null>(null)
  const [problem, setProblem] = useState<{ domain: string; message: string } | null>(null)

  async function save(domain: string, type: DomainType | null) {
    setSaving(domain)
    setProblem(null)
    const result = await providers.ai.setDomainType(brand, domain, type)
    if (result.kind !== 'ready') {
      setProblem({ domain, message: result.kind === 'error' ? result.message : 'Clasificarea nu a putut fi salvată. Reîncearcă.' })
      setSaving(null)
      return
    }
    const again = await providers.ai.domainTypes(brand.id)
    if (again.kind === 'ready') setFresh(again.data)
    else setProblem({ domain, message: 'Tipul a fost salvat, dar lista nu a putut fi recitită. Reîncarcă pagina.' })
    setSaving(null)
  }

  // Ecranul nu are perioadă: lipsa colectării se spune aici, pe nume, nu în mesajul „Pentru perioada selectată…”.
  if (initial.state.status === 'done' && initial.state.value.kind === 'not_connected') {
    return <EmptyState icon={<TagIcon size={36} weight="thin" />} title="Niciun domeniu de clasificat" text={initial.state.value.reason} />
  }

  return (
    <Resolved state={initial.state} onRetry={initial.reload} loadingLabel="Se încarcă domeniile citate" skeletonClass="h-64">
      {(first) => <Listing data={fresh ?? first} brand={brand} saving={saving} problem={problem} onSave={save} />}
    </Resolved>
  )
}

type Filter = 'all' | 'unclassified' | 'manual' | 'auto'
const FILTERS: ReadonlyArray<{ value: Filter; label: string; test: (r: AiDomainRow) => boolean }> = [
  { value: 'all', label: 'Toate domeniile', test: () => true },
  { value: 'unclassified', label: 'Neclasificate', test: (r) => r.type === null },
  { value: 'manual', label: 'Clasificate de agenție', test: (r) => r.type_origin === 'manual' },
  { value: 'auto', label: 'Recunoscute automat', test: (r) => r.type_origin === 'source' || r.type_origin === 'competitor_set' },
]
const TRIGGER = 'h-9 rounded-full border border-border bg-surface px-3.5 text-[13.5px] font-medium text-text hover:border-border-strong'
/** Valoarea din listă pentru „fără clasificarea agenției”. */
const NONE = ''

function Listing({ data: d, brand, saving, problem, onSave }: { data: AiDomainTypes; brand: Brand; saving: string | null; problem: { domain: string; message: string } | null; onSave: (domain: string, type: DomainType | null) => void }) {
  // Cât există domenii neclasificate, ecranul pornește pe ele: sunt ce e de făcut.
  const [filter, setFilter] = useState<Filter>(d.domains_unclassified > 0 ? 'unclassified' : 'all')
  const active = FILTERS.find((f) => f.value === filter) ?? FILTERS[0]!
  const rows = useMemo(() => d.domains.filter(active.test), [d.domains, active])

  const columns = useMemo<Column<AiDomainRow>[]>(
    () => [
      { key: 'domain', header: 'Domeniu', cardTitle: true, sortValue: (r) => r.domain, render: (r) => <span className="font-mono text-[12.5px] font-medium">{r.domain}</span> },
      { key: 'citations', header: 'Citări', align: 'right', sortValue: (r) => r.citations, render: (r) => <span className="font-semibold tabular-nums">{formatInteger(r.citations)}</span> },
      { key: 'answers', header: 'Răspunsuri', align: 'right', sortValue: (r) => r.answers, render: (r) => <span className="tabular-nums">{formatInteger(r.answers)}</span> },
      {
        key: 'last',
        header: 'Ultima citare',
        sortValue: (r) => r.last_cited_on,
        render: (r) => (r.last_cited_on ? <span className="whitespace-nowrap font-mono text-[12px]">{formatDate(r.last_cited_on)}</span> : <span className="text-text-3">Fără date</span>),
      },
      {
        key: 'type',
        header: 'Tip',
        sortValue: (r) => (r.type === null ? null : domainTypeLabel(r.type)),
        exportValue: (r) => domainTypeLabel(r.type),
        render: (r) => {
          // Site-ul propriu vine marcat de sursă și nu se reclasifică; restul se pot schimba de cine are dreptul.
          if (!d.can_edit || r.type_origin === 'source') return <StatusChip tone={r.type === 'own' ? 'accent' : 'neutral'}>{domainTypeLabel(r.type)}</StatusChip>
          return (
            <span className="flex flex-col items-start gap-1">
              <select
                aria-label={`Tipul domeniului ${r.domain}`}
                value={r.manual_type ?? NONE}
                disabled={saving !== null}
                onChange={(e) => onSave(r.domain, e.target.value === NONE ? null : (e.target.value as DomainType))}
                className="h-8 max-w-full rounded-md border border-border bg-surface px-2 text-[13px] disabled:opacity-60"
              >
                <option value={NONE}>{r.type_origin === 'competitor_set' ? 'Automat: competitor' : 'Neclasificat'}</option>
                {DOMAIN_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {DOMAIN_TYPE_LABELS[t].one}
                  </option>
                ))}
              </select>
              {saving === r.domain && <span className="text-[12px] text-text-2">Se salvează…</span>}
              {problem?.domain === r.domain && (
                <span role="alert" className="max-w-[32ch] text-[12px] leading-snug text-neg-text">
                  {problem.message}
                </span>
              )}
            </span>
          )
        },
      },
      { key: 'origin', header: 'De unde vine tipul', render: (r) => <span className="text-[12.5px] leading-snug text-text-2">{domainTypeOrigin(r.type_origin)}</span>, exportValue: (r) => domainTypeOrigin(r.type_origin) },
    ],
    [d.can_edit, saving, problem, onSave],
  )

  return (
    <div className="flex flex-col gap-5">
      <dl aria-label="Domeniile citate, pe scurt" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Tile label="Domenii citate" value={formatInteger(d.domains_total)} note="în toate răspunsurile AI colectate" />
        <Tile label="Neclasificate" value={formatInteger(d.domains_unclassified)} note={d.domains_unclassified === 0 ? 'Toate domeniile au un tip.' : 'apar ca „Neclasificate încă” în grafic'} />
        <Tile label="Citări fără tip" value={formatInteger(d.citations_unclassified)} note={`din ${formatInteger(d.citations_total)} ${d.citations_total === 1 ? 'citare' : 'de citări'}`} />
      </dl>

      <Section
        id="domain-types"
        title="Clasificarea domeniilor"
        description="Alege tipul fiecărui domeniu. Schimbarea se salvează pe loc și se vede imediat în „Vizibilitate în AI”."
        action={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Menu
              label="Filtrează domeniile"
              value={filter}
              options={FILTERS.map((f) => ({ value: f.value, label: f.label }))}
              onSelect={(v) => setFilter(v as Filter)}
              triggerClassName={TRIGGER}
              trigger={
                <>
                  <span className="text-text-2">Arată:</span>
                  <span>{active.label}</span>
                </>
              }
            />
            <Link to={brandPath(brand.id, 'ai')} className="inline-flex h-9 items-center rounded-full border border-text px-4 text-[13.5px] font-semibold transition-colors hover:bg-text hover:text-bg">
              Vezi graficul
            </Link>
          </div>
        }
      >
        <SortableTable
          caption="Clasificarea domeniilor citate"
          columns={columns}
          rows={rows}
          rowKey={(r) => r.domain}
          pageSize={15}
          emptyText={filter === 'unclassified' ? 'Niciun domeniu neclasificat: toate au un tip.' : d.domains.length === 0 ? 'Răspunsurile AI colectate nu citează încă niciun domeniu.' : 'Niciun domeniu în filtrul ales.'}
        />
        <div className="flex flex-col gap-1 text-[12.5px] leading-snug text-text-2">
          <p>Site-ul brandului e recunoscut automat și nu se reclasifică. Domeniile competitorilor din setul în vigoare sunt recunoscute automat, dar le poți da alt tip; alegerea ta are prioritate.</p>
          <p>Un domeniu fără tip rămâne „Neclasificat”: nu îl trecem la „Altele”. Clasificarea e a acestui brand.</p>
          {!d.can_edit && <p>Doar administratorul agenției și strategistul pot schimba clasificarea.</p>}
          {d.domains_total > d.domains.length && <p>{`Sunt afișate primele ${formatInteger(d.domains.length)} din ${formatInteger(d.domains_total)} domenii, cele neclasificate întâi.`}</p>}
        </div>
      </Section>
    </div>
  )
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div data-testid="domain-card" className="flex flex-col rounded-xl border border-border bg-surface px-4 pb-3.5 pt-4 shadow-1">
      <dt className="text-[13px] font-semibold leading-snug text-text-2">{label}</dt>
      <dd className="mt-2 font-display text-[28px] font-semibold leading-none tracking-[-0.02em] tabular-nums max-sm:text-[24px]">{value}</dd>
      <p className="mt-1.5 text-[12px] leading-snug text-text-2">{note}</p>
    </div>
  )
}
