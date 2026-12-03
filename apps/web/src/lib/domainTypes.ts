import { DOMAIN_TYPES, type AiCitedType, type DomainType, type DomainTypeOrigin } from '../contracts'

/**
 * Cuvintele tipurilor de domenii citate (decizia AZ). Tipul unui domeniu îl hotărăște serverul (`metrics.domain_type`);
 * aici sunt doar numele, culorile din ghidul de design și ordinea din legendă.
 */
export type CitedTypeKey = DomainType | 'unclassified'

/** Ordinea din legendă și din inel: cea din machetă, cu domeniile neclasificate la sfârșit. */
export const CITED_TYPE_ORDER: readonly CitedTypeKey[] = [...DOMAIN_TYPES, 'unclassified']

export const DOMAIN_TYPE_LABELS: Record<CitedTypeKey, { one: string; many: string; color: string }> = {
  retailer: { one: 'Retailer', many: 'Retaileri', color: 'var(--lav)' },
  publication: { one: 'Publicație', many: 'Publicații și presă', color: 'var(--s3)' },
  forum: { one: 'Forum', many: 'Forumuri și comunități', color: 'var(--s4)' },
  competitor: { one: 'Competitor', many: 'Site-uri ale competitorilor', color: 'var(--s5)' },
  own: { one: 'Site propriu', many: 'Site-ul propriu', color: 'var(--accent)' },
  other: { one: 'Altele', many: 'Altele', color: 'var(--s6)' },
  unclassified: { one: 'Neclasificat', many: 'Neclasificate încă', color: 'var(--c3)' },
}

export const domainTypeLabel = (type: DomainType | null): string => DOMAIN_TYPE_LABELS[type ?? 'unclassified'].one

const ORIGIN: Record<DomainTypeOrigin, string> = {
  source: 'Recunoscut automat: sursa îl marchează ca site al brandului.',
  manual: 'Clasificat de echipa agenției.',
  competitor_set: 'Recunoscut automat: domeniul unui competitor din setul în vigoare.',
}
/** De unde vine tipul, într-o propoziție; un domeniu neclasificat spune ce urmează. */
export const domainTypeOrigin = (origin: DomainTypeOrigin | null): string => (origin ? ORIGIN[origin] : 'Echipa agenției nu a clasificat încă acest domeniu.')

/** Tipurile care au cel puțin o citare, în ordinea legendei. Un tip fără citări nu ocupă loc în inel. */
export const citedTypesPresent = (types: readonly AiCitedType[]): AiCitedType[] =>
  CITED_TYPE_ORDER.map((k) => types.find((t) => t.type === k)).filter((t): t is AiCitedType => !!t && t.citations > 0)
