import { useId, type ReactNode } from 'react'
import { ArrowRightIcon } from '@phosphor-icons/react'
import contours from '../../assets/sig-a.svg'
import type { DiseaseBar, DiseaseBlock, DiseaseCell, DiseaseItem } from '../../contracts'
import { TrendChart } from '../../components/TrendChart'
import { StatusChip, type ChipTone } from '../../components/ui/Chip'
import { DataCard, DataCardList } from '../../components/ui/DataCard'
import { useIsPhone } from '../../components/ui/useIsPhone'
import { SERIES_COLORS } from '../../lib/chartData'
import { cn } from '../../lib/cn'
import { Section } from '../shared/Section'
import { Paragraphs, Rich } from './Rich'

type Block<K extends DiseaseBlock['kind']> = Extract<DiseaseBlock, { kind: K }>

const NUMBER = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 })
const NO_DATA = 'fără date'
/** `null` e „fără date” (volum prea mic pentru a fi estimat), niciodată 0. */
const barValue = (b: DiseaseBar) => (b.value === null ? NO_DATA : b.of === undefined ? NUMBER.format(b.value) : `${NUMBER.format(b.value)} din ${NUMBER.format(b.of)}`)

/** Aceeași casetă ca `Section`, pentru blocurile al căror titlu are un cuvânt accentuat. */
function Panel({ title, children, hero = false }: { title: string; children?: ReactNode; hero?: boolean }) {
  const id = useId()
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'az-rise relative flex min-w-0 flex-col gap-4 overflow-hidden rounded-xl px-4 py-[18px] sm:px-[26px] sm:py-6 print:break-inside-avoid',
        hero ? 'bg-hero text-hero-text sm:px-8 sm:py-9' : 'border border-border bg-surface',
      )}
    >
      {hero && <img src={contours} alt="" aria-hidden="true" className="pointer-events-none absolute -right-[330px] -top-[130px] w-[720px] max-w-none opacity-20 print:hidden" />}
      <h2 id={id} className={cn('relative font-display leading-[1.25]', hero ? 'max-w-[30ch] text-[24px] font-normal sm:text-[32px]' : 'max-w-[44ch] text-[20px] sm:text-[24px]')}>
        <Rich text={title} />
      </h2>
      {children}
    </section>
  )
}

function Bars({ label, max, items }: { label: string; max: number; items: readonly DiseaseBar[] }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-3">
      {items.map((b) => (
        <li key={b.label} className="flex flex-col gap-1.5">
          <span className="flex items-baseline justify-between gap-3 text-[14px] leading-snug">
            <span className={cn('min-w-0 [overflow-wrap:anywhere]', b.highlight && 'font-medium')}>{b.label}</span>
            <span className={cn('flex-none tabular-nums', b.value === null ? 'text-text-3' : 'font-medium')}>{barValue(b)}</span>
          </span>
          {/* Fără date nu are bară deloc; zero are șina goală. */}
          {b.value !== null && (
            <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-r-[4px] bg-neutral-soft">
              {b.value > 0 && <span className="block h-full min-w-[3px] rounded-r-[4px] bg-accent" style={{ width: `${(b.value / max) * 100}%` }} />}
            </span>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Numărătoarea ca puncte. Cifra („1 din 20”) e scrisă deasupra, deci punctele sunt decor pentru cititoarele de ecran. */
function Dots({ filled, total }: { filled: number; total: number }) {
  return (
    <span aria-hidden="true" data-testid="dots" className="flex flex-wrap gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn('rounded-full', total > 40 ? 'size-1.5' : 'size-2.5', i < filled ? 'bg-accent' : 'bg-neutral-soft')} />
      ))}
    </span>
  )
}

function Items({ items }: { items: readonly DiseaseItem[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(240px,1fr))]">
      {items.map((i) => (
        <li key={i.title} className={cn('flex flex-col gap-2 rounded-lg px-4 py-4', i.highlight ? 'bg-accent-soft' : 'bg-surface-2')}>
          <h3 className="text-[16px] font-medium leading-snug">{i.title}</h3>
          <Paragraphs text={i.text} className="text-[14px] leading-relaxed text-text-2" />
          {i.list && (
            <ul className="flex list-disc flex-col gap-1.5 pl-4 text-[14px] leading-snug text-text-2">
              {i.list.map((t) => <li key={t}>{t}</li>)}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}

const Note = ({ text }: { text?: string }) => (text ? <p className="text-[13px] leading-snug text-text-3"><Rich text={text} /></p> : null)

const STATE_TONE: Record<'yes' | 'partial' | 'no', ChipTone> = { yes: 'pos', partial: 'warn', no: 'neutral' }

function Cell({ cell }: { cell: DiseaseCell }) {
  if ('number' in cell) return <span className="font-medium tabular-nums">{NUMBER.format(cell.number)}</span>
  if ('state' in cell) return <StatusChip tone={STATE_TONE[cell.state]}>{cell.text}</StatusChip>
  if (cell.text === '') return <span className="text-text-3"><span aria-hidden="true">–</span><span className="sr-only">niciunul</span></span>
  return (
    <>
      <Rich text={cell.text} />
      {cell.note && <span className="mt-0.5 block text-[12px] text-text-3">{cell.note}</span>}
    </>
  )
}

function Table({ block }: { block: Block<'table'> }) {
  const phone = useIsPhone()
  if (phone) {
    return (
      <DataCardList label={block.title}>
        {block.rows.map((r, i) => (
          <DataCard key={i} title={<Cell cell={r.cells[0]!} />} fields={r.cells.slice(1).map((c, k) => ({ key: String(k), label: block.columns[k + 1], value: <Cell cell={c} /> }))} />
        ))}
      </DataCardList>
    )
  }
  return (
    <div className="scroll-x">
      <table className="w-full border-collapse text-[14px]">
        <caption className="sr-only">{block.title}</caption>
        <thead>
          <tr className="border-b border-border-strong text-left text-[12px] text-text-2">
            {block.columns.map((c) => <th key={c} scope="col" className="py-2.5 pr-5 font-semibold last:pr-0">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((r, i) => (
            <tr key={i} className={cn('border-b border-border align-top last:border-b-0', r.highlight && 'bg-accent-soft')}>
              {r.cells.map((c, k) => (k === 0 ? (
                <th key={k} scope="row" className={cn('py-3 pr-5 text-left font-medium leading-snug', r.highlight && 'pl-3')}><Cell cell={c} /></th>
              ) : (
                <td key={k} className="py-3 pr-5 leading-snug text-text-2 last:pr-0"><Cell cell={c} /></td>
              )))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Trend({ block }: { block: Block<'trend'> }) {
  const { labels, event } = block
  return (
    <>
      <TrendChart
        title={block.title}
        format="idx"
        labels={labels}
        series={block.series.map((s, i) => ({ key: s.name, name: s.name, color: SERIES_COLORS[i % SERIES_COLORS.length]!, dashed: s.dashed, values: s.values }))}
        endMarkers
        step={{ column: 'Săptămână', plural: 'săptămânile', longLabels: labels.map((l, i) => (event?.index === i ? `${l} · ${event.label}` : l)) }}
        note={block.note}
      />
      {event && <p className="text-[14px] text-text-2"><span className="font-medium text-text">{labels[event.index]}</span>: {event.label}</p>}
      <Paragraphs text={block.text} />
    </>
  )
}

function Split({ block }: { block: Block<'split'> }) {
  const total = block.items.reduce((a, i) => a + i.value, 0)
  const tones = ['bg-accent', 'bg-[var(--s2)]', 'bg-[var(--s3)]', 'bg-[var(--s4)]']
  return (
    <>
      <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded-[4px]">
        {block.items.map((i, k) => <span key={i.title} className={tones[k % tones.length]} style={{ flexGrow: i.value, flexBasis: 0 }} />)}
      </div>
      <ul className="grid gap-5 sm:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
        {block.items.map((i, k) => (
          <li key={i.title} className="flex flex-col gap-1.5">
            <p className="flex items-center gap-2">
              <span aria-hidden="true" className={cn('size-3 rounded-[3px]', tones[k % tones.length])} />
              <span className="text-[26px] font-medium leading-none tabular-nums">{NUMBER.format(i.value)}</span>
              <span className="text-[13px] text-text-3">din {NUMBER.format(total)}</span>
            </p>
            <h3 className="text-[16px] font-medium leading-snug">{i.title}</h3>
            {i.text && <p className="text-[14px] leading-relaxed text-text-2"><Rich text={i.text} /></p>}
          </li>
        ))}
      </ul>
    </>
  )
}

function Journey({ block }: { block: Block<'journey'> }) {
  return (
    <ol className="flex flex-col">
      {block.stages.map((s, i) => (
        <li key={s.title} className="flex flex-col">
          <div className={cn('grid gap-x-5 gap-y-2 rounded-lg px-4 py-4 sm:grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)]', s.highlight ? 'bg-accent-soft' : i % 2 === 0 && 'bg-surface-2')}>
            <span aria-hidden="true" className={cn('grid size-8 place-items-center rounded-full text-[14px] font-medium tabular-nums', s.highlight ? 'bg-accent-btn text-on-accent' : 'bg-neutral-soft')}>{i + 1}</span>
            <div className="flex flex-col gap-1">
              <h3 className="text-[16px] font-medium leading-snug">{s.title}</h3>
              <p className="text-[14px] leading-snug text-text-2">{s.context}</p>
            </div>
            <div className="flex flex-col gap-1">
              <p className="text-[15px] leading-snug">{s.finding}</p>
              <p className="text-[13px] leading-snug text-text-2">{s.evidence}</p>
            </div>
          </div>
          {block.gap?.after === i + 1 && (
            <p className="flex items-center gap-3 px-4 py-3 text-[14px] font-medium text-warn-text">
              <span aria-hidden="true" className="flex-1 border-t-2 border-dashed border-current opacity-50" />
              {block.gap.label}
              <span aria-hidden="true" className="flex-1 border-t-2 border-dashed border-current opacity-50" />
            </p>
          )}
        </li>
      ))}
    </ol>
  )
}

function Language({ block }: { block: Block<'language'> }) {
  return (
    <div className="flex flex-col gap-6">
      {block.groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-2.5">
          <h3 className={cn('text-[15px] font-medium', g.highlight && 'text-accent-text')}>{g.title}</h3>
          <ul className="grid gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(250px,1fr))]">
            {g.terms.map((t) => (
              <li key={t.phrase} className={cn('flex flex-col gap-1.5 rounded-lg px-4 py-3.5', g.highlight ? 'bg-accent-soft' : 'bg-surface-2')}>
                <span className="text-[17px] leading-snug">{t.phrase}</span>
                <span className="text-[14px] leading-snug text-text-2">{t.term}</span>
                <span className="mt-auto text-[12px] text-text-2">{t.source}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}

function Flow({ block }: { block: Block<'flow'> }) {
  const node = 'rounded-lg px-4 py-3 text-center text-[15px] font-medium leading-snug'
  const arrow = <ArrowRightIcon size={20} aria-hidden="true" className="mx-auto flex-none text-text-3 max-lg:rotate-90" />
  return (
    <>
      <ol aria-label="Drumul mesajului" className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <li className={cn(node, 'bg-accent-btn text-on-accent lg:flex-1')}>{block.from}</li>
        <li aria-hidden="true">{arrow}</li>
        <li className="lg:flex-[1.6]">
          <ul className="flex flex-col gap-2">
            {block.channels.map((c, i) => (
              <li key={c} className={cn(node, 'bg-surface-2 py-2.5 font-normal')}>
                {c}
                {block.direct?.channel === i && <span className="mt-0.5 block text-[13px] text-text-2">{block.direct.label}</span>}
              </li>
            ))}
          </ul>
        </li>
        <li aria-hidden="true">{arrow}</li>
        <li className={cn(node, 'bg-lav-soft lg:flex-1')}>{block.via}</li>
        <li aria-hidden="true">{arrow}</li>
        <li className={cn(node, 'bg-accent-soft lg:flex-1')}>{block.to}</li>
      </ol>
      {block.points && <Items items={block.points} />}
    </>
  )
}

/** Un bloc al raportului. `half` = jumătate de rând, doar când are pereche (o calculează pagina). */
export function DiseaseBlockView({ block, half = false, hero = false }: { block: DiseaseBlock; half?: boolean; hero?: boolean }) {
  const id = useId()
  switch (block.kind) {
    case 'statement':
      return (
        <Panel title={block.title} hero={hero}>
          <Paragraphs text={block.text} className={cn('relative text-[16px] leading-relaxed', hero ? 'text-hero-soft' : 'text-text-2')} />
          {block.points && <Items items={block.points} />}
        </Panel>
      )
    case 'stats':
      return (
        <Section id={id} title={block.title}>
          <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-[repeat(auto-fit,minmax(230px,1fr))]">
            {block.items.map((s) => (
              <li key={s.value + (s.title ?? s.text ?? '')} className="flex flex-col gap-2.5 border-t border-border-strong pt-4">
                <p className="flex flex-col gap-1.5">
                  <span className="text-[32px] font-medium leading-none tabular-nums text-accent-text">{s.value}</span>
                  {s.label && <span className="text-[14px] leading-snug text-text-2">{s.label}</span>}
                </p>
                {s.dots && <Dots {...s.dots} />}
                {s.bars && <Bars label={s.title ?? s.value} max={s.bars.max} items={s.bars.items} />}
                {s.title && <h3 className="text-[16px] font-medium leading-snug">{s.title}</h3>}
                {s.text && <p className="text-[14px] leading-relaxed text-text-2"><Rich text={s.text} /></p>}
              </li>
            ))}
          </ul>
        </Section>
      )
    case 'bars':
      return (
        <Section id={id} title={block.title} description={block.description} className={half ? 'az-s6' : undefined}>
          <Bars label={block.title} max={block.max} items={block.items} />
          <Paragraphs text={block.text} />
          <Note text={block.note} />
        </Section>
      )
    case 'table':
      return (
        <Section id={id} title={block.title} description={block.description}>
          <Table block={block} />
          <Note text={block.note} />
        </Section>
      )
    case 'trend':
      return <Section id={id} title={block.title} description={block.description}><Trend block={block} /></Section>
    case 'cards':
      return (
        <Section id={id} title={block.title} description={block.description}>
          <Items items={block.items} />
          <Note text={block.note} />
        </Section>
      )
    case 'split':
      return <Section id={id} title={block.title}><Split block={block} /></Section>
    case 'journey':
      return (
        <Panel title={block.title}>
          <Paragraphs text={block.text ? [block.text] : undefined} />
          <Journey block={block} />
        </Panel>
      )
    case 'language':
      return <Section id={id} title={block.title} description={block.description}><Language block={block} /></Section>
    case 'flow':
      return <Panel title={block.title}><Flow block={block} /></Panel>
    case 'summary':
      return (
        <Panel title={block.title}>
          <Paragraphs text={block.text} />
          <dl className="grid gap-x-8 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            {block.items.map((i) => (
              <div key={i.label} className="grid gap-1 border-t border-border py-3 sm:col-span-2 sm:grid-cols-subgrid">
                <dt className="text-[15px] font-medium">{i.label}</dt>
                <dd className="text-[15px] leading-relaxed text-text-2"><Rich text={i.text} /></dd>
              </div>
            ))}
          </dl>
        </Panel>
      )
  }
}
