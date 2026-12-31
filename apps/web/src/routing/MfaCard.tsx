import { useCallback, useEffect, useId, useState, type FormEvent, type RefObject } from 'react'
import { useAuth } from '../auth/AuthContext'
import type { AuthErrorCode, MfaEnrollment } from '../auth/types'
import { Button } from '../components/ui/Button'
import { Field, FormError, INPUT } from './loginParts'

const CODE_LENGTH = 6

/**
 * Al doilea pas al autentificării (CK): configurarea aplicației la prima intrare (`enroll`) sau codul ei la următoarele
 * (`challenge`). Merge cu orice aplicație TOTP. Serverul verifică singur pasul: ecranul doar îl cere.
 */
export function MfaCard({ mode, email, heading }: { mode: 'enroll' | 'challenge'; email: string; heading: RefObject<HTMLHeadingElement> }) {
  const { source, signOut } = useAuth()
  const uid = useId()
  const errId = `${uid}-err`
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AuthErrorCode | null>(null)
  const [setup, setSetup] = useState<MfaEnrollment | null>(null)
  const enroll = mode === 'enroll'

  const load = useCallback(async () => {
    setSetup(null)
    setSetup(await source.startMfaEnrollment())
  }, [source])
  useEffect(() => {
    if (enroll) void load()
  }, [enroll, load])

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (code.length !== CODE_LENGTH) return setError('invalid_code')
    setBusy(true)
    setError(null)
    const r = await source.verifyMfa(code)
    setBusy(false)
    if (r.ok) return
    setCode('')
    setError(r.code)
    if (enroll && r.code === 'enrollment_expired') void load()
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate aria-describedby={error ? errId : undefined}>
      <h1 ref={heading} tabIndex={-1} className="font-title text-[30px] leading-tight outline-none">
        {enroll ? 'Protejează-ți contul' : 'Introdu codul'}
      </h1>
      <p className="text-[13.5px] leading-normal text-text-2">
        {enroll
          ? 'De acum, la autentificare îți cerem pe lângă parolă și un cod de pe telefon. Configurarea se face o singură dată.'
          : 'Deschide aplicația de autentificare de pe telefon și scrie codul de 6 cifre afișat la Analyzator.'}
      </p>
      <p className="text-[13px] text-text-2">
        Cont: <strong className="break-all font-semibold text-text">{email}</strong>
      </p>
      {enroll && (
        <ol className="flex list-decimal flex-col gap-3 pl-5 text-[13.5px] leading-normal">
          <li>Instalează pe telefon Google Authenticator sau Microsoft Authenticator, dacă nu ai deja una dintre ele.</li>
          <li>
            În aplicație, adaugă un cont și scanează codul QR.
            {setup === null && <p role="status" className="pt-2 text-[13px] text-text-2">Se pregătește codul QR…</p>}
            {setup?.ok === false && (
              <div className="flex flex-col items-start gap-2 pt-2">
                <FormError id={`${uid}-setup`} code={setup.code} />
                <Button type="button" onClick={() => void load()}>Încearcă din nou</Button>
              </div>
            )}
            {setup?.ok && (
              <div className="flex flex-col gap-2 pt-2">
                {/* Fundal alb în ambele teme: altfel camera nu citește codul. */}
                <img src={setup.qr} alt="Cod QR pentru aplicația de autentificare" className="size-44 self-center rounded-lg border border-border bg-white p-2" />
                <p className="text-[12.5px] text-text-2">
                  Nu poți scana? Alege în aplicație introducerea manuală și scrie cheia:
                  <code className="mt-1 block select-all break-all font-mono text-[12.5px] text-text" aria-label="Cheia de configurare">{setup.secret}</code>
                </p>
              </div>
            )}
          </li>
          <li>Scrie mai jos codul de 6 cifre afișat de aplicație.</li>
        </ol>
      )}
      <Field label="Cod de 6 cifre" htmlFor={`${uid}-code`}>
        <input
          id={`${uid}-code`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH))}
          aria-invalid={error === 'invalid_code' || undefined}
          className={`${INPUT} font-mono tracking-[0.3em]`}
        />
      </Field>
      <FormError id={errId} code={error} />
      <Button type="submit" variant="primary" loading={busy} disabled={enroll && !setup?.ok}>{enroll ? 'Activează și intră' : 'Confirmă'}</Button>
      {!enroll && <p className="text-[12.5px] leading-normal text-text-2">Nu mai ai acces la telefon? Cere echipei Analyzator să-ți reseteze autentificarea în doi pași.</p>}
      <button type="button" onClick={() => void signOut()} className="self-start text-[13px] font-medium text-accent-text hover:underline">Folosește alt cont</button>
    </form>
  )
}
