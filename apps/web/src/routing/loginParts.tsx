import type { ReactNode } from 'react'
import { AUTH_MESSAGES } from '../auth/messages'
import type { AuthErrorCode } from '../auth/types'

/** Piesele comune ale cardurilor de autentificare. */
export function Field({ label, error, children, htmlFor }: { label: string; htmlFor: string; error?: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[14px] font-medium text-text">
        {label}
      </label>
      {children}
      {error && <p className="text-[12.5px] text-neg-text">{error}</p>}
    </div>
  )
}

export const INPUT =
  'h-10 w-full rounded-[10px] border border-border-strong bg-surface px-3 text-[14px] text-text placeholder:text-text-3 read-only:bg-surface-2 read-only:text-text-2 aria-[invalid=true]:border-neg'

export function FormError({ id, code }: { id: string; code: AuthErrorCode | null }) {
  return code ? (
    <p id={id} role="alert" className="rounded-lg bg-neg-soft px-3 py-2 text-[13px] text-neg-text">
      {AUTH_MESSAGES[code]}
    </p>
  ) : null
}
