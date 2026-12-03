import type { AiCited, AiCitedSource, AiDomainRow, AiDomainTypes } from '../contracts'

/** Răspunsul `brand_ai_cited_sources` folosit în teste. Valorile sunt sintetice, pe domenii `.test`. */
export function citedSample(): AiCited {
  return {
    valid_answers: 9,
    comparison: { start: '2026-10-08', end: '2026-11-04', valid_answers: 5 },
    domains_total: 7,
    citations_total: 10,
    sources: [
      { domain: 'emag.test', type: 'retailer', type_origin: 'manual', count: 3, share: 33.33, delta_pp: -6.67 },
      { domain: '1a.test', type: 'own', type_origin: 'source', count: 1, share: 11.11, delta_pp: 11.11 },
      { domain: 'blog.competitor1.test', type: 'competitor', type_origin: 'competitor_set', count: 1, share: 11.11, delta_pp: 0 },
      { domain: 'competitor1.test', type: 'competitor', type_origin: 'competitor_set', count: 1, share: 11.11, delta_pp: 11.11 },
      { domain: 'forum.test', type: 'forum', type_origin: 'manual', count: 1, share: 11.11, delta_pp: -8.89 },
      { domain: 'necunoscut.test', type: null, type_origin: null, count: 1, share: 11.11, delta_pp: 11.11 },
      { domain: 'presa.test', type: 'publication', type_origin: 'manual', count: 1, share: 11.11, delta_pp: 11.11 },
    ],
    types: [
      { type: 'retailer', domains: 1, citations: 4, share: 40 },
      { type: 'publication', domains: 1, citations: 1, share: 10 },
      { type: 'forum', domains: 1, citations: 1, share: 10 },
      { type: 'competitor', domains: 2, citations: 2, share: 20 },
      { type: 'own', domains: 1, citations: 1, share: 10 },
      { type: 'other', domains: 0, citations: 0, share: 0 },
      { type: 'unclassified', domains: 1, citations: 1, share: 10 },
    ],
  }
}

/** O listă lungă de domenii neclasificate, pentru paginare. */
export function citedLong(n: number): AiCited {
  const sources = Array.from({ length: n }, (_, i): AiCitedSource => ({ domain: `sursa-${String(i + 1).padStart(2, '0')}.test`, type: null, type_origin: null, count: 100 - i, share: 100 - i, delta_pp: null }))
  return {
    valid_answers: 100,
    comparison: { start: '2026-10-08', end: '2026-11-04', valid_answers: 0 },
    domains_total: n,
    citations_total: n,
    sources,
    types: citedSample().types.map((t) => (t.type === 'unclassified' ? { type: t.type, domains: n, citations: n, share: 100 } : { type: t.type, domains: 0, citations: 0, share: 0 })),
  }
}

const row = (domain: string, o: Partial<AiDomainRow> = {}): AiDomainRow => ({ domain, type: null, type_origin: null, manual_type: null, citations: 1, answers: 1, last_cited_on: '2026-12-01', ...o })

/** Răspunsul `brand_ai_domain_types` folosit în teste. */
export function domainTypesSample(o: Partial<AiDomainTypes> = {}): AiDomainTypes {
  return {
    can_edit: true,
    domains_total: 5,
    domains_unclassified: 2,
    citations_total: 20,
    citations_unclassified: 7,
    domains: [
      row('necunoscut.test', { citations: 5, answers: 4 }),
      row('altul.test', { citations: 2, answers: 2, last_cited_on: null }),
      row('emag.test', { type: 'retailer', type_origin: 'manual', manual_type: 'retailer', citations: 8, answers: 6 }),
      row('competitor1.test', { type: 'competitor', type_origin: 'competitor_set', citations: 3, answers: 3 }),
      row('1a.test', { type: 'own', type_origin: 'source', citations: 2, answers: 2 }),
    ],
    ...o,
  }
}
