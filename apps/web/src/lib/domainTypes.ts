import { DOMAIN_TYPES, type AiCitedType, type DomainType, type DomainTypeOrigin } from '../contracts'

/**
 * Cuvintele tipurilor de domenii citate (decizia AZ). Tipul unui domeniu îl hotărăște serverul (`metrics.domain_type`);
 * aici sunt doar numele și ordinea din listă.
 */
export type CitedTypeKey = DomainType | 'unclassified'

/** Ordinea din listă: cea din machetă, cu domeniile neclasificate la sfârșit. */
export const CITED_TYPE_ORDER: readonly CitedTypeKey[] = [...DOMAIN_TYPES, 'unclassified']

export const DOMAIN_TYPE_LABELS: Record<CitedTypeKey, { one: string; many: string }> = {
  retailer: { one: 'Retailer', many: 'Retaileri' },
  publication: { one: 'Publicație', many: 'Publicații și presă' },
  forum: { one: 'Forum', many: 'Forumuri și comunități' },
  competitor: { one: 'Competitor', many: 'Site-uri ale competitorilor' },
  own: { one: 'Site propriu', many: 'Site-ul propriu' },
  other: { one: 'Altele', many: 'Altele' },
  unclassified: { one: 'Neclasificat', many: 'Neclasificate încă' },
}

export const domainTypeLabel = (type: DomainType | null): string => DOMAIN_TYPE_LABELS[type ?? 'unclassified'].one

const ORIGIN: Record<DomainTypeOrigin, string> = {
  source: 'Recunoscut automat: sursa îl marchează ca site al brandului.',
  manual: 'Clasificat de echipa Analyzator.',
  competitor_set: 'Recunoscut automat: domeniul unui competitor din setul în vigoare.',
}
/** De unde vine tipul, într-o propoziție; un domeniu neclasificat spune ce urmează. */
export const domainTypeOrigin = (origin: DomainTypeOrigin | null): string => (origin ? ORIGIN[origin] : 'Echipa Analyzator nu a clasificat încă acest domeniu.')

/** Tipurile care au cel puțin o citare, în ordinea listei. Un tip fără citări nu ocupă loc. */
export const citedTypesPresent = (types: readonly AiCitedType[]): AiCitedType[] =>
  CITED_TYPE_ORDER.map((k) => types.find((t) => t.type === k)).filter((t): t is AiCitedType => !!t && t.citations > 0)
