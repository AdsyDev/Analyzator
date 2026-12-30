import type { ReactNode } from 'react'
import { MissingScope } from '../../components/MissingData'

/** Blocul din ghidul de design: suprafață plină, linie de 1 px, rază de 16 px, spațiere 24 × 26 px, titlu de 22 px. */
export function Section({ title, description, action, children, id, plain = false, className }: { title: string; description?: string; action?: ReactNode; children: ReactNode; id?: string; plain?: boolean; /** Lățimea în grila paginii (`az-s7`, `az-s5`…). */ className?: string }) {
  // Fără sursă, secțiunea nu se desenează; pagina o numește în mesajul „Pentru perioada selectată…” (decizia AG).
  return (
    <MissingScope label={title}>
      {(hidden) => (
    <section hidden={hidden} aria-labelledby={id} className={`${plain ? 'flex flex-col gap-3' : 'az-rise flex flex-col gap-3.5 rounded-xl border border-border bg-surface px-4 py-[18px] sm:px-[26px] sm:py-6 print:break-inside-avoid'}${className ? ` ${className}` : ''}`}>
      {/* Pe ecrane înguste, acțiunea (taburi, butoane) coboară sub titlu în loc să-l strivească. */}
      <header className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id={id} className="font-display text-[20px] leading-[1.2] sm:text-[22px]">
            {title}
          </h2>
          {description && <p className="mt-1 max-w-[78ch] text-[14px] leading-snug text-text-3">{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
      )}
    </MissingScope>
  )
}
