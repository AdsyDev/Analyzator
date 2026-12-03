import { describe, expect, it } from 'vitest'
import { placeEvents } from './chartEvents'

const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']
const weeks = ['2026-11-02', '2026-11-09', '2026-11-16']
const ev = (id: string, date: string) => ({ id, date, label: id })

describe('evenimentele de pe grafic (decizia BB)', () => {
  it('pe un grafic zilnic, evenimentul cade pe ziua lui', () => {
    expect(placeEvents(days, [ev('a', '2026-11-03'), ev('b', '2026-11-01')])).toEqual([
      { id: 'b', date: '2026-11-01', label: 'b', position: 0, index: 0 },
      { id: 'a', date: '2026-11-03', label: 'a', position: 2, index: 2 },
    ])
  })

  it('un eveniment din afara graficului nu se desenează, nici înainte, nici după', () => {
    expect(placeEvents(days, [ev('a', '2026-10-31'), ev('b', '2026-11-05')])).toEqual([])
  })

  it('pe un grafic săptămânal, evenimentul cade între puncte, proporțional cu zilele', () => {
    const [a] = placeEvents(weeks, [ev('a', '2026-11-05')], 6)
    expect(a!.position).toBeCloseTo(3 / 7)
    expect(a!.index).toBe(0)
    const [b] = placeEvents(weeks, [ev('b', '2026-11-14')], 6)
    expect(b!.position).toBeCloseTo(1 + 5 / 7)
    expect(b!.index).toBe(2)
  })

  it('ultimul punct acoperă zilele lui: un eveniment din ultima săptămână stă pe ultimul punct, unul de după nu apare', () => {
    expect(placeEvents(weeks, [ev('a', '2026-11-20')], 6)).toMatchObject([{ position: 2, index: 2 }])
    expect(placeEvents(weeks, [ev('a', '2026-11-23')], 6)).toEqual([])
    expect(placeEvents(weeks, [ev('a', '2026-11-20')])).toEqual([])
  })

  it('colectări la distanțe inegale: evenimentul stă între colectările dintre care a avut loc', () => {
    const [a] = placeEvents(['2026-11-01', '2026-11-05', '2026-11-25'], [ev('a', '2026-11-15')])
    expect(a!.position).toBeCloseTo(1.5)
  })

  it('fără puncte, cu o dată stricată pe axă sau cu un eveniment fără dată validă: nimic, fără eroare', () => {
    expect(placeEvents([], [ev('a', '2026-11-01')])).toEqual([])
    expect(placeEvents(['2026-11-01', '2 nov'], [ev('a', '2026-11-01')])).toEqual([])
    expect(placeEvents(days, [ev('a', 'ieri')])).toEqual([])
  })

  it('un singur punct: doar evenimentul din ziua lui', () => {
    expect(placeEvents(['2026-11-03'], [ev('a', '2026-11-03'), ev('b', '2026-11-04')])).toMatchObject([{ id: 'a', position: 0, index: 0 }])
  })
})
