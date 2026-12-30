import { ColumnsIcon, TableIcon } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { ACTION_NEXT, type ActionBoard, type ActionPriority, type ActionStage, type ActionTransition, type BoardAction, type BoardState, type ProviderResult } from '../../contracts'
import { EmptyState } from '../../components/EmptyState'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { StatusChip, type ChipTone } from '../../components/ui/Chip'
import { SortableTable, type Column } from '../../components/ui/SortableTable'
import type { AsyncState } from '../../data/useAsync'
import { formatDate, formatInteger } from '../../lib/format'
import { Resolved } from '../shared/Resolved'
import { Section } from '../shared/Section'
import { useExportName } from '../shared/useExportName'
import { ACTION_STEP } from './InsightEditor'

/**
 * Tabla de acțiuni (decizia BB): acțiunile brandului pe trei coloane. Gruparea, ordinea, „Întârziată” și numărătorile vin de
 * la `brand_action_board` și sunt aceleași ca pe cardurile paginii. Echipa mută un card prin pașii jurnalului de tranziții
 * (fiecare pas are regulile lui: anularea cere un motiv, măsurarea cere rezultatul), nu prin tragere. Clientul vede tabla,
 * fără butoane, și doar acțiunile pe care i le dă serverul.
 */

const COLUMNS: ReadonlyArray<{ state: Exclude<BoardState, 'cancelled'>; title: string; tint: string; empty: (days: number) => string }> = [
  { state: 'open', title: 'Deschise', tint: 'bg-warn-soft text-warn-text', empty: () => 'Nicio acțiune deschisă.' },
  { state: 'in_progress', title: 'În lucru', tint: 'bg-accent-soft text-accent-text', empty: () => 'Nicio acțiune în lucru.' },
  { state: 'closed', title: 'Încheiate', tint: 'bg-pos-soft text-pos-text', empty: (days) => `Nicio acțiune încheiată în ultimele ${days} de zile.` },
]
const STATE_LABEL: Record<BoardState, { label: string; tone: ChipTone }> = {
  open: { label: 'Deschisă', tone: 'neutral' },
  in_progress: { label: 'În lucru', tone: 'accent' },
  closed: { label: 'Încheiată', tone: 'pos' },
  cancelled: { label: 'Anulată', tone: 'neutral' },
}
export const STAGE_LABEL: Record<ActionStage, string> = { proposed: 'Propusă', agreed: 'Agreată', in_progress: 'În lucru', done: 'Finalizată', measured: 'Măsurată', cancelled: 'Anulată' }
export const PRIORITY_LABEL: Record<ActionPriority, string> = { 1: 'Mare', 2: 'Medie', 3: 'Mică' }

interface Props {
  state: AsyncState<ProviderResult<ActionBoard>>
  onRetry: () => void
  /** Pasul următor al unei acțiuni; pagina deschide dialogul când pasul cere un text. */
  onStep: (action: BoardAction, to: ActionTransition['to']) => void
  /** O scriere e în curs: butoanele așteaptă. */
  busy: boolean
}

export function ActionBoardSection({ state, onRetry, onStep, busy }: Props) {
  const [asTable, setAsTable] = useState(false)
  return (
    <Section
      id="action-board"
      title="Tabla de acțiuni"
      description="Ce este de făcut, cine răspunde și până când."
      action={
        <Button variant="ghost" aria-pressed={asTable} icon={asTable ? <ColumnsIcon size={14} aria-hidden="true" /> : <TableIcon size={14} aria-hidden="true" />} onClick={() => setAsTable((t) => !t)} className="print:hidden">
          {asTable ? 'Vezi tabla' : 'Vezi ca tabel'}
        </Button>
      }
    >
      <Resolved state={state} onRetry={onRetry} loadingLabel="Se încarcă tabla de acțiuni" skeletonClass="h-56">
        {(d) => (asTable ? <BoardTable board={d} onStep={onStep} busy={busy} /> : <Board board={d} onStep={onStep} busy={busy} />)}
      </Resolved>
    </Section>
  )
}

function Board({ board: d, onStep, busy }: { board: ActionBoard; onStep: Props['onStep']; busy: boolean }) {
  const shown = d.counts.open + d.counts.in_progress + d.counts.closed
  if (shown === 0) {
    return (
      <>
        <EmptyState compact title="Nicio acțiune pe tablă" text={d.can_edit ? 'Adaugă o acțiune dintr-o analiză, cu „Adaugă acțiune”. Apare aici în coloana „Deschise”.' : 'Acțiunile apar aici după ce echipa le agreează.'} />
        <Notes board={d} />
      </>
    )
  }
  return (
    <>
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
        {COLUMNS.map((col) => {
          const items = d.actions.filter((a) => a.state === col.state)
          const total = d.counts[col.state]
          return (
            <section key={col.state} aria-labelledby={`board-${col.state}`} data-testid="board-column" data-state={col.state} className="flex min-w-0 flex-col gap-2.5 rounded-xl bg-surface-2 p-3">
              <h3 id={`board-${col.state}`} className={`flex items-center justify-between gap-2 rounded-lg px-3.5 py-2.5 text-[15px] font-medium ${col.tint}`}>
                {col.title}
                <span className="text-[20px] leading-none tabular-nums" aria-label={`${formatInteger(total)} ${total === 1 ? 'acțiune' : 'acțiuni'}`}>
                  {formatInteger(total)}
                </span>
              </h3>
              {items.length === 0 ? (
                <p className="px-0.5 pb-1 text-[13px] text-text-3">{col.empty(d.window.days)}</p>
              ) : (
                <ul aria-label={`Acțiuni: ${col.title}`} className="flex flex-col gap-2.5">
                  {items.map((a) => (
                    <Card key={a.id} action={a} canEdit={d.can_edit} onStep={onStep} busy={busy} />
                  ))}
                </ul>
              )}
              {total > items.length && <p className="px-0.5 text-[12px] text-text-2">{`Sunt afișate primele ${formatInteger(items.length)} din ${formatInteger(total)}.`}</p>}
            </section>
          )
        })}
      </div>
      <Notes board={d} />
    </>
  )
}

function Notes({ board: d }: { board: ActionBoard }) {
  return (
    <div className="flex flex-col gap-1 text-[12.5px] leading-snug text-text-2">
      <p>{`„Deschise” și „În lucru” arată starea de acum. „Încheiate” sunt acțiunile încheiate în ultimele ${d.window.days} de zile. Tabla nu depinde de perioada aleasă în pagină.`}</p>
      {d.counts.cancelled > 0 && <p>{d.counts.cancelled === 1 ? 'O acțiune anulată în aceeași perioadă apare doar în tabel.' : `${formatInteger(d.counts.cancelled)} acțiuni anulate în aceeași perioadă apar doar în tabel.`}</p>}
      {!d.can_edit && <p>Doar echipa Analyzator mută acțiunile dintr-o coloană în alta.</p>}
    </div>
  )
}

function Steps({ action: a, onStep, busy }: { action: BoardAction; onStep: Props['onStep']; busy: boolean }) {
  const next = ACTION_NEXT[a.stage]
  if (next.length === 0) return null
  return (
    <span className="flex flex-wrap gap-1.5">
      {next.map((to) => (
        <Button key={to} variant={to === 'cancelled' ? 'ghost' : 'secondary'} onClick={() => onStep(a, to)} disabled={busy} aria-label={`${ACTION_STEP[to].label}: ${a.title}`}>
          {ACTION_STEP[to].label}
        </Button>
      ))}
    </span>
  )
}

function Card({ action: a, canEdit, onStep, busy }: { action: BoardAction; canEdit: boolean; onStep: Props['onStep']; busy: boolean }) {
  const row = 'contents'
  const dt = 'text-text-2'
  return (
    <li data-testid="board-card" className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
      <div className="flex flex-wrap items-start gap-1.5">
        <h4 className="min-w-0 flex-1 basis-40 text-[13.5px] font-semibold leading-snug">{a.title}</h4>
        {a.overdue && <StatusChip tone="neg">Întârziată</StatusChip>}
        {canEdit && <StatusChip tone="neutral">{STAGE_LABEL[a.stage]}</StatusChip>}
      </div>
      <p className="text-[12px] leading-snug text-text-2">
        Din analiza „{a.insight.title}”{canEdit && a.insight.status !== 'published' ? ', încă nepublicată' : ''}
      </p>
      <div className="flex items-center gap-2">
        <Avatar name={a.owner.name} size="sm" tone="accent" />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[12.5px] font-medium">{a.owner.name}</span>
          <span className="block truncate text-[11.5px] text-text-2">{a.owner.role}</span>
        </span>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[12.5px] leading-snug">
        <div className={row}>
          <dt className={dt}>Termen</dt>
          <dd>{a.due ? <span className="font-mono text-[12px]">{formatDate(a.due)}</span> : <span className="text-text-3">Fără termen</span>}</dd>
        </div>
        {a.implemented_at && (
          <div className={row}>
            <dt className={dt}>Încheiată</dt>
            <dd className="font-mono text-[12px]">{formatDate(a.implemented_at)}</dd>
          </div>
        )}
        {a.priority && (
          <div className={row}>
            <dt className={dt}>Prioritate</dt>
            <dd>{PRIORITY_LABEL[a.priority]}</dd>
          </div>
        )}
        {a.tracked_metric && (
          <div className={row}>
            <dt className={dt}>Indicator urmărit</dt>
            <dd>{a.tracked_metric.label}</dd>
          </div>
        )}
        {a.effort && (
          <div className={row}>
            <dt className={dt}>Efort</dt>
            <dd>{a.effort}</dd>
          </div>
        )}
        {a.result_note && (
          <div className={row}>
            <dt className={dt}>Efect observat</dt>
            <dd>{a.result_note}</dd>
          </div>
        )}
      </dl>
      {a.stage === 'done' && <p className="text-[12px] leading-snug text-text-2">Efectul observat nu a fost încă notat.</p>}
      {canEdit && <Steps action={a} onStep={onStep} busy={busy} />}
    </li>
  )
}

/** Aceleași acțiuni, ca tabel sortabil cu export; aici apar și cele anulate. */
function BoardTable({ board: d, onStep, busy }: { board: ActionBoard; onStep: Props['onStep']; busy: boolean }) {
  const exportName = useExportName('actiuni')
  const columns = useMemo<Column<BoardAction>[]>(() => {
    const base: Column<BoardAction>[] = [
      { key: 'title', header: 'Acțiune', cardTitle: true, sortValue: (a) => a.title, render: (a) => <span className="font-medium">{a.title}</span> },
      { key: 'insight', header: 'Din analiza', sortValue: (a) => a.insight.title, render: (a) => <span className="text-text-2">{a.insight.title}</span> },
      { key: 'owner', header: 'Responsabil', sortValue: (a) => a.owner.name, render: (a) => a.owner.name },
      {
        key: 'due',
        header: 'Termen',
        sortValue: (a) => a.due,
        exportValue: (a) => a.due ?? '',
        render: (a) =>
          a.due ? (
            <span className="inline-flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[12px]">{formatDate(a.due)}</span>
              {a.overdue && <StatusChip tone="neg">Întârziată</StatusChip>}
            </span>
          ) : (
            <span className="text-text-3">Fără termen</span>
          ),
      },
      {
        key: 'state',
        header: 'Stare',
        sortValue: (a) => STATE_LABEL[a.state].label,
        exportValue: (a) => (d.can_edit ? STAGE_LABEL[a.stage] : STATE_LABEL[a.state].label),
        render: (a) => <StatusChip tone={STATE_LABEL[a.state].tone}>{d.can_edit ? STAGE_LABEL[a.stage] : STATE_LABEL[a.state].label}</StatusChip>,
      },
      { key: 'priority', header: 'Prioritate', sortValue: (a) => a.priority, exportValue: (a) => (a.priority ? PRIORITY_LABEL[a.priority] : ''), render: (a) => (a.priority ? PRIORITY_LABEL[a.priority] : <span className="text-text-3">Nestabilită</span>) },
      {
        key: 'plan',
        header: 'Plan și efect',
        exportValue: (a) => [a.effort ? `Efort: ${a.effort}` : null, a.tracked_metric ? `Indicator urmărit: ${a.tracked_metric.label}` : null, a.result_note ? `Efect observat: ${a.result_note}` : null].filter(Boolean).join(' · '),
        render: (a) => (
          <span className="text-[12.5px] text-text-2">
            {[a.effort ? `Efort: ${a.effort}` : null, a.tracked_metric ? `Indicator urmărit: ${a.tracked_metric.label}` : null, a.result_note ? `Efect observat: ${a.result_note}` : null].filter(Boolean).join(' · ') || <span className="text-text-3">Necompletat</span>}
          </span>
        ),
      },
    ]
    if (!d.can_edit) return base
    return [...base, { key: 'step', header: 'Pas următor', render: (a) => (ACTION_NEXT[a.stage].length === 0 ? <span className="text-text-3">Niciunul</span> : <Steps action={a} onStep={onStep} busy={busy} />) }]
  }, [d.can_edit, onStep, busy])
  return (
    <>
      <SortableTable caption="Acțiuni" exportFileName={exportName} columns={columns} rows={d.actions} rowKey={(a) => a.id} pageSize={10} emptyText="Brandul nu are acțiuni deschise, în lucru sau încheiate de curând." />
      <Notes board={{ ...d, counts: { ...d.counts, cancelled: 0 } }} />
    </>
  )
}
