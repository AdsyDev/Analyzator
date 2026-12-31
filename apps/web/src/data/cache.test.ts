import { describe, expect, it, vi } from 'vitest'
import { failed, notConnected, ready, type DataProviders, type QueryContext } from '../contracts'
import { CACHED_READS, FRESH_MS, LIVE_READS, MAX_AGE_MS, MAX_ENTRIES, cachedValue, forcingRefresh, watchCached, withCache } from './cache'
import { createFixtureProviders } from './fixtures/createFixtureProviders'

const ctx = (over: Partial<QueryContext> = {}): QueryContext => ({
  brandId: 'b1',
  period: { preset: 'custom', from: '2026-11-01', to: '2026-11-30' },
  comparison: 'previous',
  filters: {},
  ...over,
})

/** Furnizori minimali: doar metodele folosite în test, cu ceas controlat. */
function setup(methods: Record<string, Record<string, (...args: never[]) => unknown>>) {
  const clock = { t: 1_000_000 }
  const base = { kind: 'supabase', ...methods } as unknown as DataProviders
  return { clock, base, providers: withCache(base, () => clock.t) }
}

describe('memoria rezultatelor (decizia BN)', () => {
  it('aceeași cerere a doua oară nu mai ajunge la server; altă perioadă sau alt site, da', async () => {
    const engines = vi.fn(async (c: QueryContext) => ready([{ site: c.brandId, to: c.period.to }]))
    const { providers } = setup({ ai: { engines } })
    const f = { engine: null, group: null }

    const first = await providers.ai.engines(ctx(), f as never)
    const again = await providers.ai.engines(ctx(), f as never)
    expect(again).toBe(first)
    expect(engines).toHaveBeenCalledTimes(1)

    await providers.ai.engines(ctx({ period: { preset: 'custom', from: '2026-11-01', to: '2026-11-29' } }), f as never)
    await providers.ai.engines(ctx({ brandId: 'b2' }), f as never)
    expect(engines).toHaveBeenCalledTimes(3)
  })

  it('cheia nu depinde de ordinea câmpurilor din filtre', async () => {
    const metrics = vi.fn(async () => ({ items: [], meta: null }))
    const { providers } = setup({ metrics: { metrics } })
    await providers.metrics.metrics(ctx({ filters: { device: 'mobile', channel: 'organic' } }), ['a'])
    await providers.metrics.metrics(ctx({ filters: { channel: 'organic', device: 'mobile' } }), ['a'])
    expect(metrics).toHaveBeenCalledTimes(1)
    await providers.metrics.metrics(ctx({ filters: { channel: 'organic', device: 'desktop' } }), ['a'])
    expect(metrics).toHaveBeenCalledTimes(2)
  })

  it('două cereri identice făcute în același timp împart un singur apel', async () => {
    let release!: (v: unknown) => void
    const matrix = vi.fn(() => new Promise((r) => (release = r)))
    const { providers } = setup({ competition: { matrix } })
    const a = providers.competition.matrix(ctx())
    const b = providers.competition.matrix(ctx())
    expect(b).toBe(a)
    release(ready({ rows: [] }))
    await a
    expect(matrix).toHaveBeenCalledTimes(1)
  })

  it('eroarea, „fără sursă” și respingerea nu se păstrează niciodată (regula 8)', async () => {
    const answers = [failed('Cădere.'), notConnected('Fără sursă.'), ready(['ok'])]
    const list = vi.fn(async () => answers.shift())
    const trends = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(new Error('Rețea.')).mockResolvedValue([{ metric_key: 'a' }])
    const { providers } = setup({ insights: { list }, metrics: { trends } })

    expect(await providers.insights.list(ctx())).toEqual(failed('Cădere.'))
    expect(await providers.insights.list(ctx())).toEqual(notConnected('Fără sursă.'))
    expect(await providers.insights.list(ctx())).toEqual(ready(['ok']))
    expect(await providers.insights.list(ctx())).toEqual(ready(['ok']))
    expect(list).toHaveBeenCalledTimes(3)

    await expect(providers.metrics.trends(ctx(), ['a'])).rejects.toThrow('Rețea.')
    expect(await providers.metrics.trends(ctx(), ['a'])).toEqual([{ metric_key: 'a' }])
    expect(trends).toHaveBeenCalledTimes(2)
  })

  it('după cinci minute răspunsul vechi se dă pe loc și se cere din nou în fundal; cine ascultă primește doar un răspuns diferit', async () => {
    let n = 1
    const sentiment = vi.fn(async () => ready({ positive: n }))
    const { providers, clock } = setup({ mentions: { sentiment } })

    const first = providers.mentions.sentiment(ctx())
    await first
    const heard: unknown[] = []
    const stop = watchCached(first, (v) => heard.push(v))

    clock.t += FRESH_MS + 1
    n = 2
    const stale = providers.mentions.sentiment(ctx())
    expect(cachedValue(stale)).toEqual({ value: ready({ positive: 1 }) })
    expect(sentiment).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(heard).toEqual([ready({ positive: 2 })]))
    expect(await providers.mentions.sentiment(ctx())).toEqual(ready({ positive: 2 }))
    expect(sentiment).toHaveBeenCalledTimes(2)

    // Același răspuns la următoarea verificare: nimeni nu e anunțat.
    clock.t += FRESH_MS + 1
    await providers.mentions.sentiment(ctx())
    await vi.waitFor(() => expect(sentiment).toHaveBeenCalledTimes(3))
    await Promise.resolve()
    expect(heard).toHaveLength(1)

    stop()
    clock.t += FRESH_MS + 1
    n = 3
    await providers.mentions.sentiment(ctx())
    await vi.waitFor(() => expect(sentiment).toHaveBeenCalledTimes(4))
    await Promise.resolve()
    expect(heard).toHaveLength(1)
  })

  it('o verificare în fundal eșuată scoate răspunsul din memorie: următoarea cerere arată starea reală', async () => {
    const overview = vi.fn<() => Promise<unknown>>().mockResolvedValueOnce(ready({ total: 5 })).mockResolvedValueOnce(failed('Cădere.')).mockResolvedValue(failed('Tot cădere.'))
    const { providers, clock } = setup({ mentions: { overview } })
    await providers.mentions.overview(ctx())
    clock.t += FRESH_MS + 1
    expect(await providers.mentions.overview(ctx())).toEqual(ready({ total: 5 }))
    await vi.waitFor(() => expect(overview).toHaveBeenCalledTimes(2))
    await Promise.resolve()
    expect(await providers.mentions.overview(ctx())).toEqual(failed('Tot cădere.'))
  })

  it('după o oră răspunsul nu se mai dă deloc: cererea pornește de la zero', async () => {
    let n = 1
    const posts = vi.fn(async () => ready([n]))
    const { providers, clock } = setup({ social: { posts } })
    await providers.social.posts(ctx(), {} as never)
    clock.t += MAX_AGE_MS + 1
    n = 2
    const fresh = providers.social.posts(ctx(), {} as never)
    expect(cachedValue(fresh)).toBeNull()
    expect(await fresh).toEqual(ready([2]))
  })

  it('orice scriere golește memoria, iar o citire pornită în timpul scrierii nu rămâne păstrată', async () => {
    let label = 'neutru'
    const list = vi.fn(async () => ready([label]))
    let finishWrite!: () => void
    const review = vi.fn(() => new Promise<unknown>((r) => (finishWrite = () => r(ready(null)))))
    const { providers } = setup({ mentions: { list, review } })

    await providers.mentions.list(ctx(), {} as never)
    const writing = providers.mentions.review('b1', 'm1', 'positive')
    // Citire pornită înainte ca scrierea să se termine: vede încă eticheta veche.
    expect(await providers.mentions.list(ctx(), {} as never)).toEqual(ready(['neutru']))
    label = 'pozitiv'
    finishWrite()
    await writing
    await Promise.resolve()
    expect(await providers.mentions.list(ctx(), {} as never)).toEqual(ready(['pozitiv']))
    expect(list).toHaveBeenCalledTimes(3)
  })

  it('o metodă necunoscută listelor e tratată ca scriere: nu se păstrează și golește', async () => {
    const engines = vi.fn(async () => ready([]))
    const nouă = vi.fn(async () => ready('x'))
    const { providers } = setup({ ai: { engines, nouă } })
    await providers.ai.engines(ctx(), {} as never)
    await (providers.ai as unknown as { nouă: () => Promise<unknown> }).nouă()
    await (providers.ai as unknown as { nouă: () => Promise<unknown> }).nouă()
    expect(nouă).toHaveBeenCalledTimes(2)
    await providers.ai.engines(ctx(), {} as never)
    expect(engines).toHaveBeenCalledTimes(2)
  })

  it('ecranele de administrare și de stare a colectării citesc mereu de la server și nu golesc nimic', async () => {
    const statuses = vi.fn(async () => ready([]))
    const engines = vi.fn(async () => ready([]))
    const { providers } = setup({ sources: { statuses }, ai: { engines } })
    await providers.ai.engines(ctx(), {} as never)
    await providers.sources.statuses('b1')
    await providers.sources.statuses('b1')
    expect(statuses).toHaveBeenCalledTimes(2)
    await providers.ai.engines(ctx(), {} as never)
    expect(engines).toHaveBeenCalledTimes(1)
  })

  it('„Reîncearcă” ocolește memoria și păstrează răspunsul nou', async () => {
    let n = 1
    const gaps = vi.fn(async () => ready([n]))
    const { providers } = setup({ competition: { gaps } })
    await providers.competition.gaps(ctx())
    n = 2
    expect(await forcingRefresh(() => providers.competition.gaps(ctx()))).toEqual(ready([2]))
    expect(await providers.competition.gaps(ctx())).toEqual(ready([2]))
    expect(gaps).toHaveBeenCalledTimes(2)
  })

  it('fiecare memorie e separată: alt utilizator pornește de la zero (regula 3)', async () => {
    const list = vi.fn(async () => ready([{ id: 'b1' }]))
    const base = { kind: 'supabase', brands: { list } } as unknown as DataProviders
    const one = withCache(base)
    const other = withCache(base)
    await one.brands.list()
    await one.brands.list()
    expect(list).toHaveBeenCalledTimes(1)
    await other.brands.list()
    expect(list).toHaveBeenCalledTimes(2)
  })

  it('memoria are o limită: cele mai vechi cereri ies', async () => {
    const answer = vi.fn(async (_brand: string, id: string) => ready({ id }))
    const { providers } = setup({ ai: { answer } })
    for (let i = 0; i <= MAX_ENTRIES; i++) await providers.ai.answer('b1', `a${i}`)
    await providers.ai.answer('b1', `a${MAX_ENTRIES}`)
    expect(answer).toHaveBeenCalledTimes(MAX_ENTRIES + 1)
    await providers.ai.answer('b1', 'a0')
    expect(answer).toHaveBeenCalledTimes(MAX_ENTRIES + 2)
  })

  it('nimic nu ajunge în stocarea browserului', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { providers } = setup({ ai: { engines: async () => ready([{ secret: 'cifre' }]) } })
    await providers.ai.engines(ctx(), {} as never)
    expect(setItem).not.toHaveBeenCalled()
    setItem.mockRestore()
  })

  it('furnizorii înveliți se comportă ca cei de bază: `kind`, `this` și metodele înlocuite ulterior', async () => {
    const sources = {
      prefix: 's:',
      async statuses(this: { prefix: string }, id: string) {
        return ready([this.prefix + id])
      },
    }
    const base = Object.freeze({ kind: 'fixtures', sources: Object.freeze(sources) }) as unknown as DataProviders
    const providers = withCache(base)
    expect(providers.kind).toBe('fixtures')
    expect(providers.sources.statuses).toBe(providers.sources.statuses)
    expect(await providers.sources.statuses('b1')).toEqual(ready(['s:b1']))
    expect('statuses' in providers.sources).toBe(true)
  })

  it('fiecare metodă a furnizorilor e clasificată: păstrată, citită mereu de la server sau scriere', () => {
    const fixtures = createFixtureProviders() as unknown as Record<string, unknown>
    const writes: Record<string, string[]> = {}
    for (const [ns, target] of Object.entries(fixtures)) {
      if (target === null || typeof target !== 'object') continue
      const known = new Set([...Object.keys((CACHED_READS as Record<string, object>)[ns] ?? {}), ...Object.keys((LIVE_READS as Record<string, object>)[ns] ?? {})])
      const rest = Object.entries(target)
        .filter(([name, fn]) => typeof fn === 'function' && !known.has(name))
        .map(([name]) => name)
        .sort()
      if (rest.length) writes[ns] = rest
    }
    // O metodă nouă apare aici până când e trecută într-una dintre liste: o citire uitată aici ar goli memoria degeaba.
    expect(writes).toEqual({
      ai: ['setDomainType'],
      assistant: ['addDocument', 'deleteDocument', 'generateInsight', 'savePolicy', 'savePreference', 'setDocumentStatus'],
      clients: ['createClient', 'createSpace', 'renameClient', 'updateSpace'],
      config: expect.arrayContaining(['addBrandTerm', 'createCompetitorSetVersion', 'removeBrandTerm']),
      insights: ['addAction', 'addAnnotation', 'addComment', 'addRecommendation', 'deleteDraft', 'deleteRecommendation', 'removeAnnotation', 'respondToRecommendation', 'saveDraft', 'supersede', 'transition', 'transitionAction'],
      mentions: ['pvFlag', 'review'],
      paid: ['deleteBudget', 'saveBudget'],
      search: ['addIndexUrl', 'removeIndexUrl'],
      sources: expect.arrayContaining(['createConnection', 'createTenantConnection', 'setToken', 'validate']),
      users: expect.arrayContaining(['createAccount', 'invite', 'resetMfa', 'resetPassword', 'setBrandAccess', 'setMembershipActive', 'setRole']),
    })
    // Listele numesc doar metode care există.
    for (const lists of [CACHED_READS, LIVE_READS] as const) {
      for (const [ns, methods] of Object.entries(lists)) {
        for (const name of Object.keys(methods)) expect(typeof (fixtures[ns] as Record<string, unknown>)[name], `${ns}.${name}`).toBe('function')
      }
    }
  })
})
