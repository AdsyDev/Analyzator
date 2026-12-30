import { describe, expect, it } from 'vitest'
import { continuousRuns, coveredDays, linePath, seriesMaxStep } from './chartPath'

describe('chartPath', () => {
  it('linia dreaptă leagă punctele în ordine', () => {
    expect(linePath([{ x: 0, y: 10 }, { x: 100, y: 0 }, { x: 200, y: 5 }])).toBe('M0.0 10.0 L100.0 0.0 L200.0 5.0')
  })

  it('un singur punct e doar o mutare; fără puncte nu există traseu', () => {
    expect(linePath([{ x: 5, y: 7 }])).toBe('M5.0 7.0')
    expect(linePath([])).toBe('')
  })

  it('porțiunile continue se rup la null, care nu e tratat ca zero', () => {
    expect(continuousRuns([1, 2, null, 0, undefined, 5])).toEqual([[0, 1], [3], [5]])
    expect(continuousRuns([null, null])).toEqual([])
  })

  it('pragul fiecărei serii vine din ritmul ei, plafonat la ritmul declarat', () => {
    const daily = [1, 2, 3, null, 5, 6]
    const weekly = [1, null, null, null, null, null, null, 2, null, null, null, null, null, null, 3]
    expect(seriesMaxStep(daily, 7)).toBe(1)
    expect(seriesMaxStep(weekly, 7)).toBe(11)
    expect(seriesMaxStep([null, 4, null], 7)).toBe(11) // o singură valoare: ritmul declarat
    expect(seriesMaxStep(weekly, 1)).toBe(1) // serie zilnică: niciodată unite peste un gol
  })

  it('zilele acoperite: între colectări apropiate și la capetele mai scurte decât pragul', () => {
    expect(coveredDays([null, 1, null, null, 2, null], 3)).toEqual([true, true, true, true, true, true])
    expect(coveredDays([1, 2, null, null], 1)).toEqual([true, true, false, false])
    expect(coveredDays([null, null], 3)).toEqual([false, false])
  })

  it('o serie săptămânală unește colectările consecutive și se rupe doar când lipsește o colectare', () => {
    const week = (v: number) => [v, null, null, null, null, null, null]
    // colectări în zilele 0, 7, 14, apoi lipsește 21, revine la 28
    const values = [...week(1), ...week(2), ...week(3), null, null, null, null, null, null, null, 4]
    expect(continuousRuns(values, 11)).toEqual([[0, 7, 14], [28]])
  })
})
