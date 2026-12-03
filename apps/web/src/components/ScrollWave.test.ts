import { describe, expect, it } from 'vitest'
import { scrollProgress } from './ScrollWave'

describe('scrollProgress', () => {
  it('e 0 când pagina încape în ecran: punctul nu se mișcă fără derulare', () => {
    expect(scrollProgress(0, 800, 900)).toBe(0)
    expect(scrollProgress(0, 900, 900)).toBe(0)
  })

  it('urmărește derularea între 0 și 1', () => {
    expect(scrollProgress(0, 2900, 900)).toBe(0)
    expect(scrollProgress(1000, 2900, 900)).toBe(0.5)
    expect(scrollProgress(2000, 2900, 900)).toBe(1)
  })

  it('rămâne în interval la derularea elastică (valori negative sau peste capăt)', () => {
    expect(scrollProgress(-40, 2900, 900)).toBe(0)
    expect(scrollProgress(2100, 2900, 900)).toBe(1)
  })
})
