import { ROLES, type Role, type SessionUser } from '../contracts'
import { MIN_PASSWORD_LENGTH, type AuthErrorCode, type AuthResult, type AuthSource, type AuthState, type MfaEnrollment, type PasswordSetupKind, type SignInInput } from './types'

export interface BackendSession {
  userId: string
  email: string
  fullName: string | null
  /** Cont creat de administrator, cu parola temporară încă neschimbată (app_metadata, scris doar de server). */
  mustChangePassword?: boolean
}

export interface BackendError {
  status?: number
  code?: string
  message: string
}

export type BackendEvent = 'INITIAL_SESSION' | 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED' | 'USER_UPDATED' | 'PASSWORD_RECOVERY'

/** Al doilea pas: dacă sesiunea l-a trecut și aplicația de autentificare confirmată a contului, dacă există. */
export interface MfaStatus {
  passed: boolean
  factorId: string | null
}

export interface Membership {
  role: Role
  organization: string
}

/**
 * Operațiile de care are nevoie autentificarea. Implementarea reală (supabase-js) e în `data/supabase/client.ts`;
 * logica de mai jos se testează cu un backend fals, fără rețea.
 */
export interface AuthBackend {
  getSession: () => Promise<BackendSession | null>
  onChange: (cb: (event: BackendEvent, session: BackendSession | null) => void) => () => void
  signInWithPassword: (email: string, password: string) => Promise<BackendError | null>
  signOut: () => Promise<void>
  resetPasswordForEmail: (email: string, redirectTo: string) => Promise<BackendError | null>
  /** `fullName` lipsește la resetarea parolei: numele existent nu se suprascrie. */
  updateUser: (input: { password: string; fullName?: string }) => Promise<BackendError | null>
  /**
   * Înlocuiește parola temporară prin funcția server `users`: doar ea șterge marcajul, după ce parola s-a schimbat.
   * La succes, sesiunea e deja reîmprospătată (fără marcaj).
   */
  replaceTemporaryPassword: (password: string) => Promise<BackendError | null>
  mfaStatus: () => Promise<MfaStatus>
  /** Pornește configurarea unei aplicații noi; încercările vechi neconfirmate se șterg. */
  enrollMfa: () => Promise<{ factorId: string; qr: string; secret: string } | BackendError>
  /** La succes, sesiunea curentă trece de al doilea pas. */
  verifyMfa: (factorId: string, code: string) => Promise<BackendError | null>
  /** Rândurile active din `memberships` ale utilizatorului curent (RLS: doar propriile). */
  memberships: () => Promise<Membership[]>
  /** Alege unde se păstrează sesiunea: persistent sau doar în fila curentă. */
  setRemember: (remember: boolean) => void
}

/** Cel mai larg rol câștigă dacă utilizatorul are mai multe membership-uri. */
const PRECEDENCE: readonly Role[] = ['agency_admin', 'strategist', 'account', 'client_viewer']

export function pickMembership(rows: readonly Membership[]): Membership | null {
  const valid = rows.filter((r) => (ROLES as readonly string[]).includes(r.role))
  return [...valid].sort((a, b) => PRECEDENCE.indexOf(a.role) - PRECEDENCE.indexOf(b.role))[0] ?? null
}

function toErrorCode(e: BackendError): AuthErrorCode {
  if (e.code === 'same_password') return 'same_password'
  if (e.status === 429 || e.code === 'over_request_rate_limit' || e.code === 'over_email_send_rate_limit') return 'rate_limited'
  if (e.code === 'invalid_credentials' || e.code === 'user_not_found' || e.status === 400 || e.status === 401) return 'invalid_credentials'
  if (e.code === 'weak_password' || e.status === 422) return 'weak_password'
  if (e.status === undefined || e.status === 0 || e.status >= 500) return 'network'
  return 'unknown'
}

function toMfaErrorCode(e: BackendError): AuthErrorCode {
  if (e.code === 'mfa_verification_failed' || e.code === 'mfa_challenge_expired') return 'invalid_code'
  if (e.code === 'mfa_factor_not_found') return 'enrollment_expired'
  if (e.code === 'mfa_totp_enroll_not_enabled' || e.code === 'mfa_totp_verify_not_enabled') return 'mfa_unavailable'
  if (e.status === 401 || e.status === 403) return 'session_expired'
  if (e.status === 429) return 'rate_limited'
  if (e.status === undefined || e.status === 0 || e.status >= 500) return 'network'
  return 'unknown'
}

export interface AuthSourceOptions {
  /** Tipul linkului din URL la încărcare (`invite` sau `recovery`), citit înainte ca Supabase să șteargă hash-ul. */
  initialLink?: PasswordSetupKind | null
  /** Unde se întoarce linkul de resetare. */
  redirectTo: string
  /** Apelat după ce parola a fost aleasă, ca să se șteargă parametrii sensibili din URL. */
  onLinkConsumed?: () => void
  /** Linkul din URL era expirat sau invalid: ecranul de login îl anunță o singură dată. */
  initialNotice?: AuthErrorCode | null
}

/** Sesiune reală, peste orice backend care respectă `AuthBackend`. */
export function createAuthSource(backend: AuthBackend, options: AuthSourceOptions): AuthSource {
  let state: AuthState = { status: 'loading' }
  let pending: PasswordSetupKind | null = options.initialLink ?? null
  let session: BackendSession | null = null
  let notice: AuthErrorCode | null = options.initialNotice ?? null
  /** Aplicația cu care se verifică codul: cea a contului sau cea în curs de configurare. */
  let factorId: string | null = null
  let enrollment: Promise<MfaEnrollment> | null = null
  /** Codul a fost acceptat în această pagină: o rezolvare pornită dinainte nu readuce ecranul codului. */
  let mfaPassed = false
  const listeners = new Set<() => void>()

  function set(next: AuthState) {
    state = next
    listeners.forEach((l) => l())
  }

  function forgetMfa() {
    factorId = null
    enrollment = null
    mfaPassed = false
  }

  /** Parola de ales înainte de acces: din linkul de invitație/resetare sau parola temporară a contului creat direct. */
  const setupKind = (s: BackendSession): PasswordSetupKind | null => pending ?? (s.mustChangePassword ? 'temporary' : null)

  async function resolve(s: BackendSession | null): Promise<AuthResult> {
    session = s
    if (!s) {
      set({ status: 'signed_out' })
      return { ok: true }
    }
    let mfa: MfaStatus
    try {
      mfa = await backend.mfaStatus()
    } catch {
      set({ status: 'signed_out' })
      return { ok: false, code: 'network' }
    }
    const passed = mfa.passed || mfaPassed
    // Codul se cere înaintea parolei noi: GoTrue refuză schimbarea parolei unui cont cu 2FA dintr-o sesiune fără cod.
    if (!passed && mfa.factorId) {
      factorId = mfa.factorId
      set({ status: 'mfa_challenge', email: s.email })
      return { ok: true }
    }
    const kind = setupKind(s)
    if (kind) {
      set({ status: 'password_setup', kind, email: s.email })
      return { ok: true }
    }
    if (!passed) {
      set({ status: 'mfa_enroll', email: s.email })
      return { ok: true }
    }
    let rows: Membership[]
    try {
      rows = await backend.memberships()
    } catch {
      set({ status: 'signed_out' })
      return { ok: false, code: 'network' }
    }
    const m = pickMembership(rows)
    if (!m) {
      // Fără membership activ (revocat sau neacordat): nu există acces, indiferent de parolă.
      await backend.signOut()
      set({ status: 'signed_out' })
      return { ok: false, code: 'no_access' }
    }
    const user: SessionUser = {
      id: s.userId,
      name: s.fullName?.trim() || s.email.split('@')[0] || s.email,
      email: s.email,
      role: m.role,
      organization: m.organization,
    }
    set({ status: 'signed_in', user })
    return { ok: true }
  }

  backend.onChange((event, s) => {
    if (event === 'PASSWORD_RECOVERY') pending = 'recovery'
    if (event === 'SIGNED_OUT') {
      pending = null
      session = null
      forgetMfa()
      set({ status: 'signed_out' })
      return
    }
    // INITIAL_SESSION, SIGNED_IN, TOKEN_REFRESHED, USER_UPDATED: aceeași rezolvare; ignoră reîmprospătări fără schimbare.
    if (event === 'TOKEN_REFRESHED' && state.status === 'signed_in') return
    void resolve(s)
  })

  void backend
    .getSession()
    .then((s) => resolve(s))
    .catch(() => set({ status: 'signed_out' }))

  return {
    getSnapshot: () => state,
    subscribe: (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    consumeNotice() {
      const n = notice
      notice = null
      return n
    },
    async signOut() {
      pending = null
      forgetMfa()
      await backend.signOut()
      set({ status: 'signed_out' })
    },
    async signIn({ email, password, remember }: SignInInput): Promise<AuthResult> {
      backend.setRemember(remember)
      forgetMfa()
      let err: BackendError | null
      try {
        err = await backend.signInWithPassword(email.trim(), password)
      } catch {
        return { ok: false, code: 'network' }
      }
      if (err) return { ok: false, code: toErrorCode(err) }
      return resolve(await backend.getSession())
    },
    async requestPasswordReset(email: string): Promise<AuthResult> {
      let err: BackendError | null
      try {
        err = await backend.resetPasswordForEmail(email.trim(), options.redirectTo)
      } catch {
        return { ok: false, code: 'network' }
      }
      // Același rezultat pentru conturi existente și inexistente: nu confirmăm existența unui cont.
      if (err && (toErrorCode(err) === 'rate_limited' || toErrorCode(err) === 'network')) return { ok: false, code: toErrorCode(err) }
      return { ok: true }
    },
    async completePasswordSetup({ fullName, password }): Promise<AuthResult> {
      if (!session || !setupKind(session)) return { ok: false, code: 'expired_link' }
      if (password.length < MIN_PASSWORD_LENGTH) return { ok: false, code: 'weak_password' }
      // Cât timp contul are parola temporară (și la o resetare între timp), parola se schimbă prin server.
      const temporary = session.mustChangePassword === true
      let err: BackendError | null
      try {
        err = temporary ? await backend.replaceTemporaryPassword(password) : await backend.updateUser({ password, fullName })
      } catch {
        return { ok: false, code: 'network' }
      }
      if (err && temporary && (err.status === 401 || err.status === 403 || err.code === 'not_temporary')) {
        // Sesiune expirată sau parolă deja schimbată (de exemplu în altă filă): o autentificare nouă clarifică starea.
        pending = null
        await backend.signOut()
        set({ status: 'signed_out' })
        return { ok: false, code: 'session_expired' }
      }
      if (err) return { ok: false, code: !temporary && (err.status === 401 || err.status === 403) ? 'expired_link' : toErrorCode(err) }
      pending = null
      options.onLinkConsumed?.()
      return resolve(await backend.getSession())
    },
    startMfaEnrollment(): Promise<MfaEnrollment> {
      if (state.status !== 'mfa_enroll') return Promise.resolve({ ok: false, code: 'session_expired' })
      enrollment ??= (async (): Promise<MfaEnrollment> => {
        let r: Awaited<ReturnType<AuthBackend['enrollMfa']>>
        try {
          r = await backend.enrollMfa()
        } catch {
          r = { message: 'rețea' }
        }
        if ('message' in r) {
          enrollment = null
          return { ok: false, code: toMfaErrorCode(r) }
        }
        factorId = r.factorId
        return { ok: true, qr: r.qr, secret: r.secret }
      })()
      return enrollment
    },
    async verifyMfa(code): Promise<AuthResult> {
      if (!factorId) return { ok: false, code: 'enrollment_expired' }
      let err: BackendError | null
      try {
        err = await backend.verifyMfa(factorId, code)
      } catch {
        return { ok: false, code: 'network' }
      }
      if (err) {
        const mapped = toMfaErrorCode(err)
        // Configurare înlocuită din altă filă sau 2FA resetat între timp: starea se recitește.
        if (mapped === 'enrollment_expired') {
          forgetMfa()
          await resolve(await backend.getSession())
        }
        return { ok: false, code: mapped }
      }
      mfaPassed = true
      enrollment = null
      return resolve(await backend.getSession())
    },
  }
}

/** Mediu fără Supabase configurat: nu există sesiune și nu se poate intra. Nu inventează un utilizator. */
export function createUnconfiguredAuth(): AuthSource {
  const state: AuthState = { status: 'signed_out' }
  const unavailable = async (): Promise<AuthResult> => ({ ok: false, code: 'unavailable' })
  return {
    getSnapshot: () => state,
    subscribe: () => () => {},
    signOut: async () => {},
    consumeNotice: () => null,
    signIn: unavailable,
    requestPasswordReset: unavailable,
    completePasswordSetup: unavailable,
    startMfaEnrollment: async () => ({ ok: false, code: 'unavailable' }),
    verifyMfa: unavailable,
  }
}
