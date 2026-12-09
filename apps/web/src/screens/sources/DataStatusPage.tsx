import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { Brand, DataChannel, DataChannelState, DataStatus, MetricDefinition, SetupGaps } from '../../contracts'
import { DATA_CHANNEL_STATES } from '../../contracts'
import { StatusChip, type ChipTone } from '../../components/ui/Chip'
import { InfoTip } from '../../components/ui/InfoTip'
import { Menu } from '../../components/ui/Menu'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import { useProviders } from '../../data/DataProvidersContext'
import { useAsync } from '../../data/useAsync'
import { cn } from '../../lib/cn'
import { DATA_CHANNEL_FEEDS, DATA_STATE, ISSUE_KIND, coverageDetail, dataChannelFrequency, dataChannelName, disconnectedReason, formatShare, issueText, lastRunNote } from '../../lib/dataStatus'
import { formatDate, formatDateTime, formatInteger, formatRange } from '../../lib/format'
import { needsCompetitorSet, setupGapText } from '../../lib/setupGaps'
import { BRAND_NAV, brandPath, sitePath } from '../../lib/navigation'
import { channelName, sourceName } from '../../lib/sources'
import { useLayout } from '../../routing/AppLayout'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'

/**
 * Starea datelor (Etapa 4; macheta din decembrie 2026, decizia AY): cât de proaspete și cât de complete sunt datele,
 * pe fiecare canal. Ecranul e al echipei agenției: informațiile despre sincronizare nu ajung la client (deciziile AH
 * și AV), iar serverul îl refuză. Stările, acoperirea, cardurile și problemele vin calculate de `brand_data_status`;
 * registrul vine cu aceleași texte ca tooltipurile cardurilor. Aici nu se calculează nimic.
 */
export function DataStatusPage() {
  const { brand, user } = useLayout()
  if (!brand) return null
  return <DataStatusView brand={brand} canManage={user.role === 'agency_admin'} />
}

function DataStatusView({ brand, canManage }: { brand: Brand; canManage: boolean }) {
  const providers = useProviders()
  const status = useAsync(() => providers.sources.dataStatus(brand.id), [providers, brand.id])
  const registry = useAsync(() => providers.metrics.registry(), [providers])
  // Lista „De configurat” se citește separat: o eroare a ei nu ascunde restul ecranului.
  const gaps = useAsync(() => providers.sources.setupGaps(brand.id), [providers, brand.id])
  return (
    <Resolved state={status.state} onRetry={status.reload} loadingLabel="Se încarcă starea datelor" skeletonClass="h-64">
      {(d) => (
        <div className="flex flex-col gap-5">
          <Cards status={d} />
          <Channels status={d} brand={brand} canManage={canManage} />
          <Section id="data-setup" title="De configurat" description="Ce se colectează deja, dar nu ajunge în rapoarte fără o legătură făcută de echipă.">
            <Resolved state={gaps.state} onRetry={gaps.reload} loadingLabel="Se încarcă lista „De configurat”" skeletonClass="h-24">
              {(g) => <SetupGapsList gaps={g} brand={brand} />}
            </Resolved>
          </Section>
          <div className="az-grid az-pair">
            <Issues status={d} className="az-s5" />
            <Section id="data-registry" title="Registrul de indicatori" description="Definiția fiecărui indicator, pe înțelesul tuturor." className="az-s7">
              <Resolved state={registry.state} onRetry={registry.reload} loadingLabel="Se încarcă registrul de indicatori" skeletonClass="h-48">
                {(defs) => <Registry definitions={defs} />}
              </Resolved>
            </Section>
          </div>
        </div>
      )}
    </Resolved>
  )
}

const missing = (text: string, title?: string) => (
  <span title={title} className="text-text-3">
    {text}
  </span>
)

/** Cele patru carduri. Fiecare număr vine de la server; o valoare lipsă e spusă în cuvinte, nu desenată ca zero. */
function Cards({ status: d }: { status: DataStatus }) {
  const s = d.summary
  const tiles: Array<{ label: string; tech: string; help: string; value: ReactNode; note?: string }> = [
    {
      label: 'Canale la zi',
      tech: 'din cele urmărite',
      help: 'Canale pentru care datele au sosit în fereastra lor normală.',
      value: s.tracked === 0 ? null : `${formatInteger(s.current)} din ${formatInteger(s.tracked)}`,
      note: s.tracked === 0 ? 'Niciun canal conectat încă.' : undefined,
    },
    {
      label: 'Acoperire medie',
      tech: `pe ultimele ${d.window.days} de zile`,
      help: `Cât din ultimele ${d.window.days} de zile este acoperit, în medie, pe canalele urmărite.`,
      value: formatShare(s.coverage_mean),
      note: s.coverage_mean === null ? 'Niciun canal urmărit nu are acoperire de calculat.' : formatRange(d.window.from, d.window.to),
    },
    {
      label: 'Indicatori cu definiție provizorie',
      tech: 'în registrul de metrici',
      help: 'Indicatori a căror definiție trebuie confirmată pe date reale.',
      value: formatInteger(s.definitions_draft),
      note: `din ${formatInteger(s.definitions_total)} de indicatori`,
    },
    {
      label: 'Ultima actualizare',
      tech: 'pe orice canal',
      help: 'Când a intrat ultima dată ceva nou în aplicație.',
      value: s.last_import_at ? formatDateTime(s.last_import_at) : null,
      note: s.last_import_at ? undefined : 'Niciun import încă.',
    },
  ]
  return (
    <dl aria-label="Starea datelor, pe scurt" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} data-testid="status-card" className="flex flex-col rounded-xl border border-border bg-surface px-4 pb-3.5 pt-4 shadow-1">
          <dt className="flex items-center gap-1.5 text-[13px] font-semibold leading-snug text-text-2">
            {t.label}
            <InfoTip>{t.help}</InfoTip>
          </dt>
          <p className="text-[11px] font-semibold uppercase leading-relaxed tracking-[0.06em] text-text-3">{t.tech}</p>
          <dd className={cn('mt-2 font-display font-semibold leading-none tracking-[-0.02em] tabular-nums', t.value === null ? 'text-[15px] text-text-2' : 'text-[28px] max-sm:text-[24px]')}>{t.value ?? 'Fără date'}</dd>
          {t.note && <p className="mt-1.5 text-[12px] leading-snug text-text-2">{t.note}</p>}
        </div>
      ))}
    </dl>
  )
}

const STATE_ORDER: Record<DataChannelState, number> = { failing: 0, delayed: 1, no_data: 2, current: 3, not_connected: 4 }
const moduleLabel = (segment: string) => BRAND_NAV.find((i) => i.segment === segment)?.label ?? null

function CoverageCell({ channel: c }: { channel: DataChannel }) {
  const share = formatShare(c.coverage)
  if (share === null || c.coverage === null) {
    return c.state === 'not_connected' ? missing('Fără date') : missing('Nu se aplică', 'O zi fără date e legitimă pe acest canal, deci acoperirea pe zile nu se calculează.')
  }
  return (
    <span title={coverageDetail(c) ?? undefined} className="flex min-w-[7.5rem] items-center gap-2">
      <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-neutral-soft">
        <span data-testid="coverage-bar" className="block h-full rounded-full bg-accent" style={{ width: `${Math.round(c.coverage * 100)}%` }} />
      </span>
      <span className="w-11 flex-none text-right font-mono text-[12px] tabular-nums">{share}</span>
    </span>
  )
}

function channelColumns(brand: Brand): Column<DataChannel>[] {
  return [
    {
      key: 'channel',
      header: 'Canal de date',
      cardTitle: true,
      sortValue: (c) => `${dataChannelName(c)} ${sourceName(c.source)}`,
      render: (c) => (
        <span className="flex flex-col">
          <span className="font-medium">{dataChannelName(c)}</span>
          {/* Numele sursei: ecranul e doar al agenției (decizia AY). */}
          <span className="text-[12px] leading-snug text-text-2">{sourceName(c.source)}</span>
        </span>
      ),
    },
    {
      key: 'feeds',
      header: 'Ce alimentează',
      render: (c) => (
        <span className="text-[13px]">
          {DATA_CHANNEL_FEEDS[c.key].map((segment, i) => {
            const label = moduleLabel(segment)
            if (!label) return null
            return (
              <span key={segment}>
                {i > 0 && ', '}
                <Link to={brandPath(brand.id, segment)} className="text-accent-text hover:underline">
                  {label}
                </Link>
              </span>
            )
          })}
        </span>
      ),
    },
    {
      key: 'state',
      header: 'Stare',
      sortValue: (c) => STATE_ORDER[c.state],
      exportValue: (c) => DATA_STATE[c.state].label,
      render: (c) => {
        const reason = disconnectedReason(c.reason)
        const note = c.state === 'not_connected' ? null : lastRunNote(c)
        return (
          <span className="flex flex-col items-start gap-1">
            <span title={DATA_STATE[c.state].help}>
              <StatusChip tone={DATA_STATE[c.state].tone}>{DATA_STATE[c.state].label}</StatusChip>
            </span>
            {reason && <span className="text-[12px] leading-snug text-text-2">{reason.charAt(0).toUpperCase() + reason.slice(1)}.</span>}
            {note && <span className="max-w-[34ch] text-[12px] leading-snug text-text-2">{note}</span>}
          </span>
        )
      },
    },
    { key: 'data_as_of', header: 'Date până la', sortValue: (c) => c.data_as_of, render: (c) => (c.data_as_of ? <span className="whitespace-nowrap font-mono text-[12px]">{formatDate(c.data_as_of)}</span> : missing('Fără date')) },
    { key: 'coverage', header: 'Acoperire', sortValue: (c) => c.coverage, render: (c) => <CoverageCell channel={c} /> },
    { key: 'frequency', header: 'Frecvență', sortValue: (c) => dataChannelFrequency(c), render: (c) => dataChannelFrequency(c) },
    {
      key: 'last_import',
      header: 'Ultima actualizare',
      sortValue: (c) => c.last_import_at,
      render: (c) => (c.last_import_at ? <span className="whitespace-nowrap font-mono text-[12px]">{formatDateTime(c.last_import_at)}</span> : missing('Niciun import')),
    },
  ]
}

const ALL = 'all'
const TRIGGER = 'h-9 rounded-full border border-border bg-surface px-3.5 text-[13.5px] font-medium text-text hover:border-border-strong'

/** „Canalele brandului”: un rând pe canal și sursă, cu filtrul „Stare”. Ordinea e a serverului (cea din machetă). */
function Channels({ status: d, brand, canManage }: { status: DataStatus; brand: Brand; canManage: boolean }) {
  const [state, setState] = useState<DataChannelState | typeof ALL>(ALL)
  const columns = useMemo(() => channelColumns(brand), [brand])
  const present = DATA_CHANNEL_STATES.filter((s) => d.channels.some((c) => c.state === s))
  const options = [{ value: ALL, label: 'Toate canalele' }, ...present.map((s) => ({ value: s, label: DATA_STATE[s].label }))]
  // O stare care nu mai există în răspuns (după reîncărcare) nu lasă tabelul gol fără explicație.
  const active = state !== ALL && present.includes(state) ? state : ALL
  const rows = active === ALL ? d.channels : d.channels.filter((c) => c.state === active)
  const tracked = d.summary.tracked
  return (
    <Section
      id="data-channels"
      title="Canalele brandului"
      description="Fiecare canal de date, ce ecrane alimentează și în ce stare este."
      action={
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Menu
            // Numele accesibil diferă de antetul coloanei „Stare”, care e și el buton (de sortare).
            label="Filtrează după stare"
            value={active}
            options={options}
            onSelect={(v) => setState(v as DataChannelState | typeof ALL)}
            triggerClassName={TRIGGER}
            trigger={
              <>
                <span className="text-text-2">Stare:</span>
                <span>{options.find((o) => o.value === active)?.label}</span>
              </>
            }
          />
          {/* Sursele se conectează și se repară în pagina site-ului, doar de către administratorul agenției. */}
          {canManage && (
            <Link to={sitePath(brand.id)} className="inline-flex h-9 items-center rounded-full border border-text px-4 text-[13.5px] font-semibold transition-colors hover:bg-text hover:text-bg">
              Deschide sursele site-ului
            </Link>
          )}
        </div>
      }
    >
      <SortableTable caption="Canalele brandului" columns={columns} rows={rows} rowKey={(c) => c.key} pageSize={12} emptyText="Niciun canal în starea aleasă." />
      <p className="text-[12.5px] leading-snug text-text-2">
        {tracked === 0 ? 'Niciun canal urmărit încă.' : tracked === 1 ? 'Un canal urmărit' : `${formatInteger(tracked)} canale urmărite`}
        {tracked > 0 && ` din ${formatInteger(d.channels.length)}. `}
        {`Acoperirea se numără pe ultimele ${d.window.days} de zile, încheiate ieri (${formatDate(d.window.to)}); la ${channelName('seomonitor', 'ai_') ?? 'răspunsurile AI'}, măsurate săptămânal, în săptămâni.`}
      </p>
    </Section>
  )
}

/** „Ce lipsește acum”: lista vine din regulile serverului; fără nicio problemă, se spune asta, nu rămâne un bloc gol. */
function Issues({ status: d, className }: { status: DataStatus; className?: string }) {
  const items = d.issues.map((i) => issueText(i, d))
  return (
    <Section id="data-issues" title="Ce lipsește acum" description="Problemele deschise, în cuvinte simple." className={className}>
      {items.length === 0 ? (
        <p className="rounded-lg bg-pos-soft px-3.5 py-3 text-[13.5px] leading-snug text-pos-text">Nicio problemă deschisă: toate canalele urmărite sunt la zi.</p>
      ) : (
        <ul aria-label="Probleme deschise" className="flex flex-col divide-y divide-border">
          {items.map((i) => (
            <li key={i.id} data-kind={i.kind} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold leading-snug">{i.title}</span>
                <span className="mt-0.5 block text-[13px] leading-snug text-text-2">{i.text}</span>
              </span>
              <StatusChip tone={ISSUE_KIND[i.kind].tone}>{ISSUE_KIND[i.kind].label}</StatusChip>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/**
 * Lista „De configurat” (decizia BV): elementele vin calculate de `brand_setup_gaps`, în ordinea serverului. Aici sunt
 * doar formulările și legătura spre locul unde se rezolvă.
 */
function SetupGapsList({ gaps, brand }: { gaps: SetupGaps; brand: Brand }) {
  const items = gaps.items.map((g, i) => setupGapText(g, gaps, i))
  if (items.length === 0) {
    return <p className="rounded-lg bg-pos-soft px-3.5 py-3 text-[13.5px] leading-snug text-pos-text">Nimic de configurat: tot ce se colectează are unde să apară.</p>
  }
  const set = gaps.competitor_set
  return (
    <div className="flex flex-col gap-3">
      <ul aria-label="De configurat" className="flex flex-col divide-y divide-border">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
            <span className="min-w-0 flex-1">
              <span className="block text-[14px] font-semibold leading-snug">{i.title}</span>
              <span className="mt-0.5 block text-[13px] leading-snug text-text-2">{i.text}</span>
            </span>
            <StatusChip tone="neutral">{i.area}</StatusChip>
          </li>
        ))}
      </ul>
      {needsCompetitorSet(gaps) && (
        <p className="text-[13px] leading-snug text-text-2">
          {set ? `Setul în vigoare: versiunea ${formatInteger(set.version)}, din ${formatDate(set.effective_from)}, cu ${formatInteger(set.members)} ${set.members === 1 ? 'competitor' : 'competitori'}. ` : ''}
          <Link to={`${brandPath(brand.id, 'config')}#competitors`} className="font-semibold underline underline-offset-2">
            Deschide setul de competitori
          </Link>
        </p>
      )}
    </div>
  )
}

const LIFECYCLE: Record<MetricDefinition['lifecycle'], { label: string; tone: ChipTone; order: number }> = {
  draft: { label: 'Provizorie', tone: 'warn', order: 0 },
  active: { label: 'Confirmată', tone: 'pos', order: 1 },
  retired: { label: 'Retrasă', tone: 'neutral', order: 2 },
}

const registryColumns: Column<MetricDefinition>[] = [
  {
    key: 'name',
    header: 'Indicator',
    cardTitle: true,
    sortValue: (m) => m.label,
    render: (m) => (
      <span className="flex flex-col">
        <span className="font-medium">{m.label}</span>
        {m.tech_label && <span className="text-[12px] leading-snug text-text-2">{m.tech_label}</span>}
      </span>
    ),
  },
  {
    key: 'meaning',
    header: 'Ce înseamnă',
    // Același text ca în „?” de pe carduri: explicația pe scurt, iar unde lipsește, regula de calcul.
    exportValue: (m) => m.help ?? m.formula,
    render: (m) => (
      <span className="flex flex-col gap-0.5 text-[13px] leading-snug">
        <span>{m.help ?? m.formula}</span>
        {m.lifecycle === 'draft' && m.lifecycle_note && <span className="text-[12px] text-text-2">De confirmat: {m.lifecycle_note}</span>}
      </span>
    ),
  },
  { key: 'channel', header: 'Canal', sortValue: (m) => channelName(m.source, m.metric_key), render: (m) => channelName(m.source, m.metric_key) ?? missing('Nespecificat') },
  { key: 'lifecycle', header: 'Starea definiției', sortValue: (m) => LIFECYCLE[m.lifecycle].order, exportValue: (m) => LIFECYCLE[m.lifecycle].label, render: (m) => <StatusChip tone={LIFECYCLE[m.lifecycle].tone}>{LIFECYCLE[m.lifecycle].label}</StatusChip> },
]

/** „Registrul de indicatori”: definițiile provizorii întâi, apoi restul, alfabetic. Doar citire. */
function Registry({ definitions }: { definitions: MetricDefinition[] }) {
  const rows = useMemo(() => [...definitions].sort((a, b) => LIFECYCLE[a.lifecycle].order - LIFECYCLE[b.lifecycle].order || a.label.localeCompare(b.label, 'ro')), [definitions])
  const draft = definitions.filter((m) => m.lifecycle === 'draft').length
  return (
    <>
      <SortableTable caption="Registrul de indicatori" columns={registryColumns} rows={rows} rowKey={(m) => m.metric_key} pageSize={6} emptyText="Registrul nu are încă indicatori." />
      {definitions.length > 0 && (
        <p className="text-[12.5px] leading-snug text-text-2">
          {draft === 0 ? 'Toate definițiile sunt confirmate.' : draft === 1 ? 'O definiție provizorie' : `${formatInteger(draft)} definiții provizorii`}
          {draft > 0 && `, din ${formatInteger(definitions.length)} de indicatori. O definiție provizorie se confirmă pe date reale; până atunci, cardul ei poartă aceeași mențiune.`}
        </p>
      )}
    </>
  )
}
