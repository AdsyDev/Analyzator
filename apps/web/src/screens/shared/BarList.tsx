export interface BarItem {
  key: string
  label: string
  value: number
  /** Text secundar lângă valoare (de ex. ponderea trimisă de server). */
  detail?: string | null
}

/**
 * Bare orizontale cu eticheta în stânga și valoarea în dreapta. Lungimea e scara graficului: cea mai mare valoare umple
 * lățimea. O valoare mai mare decât zero rămâne vizibilă lângă una de o sută de ori mai mare; zero nu are bară.
 */
export function BarList({ label, items, testId, labelWidth = '7rem', format }: { label: string; items: readonly BarItem[]; testId?: string; labelWidth?: string; format: (value: number) => string }) {
  const max = Math.max(0, ...items.map((i) => i.value))
  return (
    <ul aria-label={label} className="flex flex-col gap-1">
      {items.map((i) => (
        <li key={i.key} data-testid={testId} className="grid items-center gap-2.5 py-1 text-[13px]" style={{ gridTemplateColumns: `minmax(0, ${labelWidth}) minmax(0, 1fr) auto` }}>
          <span className="truncate" title={i.label}>{i.label}</span>
          <span aria-hidden="true" className="h-2.5 overflow-hidden rounded-r-[4px] bg-neutral-soft">
            {i.value > 0 && <span className="block h-full min-w-[3px] rounded-r-[4px] bg-accent" style={{ width: `${max > 0 ? (i.value / max) * 100 : 0}%` }} />}
          </span>
          <span className="whitespace-nowrap text-right tabular-nums">
            {format(i.value)}
            {i.detail && <span className="ml-1.5 text-[12px] text-text-2">{i.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  )
}
