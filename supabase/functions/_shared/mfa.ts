// Al doilea pas al autentificării, pentru funcțiile server (decizia CK). Ele lucrează cu service role, deci poarta din baza de
// date (`api_gate.require_mfa`) nu le vede apelantul: verifică aici.
//
// Se apelează DOAR după ce GoTrue a validat tokenul (`/auth/v1/user`): aici se citește câmpul `aal`, nu se verifică semnătura.

export const MFA_REQUIRED = 'Confirmă autentificarea în doi pași ca să continui.'

export function passedMfa(authorization: string): boolean {
  const payload = authorization.replace(/^Bearer\s+/i, '').split('.')[1]
  if (!payload) return false
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as { aal?: unknown } | null
    return claims?.aal === 'aal2'
  } catch {
    return false
  }
}
