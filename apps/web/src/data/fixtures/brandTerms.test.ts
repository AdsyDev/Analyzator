import { describe, expect, it } from 'vitest'
import { createBrandTermsStore, queryHasTerm, searchText } from './brandTerms'

/** Dublura de previzualizare trebuie să spună același lucru ca regulile din SQL (testul `51_brand_terms.test.sql`, R1 și R2). */
describe('termenii de brand din previzualizare (decizia BA)', () => {
  it('forma comparabilă: aceleași cazuri ca `metrics.search_text`', () => {
    expect(searchText('  Urinal-Akut   PREȚ ')).toBe('urinal akut pret')
    expect(searchText('ȘAMPON Țară Înalt Âncă')).toBe('sampon tara inalt anca')
    expect(searchText(' .,- ')).toBe('')
  })

  it('potrivirea: aceleași cazuri ca `metrics.query_has_term`', () => {
    expect(queryHasTerm('Urinal akut preț', ['urinal'])).toBe(true)
    expect(queryHasTerm('cât costă urinalul', ['urinal'])).toBe(true)
    expect(queryHasTerm('pastile (urinal)', ['urinal'])).toBe(true)
    expect(queryHasTerm('antiurinal', ['urinal'])).toBe(false)
    expect(queryHasTerm('urinal akut forte', ['altceva', 'urinal akut'])).toBe(true)
    expect(queryHasTerm('cistita tratament', ['urinal', 'urinal akut'])).toBe(false)
    expect(queryHasTerm('urinal', [])).toBeNull()
    expect(queryHasTerm('???', ['urinal'])).toBeNull()
  })

  it('lista sesiunii: adăugarea normalizează, refuză dublurile și termenii prea scurți; ștergerea scoate doar termenul ales', () => {
    const store = createBrandTermsStore()
    expect(store.ownTerms('brand-urinal')).toEqual(['urinal', 'urinal akut'])
    expect(store.add('brand-urinal', null, ' URINAL ')).toBe('duplicate')
    expect(store.add('brand-urinal', null, 'a')).toBe('invalid')
    expect(store.add('brand-urinal', 'Vitamerin', 'Vitamerin Forte')).toBe('ok')
    const status = store.status('brand-urinal', true)
    expect(status.entities.map((e) => [e.name, e.key, e.terms.map((t) => t.term)])).toEqual([
      ['Urinal', null, ['urinal', 'urinal akut']],
      ['Uronova', 'uronova', ['uronova']],
      ['Cisticare', 'cisticare', ['cisticare', 'cisticare forte']],
      ['Vitamerin', 'vitamerin', ['vitamerin forte']],
    ])
    // Un termen adăugat în sesiune nu e printre cuvintele urmărite: fără volum, nu zero.
    expect(status.entities[3]!.terms[0]).toMatchObject({ tracked: false, volume: null })
    store.remove('brand-urinal', status.entities[3]!.terms[0]!.id)
    expect(store.status('brand-urinal', true).entities[3]!.terms).toEqual([])
    // Altă sesiune pornește de la fișier.
    expect(createBrandTermsStore().status('brand-urinal', false)).toMatchObject({ can_edit: false, has_set: true })
  })
})
