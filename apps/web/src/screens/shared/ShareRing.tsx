export interface RingPart {
  key: string
  label: string
  /** Procent din întreg, calculat de server. */
  share: number
  /** O culoare din ghidul de design (`var(--…)`). */
  color: string
  /** Textul care apare la trecerea cu mouse-ul peste segment. */
  title: string
}

const R = 42
const C = 2 * Math.PI * R
/** Golul dintre segmente, pe circumferință: identitatea nu stă doar în culoare (segmentele vecine au tonuri apropiate). */
const GAP = 1.6

/**
 * Inel cu părțile unui întreg, pentru blocurile cu pondere pe categorii. Doar desen: ponderile vin gata calculate, iar
 * lângă inel stă mereu o legendă cu numele și valorile fiecărei părți (inelul singur nu poartă informația).
 */
export function ShareRing({ parts, center, label, arcTestId }: { parts: readonly RingPart[]; center: { value: string; label: string }; label: string; arcTestId?: string }) {
  let offset = 0
  return (
    <svg viewBox="0 0 110 110" role="img" aria-label={label} className="size-[150px] flex-none">
      <circle cx="55" cy="55" r={R} fill="none" stroke="var(--neutral-soft)" strokeWidth="12" />
      {parts.map((p) => {
        const len = (p.share / 100) * C
        const drawn = Math.max(0, len - (parts.length > 1 ? GAP : 0))
        const el = (
          <circle key={p.key} data-testid={arcTestId} data-part={p.key} cx="55" cy="55" r={R} fill="none" stroke={p.color} strokeWidth="12" strokeDasharray={`${drawn} ${C - drawn}`} strokeDashoffset={-offset} transform="rotate(-90 55 55)">
            <title>{p.title}</title>
          </circle>
        )
        offset += len
        return el
      })}
      <text x="55" y="54" textAnchor="middle" className="fill-[var(--text)] font-display text-[19px]">
        {center.value}
      </text>
      <text x="55" y="66" textAnchor="middle" className="fill-[var(--text-2)] text-[7.5px]">
        {center.label}
      </text>
    </svg>
  )
}
