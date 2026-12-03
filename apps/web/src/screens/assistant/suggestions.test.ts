import { describe, expect, it } from 'vitest'
import type { MetricDefinition, MetricItem } from '../../contracts'
import { MIN_SIGNAL_PERCENT } from '../overview/changes'
import { suggestedQuestions } from './suggestions'

const def = (key: string, label: string) => [key, { metric_key: key, label } as MetricDefinition] as const
const DEFS = new Map([def('a', 'Alfa'), def('b', 'Beta'), def('c', 'Gama'), def('d', 'Delta')])
const item = (key: string, relative: number | null, over: Partial<MetricItem> = {}) => ({ metric_key: key, value: 10, relative_change: relative, status: 'ok', ...over }) as MetricItem

describe('suggestedQuestions', () => {
  it('alege cele mai mari trei variații, indiferent de semn, în ordinea mărimii', () => {
    expect(suggestedQuestions([item('a', 6), item('b', -40), item('c', 12), item('d', -9)], DEFS).map((q) => q.metric_key)).toEqual(['b', 'c', 'd'])
  })

  it('direcția întrebării urmează semnul variației', () => {
    expect(suggestedQuestions([item('a', 6), item('b', -40)], DEFS).map((q) => q.question)).toEqual([
      'Ce explică scăderea indicatorului „Beta” în perioada aleasă?',
      'Ce explică creșterea indicatorului „Alfa” în perioada aleasă?',
    ])
  })

  it('nu intră: fără valoare, fără variație relativă, învechit, sub prag, fără definiție', () => {
    const items = [item('a', 50, { value: null }), item('b', null), item('c', 50, { status: 'stale' }), item('d', MIN_SIGNAL_PERCENT - 0.1), item('x', 80)]
    expect(suggestedQuestions(items, DEFS)).toEqual([])
    expect(suggestedQuestions([item('d', -MIN_SIGNAL_PERCENT)], DEFS)).toHaveLength(1)
  })

  it('fără indicatori, nicio întrebare', () => {
    expect(suggestedQuestions([], DEFS)).toEqual([])
  })
})
