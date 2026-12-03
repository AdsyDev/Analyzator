import { describe, expect, it } from 'vitest'
import { DOMAIN_TYPE_ORIGINS, DOMAIN_TYPES } from '../contracts'
import { citedSample } from '../test/aiCited'
import { CITED_TYPE_ORDER, citedTypesPresent, DOMAIN_TYPE_LABELS, domainTypeLabel, domainTypeOrigin } from './domainTypes'

describe('cuvintele tipurilor de domenii citate (decizia AZ)', () => {
  it('ordinea din legendă e cea din machetă, cu neclasificatele la sfârșit', () => {
    expect(CITED_TYPE_ORDER.map((k) => DOMAIN_TYPE_LABELS[k].many)).toEqual(['Retaileri', 'Publicații și presă', 'Forumuri și comunități', 'Site-uri ale competitorilor', 'Site-ul propriu', 'Altele', 'Neclasificate încă'])
  })

  it('fiecare tip are nume și o culoare a lui din ghidul de design; site-ul propriu poartă accentul', () => {
    const colors = CITED_TYPE_ORDER.map((k) => DOMAIN_TYPE_LABELS[k].color)
    expect(new Set(colors).size).toBe(colors.length)
    for (const c of colors) expect(c).toMatch(/^var\(--[a-z0-9-]+\)$/)
    expect(DOMAIN_TYPE_LABELS.own.color).toBe('var(--accent)')
    for (const t of DOMAIN_TYPES) expect(domainTypeLabel(t)).not.toBe('')
  })

  it('neclasificat nu e „Altele”', () => {
    expect(domainTypeLabel(null)).toBe('Neclasificat')
    expect(domainTypeLabel('other')).toBe('Altele')
  })

  it('originea tipului are o propoziție pentru fiecare caz, fără nume de instrumente și fără linie lungă', () => {
    const all = [...DOMAIN_TYPE_ORIGINS.map(domainTypeOrigin), domainTypeOrigin(null)]
    expect(new Set(all).size).toBe(4)
    for (const text of all) {
      expect(text).toMatch(/\.$/)
      expect(text).not.toMatch(/[—–]|SEOmonitor/)
    }
  })

  it('în inel intră doar tipurile cu citări, în ordinea legendei, oricum ar veni de la server', () => {
    const types = [...citedSample().types].reverse()
    expect(citedTypesPresent(types).map((t) => t.type)).toEqual(['retailer', 'publication', 'forum', 'competitor', 'own', 'unclassified'])
    expect(citedTypesPresent([])).toEqual([])
  })
})
