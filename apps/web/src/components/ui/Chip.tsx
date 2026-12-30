import { CheckIcon, WarningIcon, XIcon, type Icon } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export type ChipTone = 'neutral' | 'pos' | 'warn' | 'neg' | 'accent' | 'lav'

const TONES: Record<ChipTone, string> = {
  neutral: 'bg-neutral-soft text-text-2',
  pos: 'bg-pos-soft text-pos-text',
  warn: 'bg-warn-soft text-warn-text',
  neg: 'bg-neg-soft text-neg-text',
  accent: 'bg-accent-soft text-accent-text',
  lav: 'bg-lav-soft text-lav-text',
}

/** Stările au mereu o pictogramă lângă text (ghidul de design): sensul nu stă doar în culoare. */
const STATE_ICONS: Partial<Record<ChipTone, Icon>> = { pos: CheckIcon, warn: WarningIcon, neg: XIcon }

/** Chip de status (informativ, nu interactiv). Sensul stă în text; culoarea și pictograma îl întăresc. */
export function StatusChip({ tone = 'neutral', icon, children }: { tone?: ChipTone; icon?: ReactNode; children: ReactNode }) {
  const Glyph = STATE_ICONS[tone]
  return (
    <span className={cn('inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium', TONES[tone])}>
      {icon ?? (Glyph && <Glyph size={11} weight="bold" aria-hidden="true" />)}
      {children}
    </span>
  )
}

/** Chip de filtru: activ = fundal `--text`, text `--bg`. `aria-pressed` comunică starea. */
export function FilterChip({ active, onClick, onRemove, children }: { active?: boolean; onClick?: () => void; onRemove?: () => void; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center gap-1 rounded-full border text-[12.5px] font-medium',
        active ? 'border-transparent bg-text text-bg' : 'border-border bg-surface text-text',
      )}
    >
      <button type="button" aria-pressed={active} onClick={onClick} className="h-full rounded-full px-2.5">
        {children}
      </button>
      {onRemove && (
        <button type="button" aria-label={`Elimină filtrul ${typeof children === 'string' ? children : ''}`.trim()} onClick={onRemove} className="h-full pr-2 opacity-70 hover:opacity-100">
          ×
        </button>
      )}
    </span>
  )
}
