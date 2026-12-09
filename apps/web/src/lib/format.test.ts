import { describe, expect, it } from 'vitest'
import { formatDuration } from './format'

const flat = (s: string) => s.replace(/ /g, ' ')

describe('formatDuration (decizia BE)', () => {
  it('cele mai mari două unități, rotunjit în jos la minut', () => {
    expect(flat(formatDuration(45 * 60))).toBe('45 min')
    expect(flat(formatDuration(45 * 60 + 59))).toBe('45 min')
    expect(flat(formatDuration(4 * 3600))).toBe('4 h')
    expect(flat(formatDuration(2 * 3600 + 15 * 60))).toBe('2 h 15 min')
    expect(flat(formatDuration(24 * 3600))).toBe('1 zi')
    expect(flat(formatDuration(3 * 86400 + 4 * 3600 + 50 * 60))).toBe('3 zile 4 h')
  })

  it('sub un minut nu e zero', () => {
    expect(flat(formatDuration(0))).toBe('sub 1 min')
    expect(flat(formatDuration(59))).toBe('sub 1 min')
  })

  it('„de” de la 20 de zile în sus, ca în română', () => {
    expect(flat(formatDuration(19 * 86400))).toBe('19 zile')
    expect(flat(formatDuration(20 * 86400))).toBe('20 de zile')
    expect(flat(formatDuration(101 * 86400 + 3600))).toBe('101 zile 1 h')
    expect(flat(formatDuration(120 * 86400))).toBe('120 de zile')
  })
})

describe('formatCount: numărul cu substantivul lui', () => {
  it('singular, plural și „de” de la 20 în sus', async () => {
    const { formatCount } = await import('./format')
    expect(formatCount(1, 'zi', 'zile')).toBe('1 zi')
    expect(formatCount(0, 'zi', 'zile')).toBe('0 zile')
    expect(formatCount(19, 'zi', 'zile')).toBe('19 zile')
    expect(formatCount(20, 'zi', 'zile')).toBe('20 de zile')
    expect(formatCount(64, 'răspuns valid', 'răspunsuri valide')).toBe('64 de răspunsuri valide')
    expect(formatCount(100, 'zi', 'zile')).toBe('100 de zile')
    expect(formatCount(101, 'zi', 'zile')).toBe('101 zile')
    expect(formatCount(119, 'zi', 'zile')).toBe('119 zile')
    expect(formatCount(1234, 'zi', 'zile')).toBe('1.234 de zile')
  })
})
