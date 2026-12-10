import adminFile from '../../../../../tests/fixtures/ui/admin.json'
import { createBrandTermsStore, type BrandTermsStore } from './brandTerms'
import { failed, ready, type AccessPerson, type BrandAlias, type CompetitorSetVersion, type CompetitorSuggestions, type ConfigProvider, type MappingKind, type Role, type SeomonitorMapping, type UsersProvider } from '../../contracts'
import { addDays, todayBucharest } from '../../lib/period'

interface Options {
  now: () => Date
  getRole: () => Role
  getUserId: () => string
  allowed: Set<string>
  /** Termenii de brand ai sesiunii de previzualizare; fără ei, o listă nouă. */
  terms?: BrandTermsStore
}

/**
 * Administrare cu date FICTIVE, doar pentru previzualizare. Modificările (rol, acces) rămân în memorie cât ține
 * sesiunea; nimic nu pleacă spre un server. Aceleași reguli ca la server: doar `agency_admin`, iar o persoană nu
 * își poate modifica singură rolul sau accesul.
 */
export function createAdminFixtures({ now, getRole, getUserId, allowed, terms = createBrandTermsStore() }: Options): { users: UsersProvider; config: ConfigProvider } {
  const today = () => todayBucharest(now())
  const instantDaysAgo = (n: number) => new Date(now().getTime() - n * 86_400_000).toISOString()

  const people: AccessPerson[] = adminFile.people.map((p) => ({
    user_id: p.user_id,
    tenant_id: p.organization === 'STADA' ? 'tenant-stada-preview' : 'tenant-agency-preview',
    organization: p.organization,
    role: p.role as Role,
    membership_active: p.membership_active,
    since: instantDaysAgo(p.since_days_ago),
    name: p.name,
    email: p.email,
    last_sign_in_at: instantDaysAgo(1),
    temporary_password: false,
    brands: p.brands.map((brand_id) => ({ brand_id, active: true })),
  }))
  let invited = 0

  const adminOnly = () => (getRole() === 'agency_admin' ? null : failed<never>('Administrarea utilizatorilor este disponibilă doar administratorilor agenției.'))
  const find = (tenantId: string, userId: string) => people.find((p) => p.tenant_id === tenantId && p.user_id === userId)
  const SELF = 'Nu îți poți modifica singur rolul sau accesul.'

  const users: UsersProvider = {
    people: async () => adminOnly() ?? ready(people.map((p) => ({ ...p, brands: p.brands.map((b) => ({ ...b })) }))),
    setRole: async (tenantId, userId, role) => {
      const denied = adminOnly()
      if (denied) return denied
      if (userId === getUserId()) return failed(SELF)
      const p = find(tenantId, userId)
      if (!p) return failed('Persoana nu a fost găsită.')
      p.role = role
      return ready(null)
    },
    setMembershipActive: async (tenantId, userId, active) => {
      const denied = adminOnly()
      if (denied) return denied
      if (userId === getUserId()) return failed(SELF)
      const p = find(tenantId, userId)
      if (!p) return failed('Persoana nu a fost găsită.')
      p.membership_active = active
      return ready(null)
    },
    setBrandAccess: async (tenantId, userId, brandId, active) => {
      const denied = adminOnly()
      if (denied) return denied
      if (userId === getUserId()) return failed(SELF)
      if (!allowed.has(brandId)) return failed('Spațiul de brand nu a fost găsit sau nu ai acces la el.')
      const p = find(tenantId, userId)
      if (!p) return failed('Persoana nu a fost găsită.')
      const existing = p.brands.find((b) => b.brand_id === brandId)
      if (existing) existing.active = active
      else p.brands.push({ brand_id: brandId, active })
      return ready(null)
    },
    // Fără email real: persoana apare în listă ca „Invitație neacceptată”, ca după funcția server.
    invite: async (input) => {
      const denied = adminOnly()
      if (denied) return denied
      const email = input.email.trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return failed('Adresa de email nu este validă.')
      if (input.brand_ids.some((b) => !allowed.has(b))) return failed('Unul dintre brandurile alese nu există, e arhivat sau aparține altui client.')
      const organization = people.find((p) => p.tenant_id === input.tenant_id)?.organization
      if (organization === undefined) return failed('Client inexistent.')
      const same = people.find((p) => p.tenant_id === input.tenant_id && p.email === email)
      if (same) {
        if (same.last_sign_in_at === null) return ready({ status: 'resent' as const, user_id: same.user_id })
        return failed('Persoana este deja în lista acestui client. Restabilește-i accesul din tabel.')
      }
      // Ca la server: cine are deja un cont folosit (la alt client) primește doar accesul, pe același cont, fără email.
      const account = people.find((p) => p.email === email && p.last_sign_in_at !== null)
      if (account) {
        people.push({
          user_id: account.user_id,
          tenant_id: input.tenant_id,
          organization,
          role: input.role,
          membership_active: true,
          since: now().toISOString(),
          name: account.name,
          email,
          last_sign_in_at: account.last_sign_in_at,
          temporary_password: false,
          brands: input.brand_ids.map((brand_id) => ({ brand_id, active: true })),
        })
        return ready({ status: 'access_granted' as const, user_id: account.user_id })
      }
      invited += 1
      const user_id = `preview-invite-${invited}`
      people.push({
        user_id,
        tenant_id: input.tenant_id,
        organization,
        role: input.role,
        membership_active: true,
        since: now().toISOString(),
        name: input.full_name,
        email,
        last_sign_in_at: null,
        temporary_password: false,
        brands: input.brand_ids.map((brand_id) => ({ brand_id, active: true })),
      })
      return ready({ status: 'invited' as const, user_id })
    },
    // Fără cont real: persoana apare cu „Parolă temporară”, ca după funcția server. Parola nu se păstrează.
    createAccount: async (input) => {
      const denied = adminOnly()
      if (denied) return denied
      const email = input.email.trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return failed('Adresa de email nu este validă.')
      if (input.password.length < 8) return failed('Parola temporară trebuie să aibă cel puțin 8 caractere.')
      if (input.brand_ids.some((b) => !allowed.has(b))) return failed('Unul dintre brandurile alese nu există, e arhivat sau aparține altui client.')
      const organization = people.find((p) => p.tenant_id === input.tenant_id)?.organization
      if (organization === undefined) return failed('Client inexistent.')
      if (people.some((p) => p.email === email)) return failed('Există deja un cont cu această adresă. Folosește „Trimite invitație”: persoana primește doar accesul, iar parola ei nu se schimbă.')
      invited += 1
      const user_id = `preview-account-${invited}`
      people.push({
        user_id,
        tenant_id: input.tenant_id,
        organization,
        role: input.role,
        membership_active: true,
        since: now().toISOString(),
        name: input.full_name,
        email,
        last_sign_in_at: null,
        temporary_password: true,
        brands: input.brand_ids.map((brand_id) => ({ brand_id, active: true })),
      })
      return ready({ status: 'created' as const, user_id })
    },
  }

  const versions = adminFile.competitor_versions as Record<string, Array<{ version: number; effective_from_days_ago: number; note: string | null; members: Array<{ id: string; name: string; domain: string | null }> }>>
  const mappings: SeomonitorMapping[] = adminFile.seomonitor_mappings.map<SeomonitorMapping>((m) => ({
    campaign_id: m.campaign_id,
    group_id: m.group_id,
    version: m.version,
    effective_from: addDays(today(), -m.effective_days_ago),
    kind: m.kind as MappingKind,
    brand_id: m.brand_id,
    brand_type: m.brand_type as SeomonitorMapping['brand_type'],
    is_primary_visibility: m.is_primary_visibility,
    note: m.note,
  }))
  const aliases = adminFile.aliases as Record<string, Array<{ id: string; alias: string; used_in: string }>>

  const suggestions = adminFile.competitor_suggestions as Record<string, { planable: CompetitorSuggestions['planable']['competitors']; seomonitor: CompetitorSuggestions['seomonitor']['domains'] }>
  // Versiunile create în previzualizare rămân în memorie cât ține sesiunea.
  const created: Record<string, CompetitorSetVersion[]> = {}
  const listVersions = (brandId: string): CompetitorSetVersion[] => {
    const all = [
      ...(created[brandId] ?? []),
      ...(versions[brandId] ?? []).map<CompetitorSetVersion>((v) => ({
        version: v.version,
        effective_from: addDays(today(), -v.effective_from_days_ago),
        note: v.note,
        created_at: instantDaysAgo(v.effective_from_days_ago + 2),
        current: false,
        members: v.members.map((m, i) => ({ ...m, label: `C${i + 1}`, listening_keywords: [], social_handles: [], ads_advertiser_ids: [] })),
      })),
    ].sort((a, b) => b.version - a.version)
    // În vigoare = cea mai mare dată de început ≤ azi (ca în providerul real).
    const effective = all.filter((v) => v.effective_from <= today()).sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0]?.version
    return all.map((v) => ({ ...v, current: v.version === effective }))
  }

  const config: ConfigProvider = {
    // Aceleași reguli ca RLS și ca `brand_terms_status`: clientul e refuzat, scriu administratorul agenției și strategistul.
    brandTerms: async (brandId) => {
      if (!allowed.has(brandId)) return failed('Acces refuzat la acest spațiu de brand.')
      if (getRole() === 'client_viewer') return failed('Termenii de brand sunt disponibili doar echipei agenției cu acces la acest brand.')
      return ready(terms.status(brandId, ['agency_admin', 'strategist'].includes(getRole())))
    },
    addBrandTerm: async (brand, competitor, term) => {
      if (!allowed.has(brand.id) || !['agency_admin', 'strategist'].includes(getRole())) return failed('Doar administratorul agenției și strategistul pot schimba termenii de brand.')
      const r = terms.add(brand.id, competitor, term)
      if (r === 'duplicate') return failed('Termenul există deja în această listă.')
      if (r === 'invalid') return failed('Termenul trebuie să aibă între 2 și 80 de caractere și cel puțin o literă sau o cifră.')
      return ready(null)
    },
    removeBrandTerm: async (brand, termId) => {
      if (!allowed.has(brand.id) || !['agency_admin', 'strategist'].includes(getRole())) return failed('Doar administratorul agenției și strategistul pot schimba termenii de brand.')
      terms.remove(brand.id, termId)
      return ready(null)
    },
    competitorVersions: async (brandId) => {
      if (!allowed.has(brandId)) return failed('Acces refuzat la acest spațiu de brand.')
      return ready(listVersions(brandId))
    },
    createCompetitorSetVersion: async (brandId, input) => {
      // Aceleași reguli ca funcția SQL (E4), cu aceleași mesaje.
      if (!allowed.has(brandId) || !['agency_admin', 'strategist'].includes(getRole())) return failed('Nu ai dreptul să creezi o versiune a setului de competitori pentru acest brand')
      const existing = listVersions(brandId)
      if (input.effective_from < today() && existing.length > 0) return failed(`Data de la care se aplică versiunea nu poate fi în trecut (azi este ${today()}, Europe/Bucharest); doar prima versiune a setului poate începe în trecut`)
      if (input.effective_from < '2020-01-01') return failed('Data de la care se aplică versiunea nu poate fi înainte de 2020-01-01')
      if (input.members.length < 1 || input.members.length > 10) return failed(`Setul de competitori trebuie să aibă între 1 și 10 membri (primit: ${input.members.length})`)
      const seen = new Set<string>()
      for (const [i, m] of input.members.entries()) {
        const name = m.name.trim()
        if (!name) return failed(`Membrul ${i + 1}: numele nu poate fi gol`)
        if (seen.has(name.toLowerCase())) return failed(`Membrul ${i + 1}: numele „${name}” apare de mai multe ori`)
        seen.add(name.toLowerCase())
      }
      if (existing.some((v) => v.effective_from === input.effective_from)) return failed(`Există deja o versiune a setului cu data de aplicare ${input.effective_from}`)
      const version = Math.max(0, ...existing.map((v) => v.version)) + 1
      created[brandId] = [
        {
          version,
          effective_from: input.effective_from,
          note: input.note?.trim() || null,
          created_at: now().toISOString(),
          current: false,
          members: input.members.map((m, i) => ({
            id: `preview-${version}-${i}`,
            name: m.name.trim(),
            domain: m.domain?.trim().toLowerCase() || null,
            label: `C${i + 1}`,
            listening_keywords: m.listening_keywords.map((k) => k.trim()),
            social_handles: m.social_handles.map((h) => h.trim().replace(/^@/, '').toLowerCase()),
            ads_advertiser_ids: m.ads_advertiser_ids.map((x) => x.trim().toUpperCase()),
          })),
        },
        ...(created[brandId] ?? []),
      ]
      return ready({ version, effective_from: input.effective_from, member_count: input.members.length })
    },
    competitorSuggestions: async (brandId) => {
      if (!allowed.has(brandId)) return failed('Acces refuzat la acest spațiu de brand.')
      if (getRole() !== 'agency_admin') return failed('Doar agency_admin al clientului poate gestiona sursele.')
      const s = suggestions[brandId]
      if (!s) {
        return ready<CompetitorSuggestions>({
          planable: { outcome: 'not_connected', message: 'Brandul nu are un workspace Planable ales în pagina site-ului.', competitors: [], notes: [] },
          seomonitor: { outcome: 'not_connected', message: 'Clientul nu are SEOmonitor conectat.', since: addDays(today(), -120), domains: [] },
        })
      }
      return ready<CompetitorSuggestions>({
        planable: { outcome: 'ok', message: s.planable.length === 0 ? 'Paginile brandului din Planable nu urmăresc niciun competitor (Analytics → Competitors).' : null, competitors: s.planable, notes: [] },
        seomonitor: { outcome: 'ok', message: null, since: addDays(today(), -120), domains: s.seomonitor },
      })
    },
    aliases: async (brandId) => {
      if (!allowed.has(brandId)) return failed('Acces refuzat la acest spațiu de brand.')
      return ready<BrandAlias[]>(aliases[brandId] ?? [])
    },
    seomonitorMappings: async () => {
      if (getRole() === 'client_viewer') return failed('Maparea grupurilor este vizibilă doar echipei AdSymphony.')
      // Versiunea cea mai mare per grup, ca în providerul real.
      const latest = new Map<string, SeomonitorMapping>()
      for (const m of mappings) {
        const k = `${m.campaign_id}:${m.group_id}`
        if ((latest.get(k)?.version ?? 0) < m.version) latest.set(k, m)
      }
      return ready([...latest.values()])
    },
    saveSeomonitorMappings: async (_tenantId, _sourceId, rows) => {
      if (getRole() !== 'agency_admin') return failed('Doar administratorii agenției pot mapa grupurile.')
      if (rows.length === 0) return failed('Nicio schimbare de salvat.')
      const effective = addDays(today(), -1)
      for (const r of rows) {
        const version = Math.max(0, ...mappings.filter((m) => m.campaign_id === r.campaign_id && m.group_id === r.group_id).map((m) => m.version)) + 1
        mappings.push({ campaign_id: r.campaign_id, group_id: r.group_id, version, effective_from: effective, kind: r.kind, brand_id: r.brand_id, brand_type: r.brand_type, is_primary_visibility: r.is_primary_visibility, note: 'Din pagina site-ului' })
      }
      return ready({ effective_from: effective })
    },
  }
  return { users, config }
}
