import brandsFile from '../../../../../tests/fixtures/ui/brands.json'
import termsFile from '../../../../../tests/fixtures/ui/brand-terms.json'
import searchFile from '../../../../../tests/fixtures/ui/search.json'
import type { BrandTermEntity, BrandTermsStatus, CompetitionChannel, CompetitionChannelCell } from '../../contracts'

/**
 * Termenii de brand din previzualizare (decizia BA). Dublura regulilor din SQL (`metrics.search_text`,
 * `metrics.query_has_term`, `private.search_share_channel`), doar ca ecranele să aibă ce arăta fără server: în staging
 * și producție nimic de aici nu rulează. Lista trăiește în memorie, pe durata sesiunii.
 */

interface Term {
  id: string
  /** `null` = termen al brandului; altfel numele competitorului, cu litere mici. */
  competitor: string | null
  term: string
  /** Volum dat în fișier (competitori); termenii brandului și cei adăugați în sesiune îl iau din cuvintele urmărite. */
  volume?: number | null
}
type Seed = Record<string, { own: string[]; competitors: Record<string, Array<{ term: string; volume: number | null }>> }>
type Keywords = Record<string, { keywords: Array<{ keyword: string; volume: number | null }> }>
type Sets = Record<string, { competitors: Array<{ id: string; name: string }> }>

/** Forma comparabilă a unui text căutat: litere mici, fără diacritice, punctuația și spațiile reduse la un spațiu. */
export function searchText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[\s!-/:-@[-`{-~]+/g, ' ')
    .trim()
}
/** Interogarea conține un termen la început de cuvânt; fără termeni nu se poate spune (`null`). */
export function queryHasTerm(query: string, terms: readonly string[]): boolean | null {
  const q = searchText(query)
  if (terms.length === 0 || q === '') return null
  return terms.some((t) => ` ${q}`.includes(` ${t}`))
}

export interface BrandTermsStore {
  ownTerms(brandId: string): string[]
  status(brandId: string, canEdit: boolean): BrandTermsStatus
  add(brandId: string, competitor: string | null, term: string): 'ok' | 'duplicate' | 'invalid'
  remove(brandId: string, termId: string): void
  /** Canalul „Căutări”, în forma din Competiție, pentru entitățile date (brandul întâi). */
  channel(brandId: string, entities: ReadonlyArray<{ id: string; name: string; kind: 'brand' | 'competitor' }>, asOf: string): CompetitionChannel
}

export function createBrandTermsStore(): BrandTermsStore {
  const seed = (termsFile.brands as unknown as Seed) ?? {}
  const keywords = searchFile.brands as unknown as Keywords
  const sets = brandsFile.competitor_sets as unknown as Sets
  const lists = new Map<string, Term[]>()
  let seq = 0
  const listOf = (brandId: string): Term[] => {
    if (!lists.has(brandId)) {
      const s = seed[brandId]
      lists.set(brandId, [
        ...(s?.own ?? []).map<Term>((term) => ({ id: `bt-${++seq}`, competitor: null, term })),
        ...Object.entries(s?.competitors ?? {}).flatMap(([competitor, terms]) => terms.map<Term>((t) => ({ id: `bt-${++seq}`, competitor, term: t.term, volume: t.volume }))),
      ])
    }
    return lists.get(brandId)!
  }
  const tracked = (brandId: string, t: Term): { tracked: boolean; volume: number | null } => {
    if (t.volume !== undefined) return { tracked: true, volume: t.volume }
    const kw = (keywords[brandId]?.keywords ?? []).filter((k) => searchText(k.keyword) === t.term)
    const volumes = kw.map((k) => k.volume).filter((v): v is number => v !== null)
    return { tracked: kw.length > 0, volume: volumes.length > 0 ? Math.max(...volumes) : null }
  }
  const volumeOf = (brandId: string, key: string | null): { terms: number; volume: number | null } => {
    const mine = listOf(brandId).filter((t) => t.competitor === key)
    const volumes = mine.map((t) => tracked(brandId, t).volume).filter((v): v is number => v !== null)
    return { terms: mine.length, volume: volumes.length > 0 ? volumes.reduce((a, v) => a + v, 0) : null }
  }

  return {
    ownTerms: (brandId) => listOf(brandId).filter((t) => t.competitor === null).map((t) => t.term),

    status: (brandId, canEdit) => {
      const brand = brandsFile.brands.find((b) => b.id === brandId)
      const members = sets[brandId]?.competitors ?? []
      const termsOf = (key: string | null) =>
        listOf(brandId)
          .filter((t) => t.competitor === key)
          .map((t) => ({ id: t.id, term: t.term, ...tracked(brandId, t) }))
          .sort((a, b) => a.term.localeCompare(b.term, 'ro'))
      const inSet = new Set(members.map((m) => m.name.trim().toLowerCase()))
      const orphans = [...new Set(listOf(brandId).map((t) => t.competitor).filter((c): c is string => c !== null && !inSet.has(c)))].sort()
      const entities: BrandTermEntity[] = [
        { key: null, name: brand?.name ?? brandId, kind: 'brand', in_set: true, terms: termsOf(null) },
        ...members.map<BrandTermEntity>((m) => ({ key: m.name.trim().toLowerCase(), name: m.name, kind: 'competitor', in_set: true, terms: termsOf(m.name.trim().toLowerCase()) })),
        ...orphans.map<BrandTermEntity>((key) => ({ key, name: key, kind: 'competitor', in_set: false, terms: termsOf(key) })),
      ]
      return { can_edit: canEdit, tracking_connected: keywords[brandId] !== undefined, has_set: members.length > 0, entities }
    },

    add: (brandId, competitor, term) => {
      const text = searchText(term)
      const key = competitor === null ? null : competitor.trim().toLowerCase()
      if (text.length < 2 || text.length > 80) return 'invalid'
      if (listOf(brandId).some((t) => t.competitor === key && t.term === text)) return 'duplicate'
      listOf(brandId).push({ id: `bt-${++seq}`, competitor: key, term: text })
      return 'ok'
    },

    remove: (brandId, termId) => {
      lists.set(brandId, listOf(brandId).filter((t) => t.id !== termId))
    },

    channel: (brandId, entities, asOf) => {
      const rows = entities.map((e) => ({ ...e, ...volumeOf(brandId, e.kind === 'brand' ? null : e.name.trim().toLowerCase()) }))
      const own = rows.find((r) => r.kind === 'brand')
      const withVolume = rows.filter((r) => r.volume !== null)
      const total = withVolume.reduce((a, r) => a + (r.volume ?? 0), 0)
      const missing = rows.filter((r) => r.kind === 'competitor' && r.volume === null)
      const absent: CompetitionChannelCell = { value: null, share_pct: null, included: false, reason: null }
      const off = (reason: string): CompetitionChannel => ({ key: 'search', status: 'unavailable', reason, data_as_of: null, total: null, cells: Object.fromEntries(rows.map((r) => [r.id, absent])), rank: null })
      if (!own || own.terms === 0) return off('Brandul nu are încă termeni de brand configurați.')
      if (own.volume === null) return off('Termenii de brand nu au volum de căutare: trebuie să fie printre cuvintele urmărite în căutări.')
      if (withVolume.length < 2) return off('Niciun competitor din set nu are termeni de brand cu volum de căutare.')
      if (total === 0) return off('Termenii de brand urmăriți au volum de căutare zero.')
      return {
        key: 'search',
        status: missing.length > 0 ? 'partial' : 'ok',
        reason: missing.length > 0 ? `Fără volum de căutare pentru ${missing.map((r) => r.name).join(', ')}. Cota e calculată între brandurile cu volum.` : null,
        data_as_of: asOf,
        total,
        cells: Object.fromEntries(
          rows.map<[string, CompetitionChannelCell]>((r) => [
            r.id,
            r.volume === null
              ? { ...absent, reason: r.terms === 0 ? 'Competitorul nu are termeni de brand configurați.' : 'Termenii de brand ai competitorului nu au volum de căutare.' }
              : { value: r.volume, share_pct: Math.round((10000 * r.volume) / total) / 100, included: true, reason: null },
          ]),
        ),
        rank: { position: 1 + withVolume.filter((r) => (r.volume ?? 0) > (own.volume ?? 0)).length, of: withVolume.length },
      }
    },
  }
}
