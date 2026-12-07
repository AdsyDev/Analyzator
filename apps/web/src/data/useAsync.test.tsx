import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { failed, notConnected, ready, type DataProviders } from '../contracts'
import { FRESH_MS, withCache } from './cache'
import { useAsync } from './useAsync'

function deferred<T>() {
  let resolve!: (v: T) => void
  let reject!: (e: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('useAsync', () => {
  it('loading → done', async () => {
    const { result } = renderHook(() => useAsync(async () => 42, []))
    expect(result.current.state.status).toBe('loading')
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: 42 }))
  })

  it('o respingere devine failed cu mesajul', async () => {
    const { result } = renderHook(() => useAsync(async () => { throw new Error('Cădere.') }, []))
    await waitFor(() => expect(result.current.state).toEqual({ status: 'failed', message: 'Cădere.' }))
  })

  it('un răspuns întârziat al unei cereri vechi nu suprascrie cererea curentă (schimbare de brand)', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    const { result, rerender } = renderHook(({ id }) => useAsync(() => (id === 'a' ? first.promise : second.promise), [id]), { initialProps: { id: 'a' } })
    rerender({ id: 'b' })
    second.resolve('B')
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: 'B' }))
    await act(async () => first.resolve('A'))
    expect(result.current.state).toEqual({ status: 'done', value: 'B' })
  })

  it('la schimbarea dependențelor (brand, perioadă) niciun render nu arată valoarea cererii vechi', async () => {
    // Fiecare render e înregistrat: un singur cadru cu cifrele brandului precedent sub numele celui nou e deja o eroare.
    const seen: Array<{ id: string; state: unknown }> = []
    const { result, rerender } = renderHook(
      ({ id }) => {
        const r = useAsync(async () => id.toUpperCase(), [id])
        seen.push({ id, state: r.state })
        return r
      },
      { initialProps: { id: 'a' } },
    )
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: 'A' }))
    rerender({ id: 'b' })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: 'B' }))
    expect(seen.filter((s) => s.id === 'b').map((s) => s.state)).not.toContainEqual({ status: 'done', value: 'A' })
    expect(seen.find((s) => s.id === 'b')?.state).toEqual({ status: 'loading' })
  })

  it('reload reia cererea', async () => {
    let n = 0
    const { result } = renderHook(() => useAsync(async () => ++n, []))
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: 1 }))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: 2 }))
  })
})

describe('useAsync: reluarea unei cereri (decizia BO)', () => {
  it('datele deja afișate rămân pe ecran până vine răspunsul nou; `reloading` spune că cererea e în curs', async () => {
    const next = deferred<unknown>()
    let calls = 0
    const { result } = renderHook(() => useAsync<unknown>(() => (++calls === 1 ? Promise.resolve(ready(['Ana'])) : next.promise), []))
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: ready(['Ana']) }))
    expect(result.current.reloading).toBe(false)

    const seen: string[] = []
    act(() => result.current.reload())
    seen.push(result.current.state.status)
    await waitFor(() => expect(result.current.reloading).toBe(true))
    seen.push(result.current.state.status)
    expect(result.current.state).toEqual({ status: 'done', value: ready(['Ana']) })

    await act(async () => next.resolve(ready(['Ana', 'Dan'])))
    expect(result.current.state).toEqual({ status: 'done', value: ready(['Ana', 'Dan']) })
    expect(result.current.reloading).toBe(false)
    expect(seen).toEqual(['done', 'done'])
    expect(calls).toBe(2)
  })

  it('dacă răspunsul nou e o eroare, eroarea înlocuiește datele (regula 8)', async () => {
    const next = deferred<unknown>()
    let calls = 0
    const { result } = renderHook(() => useAsync<unknown>(() => (++calls === 1 ? Promise.resolve(ready([1])) : next.promise), []))
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    act(() => result.current.reload())
    await act(async () => next.reject(new Error('Cădere.')))
    expect(result.current.state).toEqual({ status: 'failed', message: 'Cădere.' })
    expect(result.current.reloading).toBe(false)
  })

  it('„Reîncearcă” după o eroare, „fără sursă” sau o respingere trece prin „se încarcă”', async () => {
    for (const first of [() => Promise.resolve(failed('Cădere.')), () => Promise.resolve(notConnected('Fără sursă.')), () => Promise.reject(new Error('Rețea.')), () => Promise.resolve(null)]) {
      const next = deferred<unknown>()
      let calls = 0
      const { result, unmount } = renderHook(() => useAsync<unknown>(() => (++calls === 1 ? first() : next.promise), []))
      await waitFor(() => expect(result.current.state.status).not.toBe('loading'))
      act(() => result.current.reload())
      await waitFor(() => expect(result.current.state.status).toBe('loading'))
      expect(result.current.reloading).toBe(false)
      await act(async () => next.resolve(ready(['ok'])))
      expect(result.current.state).toEqual({ status: 'done', value: ready(['ok']) })
      unmount()
    }
  })

  it('schimbarea site-ului în timpul unei reluări: datele site-ului vechi nu rămân sub cel nou', async () => {
    const slow = deferred<unknown>()
    let calls = 0
    const { result, rerender } = renderHook(({ site }) => useAsync<unknown>(() => (site === 'b' ? new Promise(() => {}) : ++calls === 1 ? Promise.resolve(ready(['A'])) : slow.promise), [site]), { initialProps: { site: 'a' } })
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.reloading).toBe(true))
    rerender({ site: 'b' })
    expect(result.current.state).toEqual({ status: 'loading' })
    expect(result.current.reloading).toBe(false)
    await act(async () => slow.resolve(ready(['A2'])))
    expect(result.current.state).toEqual({ status: 'loading' })
  })
})

describe('useAsync cu memoria furnizorilor (decizia BN)', () => {
  function cachedGaps(answer: () => unknown) {
    const clock = { t: 5_000_000 }
    const gaps = vi.fn(async (site: string) => ready({ site, value: answer() }))
    const providers = withCache({ kind: 'supabase', competition: { gaps } } as unknown as DataProviders, () => clock.t)
    const load = (site: string) => () => (providers.competition.gaps as unknown as (s: string) => Promise<unknown>)(site)
    return { clock, gaps, load }
  }

  it('la întoarcerea pe pagină răspunsul e pe ecran din prima stare vizibilă, fără „se încarcă” și fără cerere nouă', async () => {
    const { gaps, load } = cachedGaps(() => 1)
    const first = renderHook(() => useAsync(load('a'), []))
    await waitFor(() => expect(first.result.current.state.status).toBe('done'))
    first.unmount()

    // `renderHook` întoarce după efectele de layout, adică exact ce se desenează prima dată.
    const again = renderHook(() => useAsync(load('a'), []))
    expect(again.result.current.state).toEqual({ status: 'done', value: ready({ site: 'a', value: 1 }) })
    expect(gaps).toHaveBeenCalledTimes(1)
  })

  it('la schimbarea site-ului, cu ambele răspunsuri în memorie, cifrele site-ului vechi nu apar sub cel nou', async () => {
    const { load } = cachedGaps(() => 1)
    const seen: Array<{ site: string; state: unknown }> = []
    const { result, rerender } = renderHook(
      ({ site }) => {
        const r = useAsync(load(site), [site])
        seen.push({ site, state: r.state })
        return r
      },
      { initialProps: { site: 'a' } },
    )
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    rerender({ site: 'b' })
    await waitFor(() => expect(result.current.state.status).toBe('done'))
    rerender({ site: 'a' })
    expect(result.current.state).toEqual({ status: 'done', value: ready({ site: 'a', value: 1 }) })
    const underA = seen.slice(seen.map((s) => s.site).lastIndexOf('b') + 1)
    expect(underA.map((s) => JSON.stringify(s.state)).filter((t) => t.includes('"site":"b"'))).toEqual([])
  })

  it('un răspuns diferit venit în fundal înlocuiește valoarea de pe ecran', async () => {
    let n = 1
    const { clock, gaps, load } = cachedGaps(() => n)
    const first = renderHook(() => useAsync(load('a'), []))
    await waitFor(() => expect(first.result.current.state.status).toBe('done'))
    first.unmount()

    clock.t += FRESH_MS + 1
    n = 2
    const { result } = renderHook(() => useAsync(load('a'), []))
    expect(result.current.state).toEqual({ status: 'done', value: ready({ site: 'a', value: 1 }) })
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: ready({ site: 'a', value: 2 }) }))
    expect(gaps).toHaveBeenCalledTimes(2)
  })

  it('reload cere mereu un răspuns nou, chiar dacă cel vechi e proaspăt', async () => {
    let n = 1
    const { gaps, load } = cachedGaps(() => n)
    const { result } = renderHook(() => useAsync(load('a'), []))
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: ready({ site: 'a', value: 1 }) }))
    n = 2
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.state).toEqual({ status: 'done', value: ready({ site: 'a', value: 2 }) }))
    expect(gaps).toHaveBeenCalledTimes(2)
  })

  it('o eroare nu rămâne în memorie: la întoarcere cererea se face din nou', async () => {
    const trends = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(new Error('Cădere.')).mockResolvedValue([{ metric_key: 'a' }])
    const providers = withCache({ kind: 'supabase', metrics: { trends } } as unknown as DataProviders)
    const load = () => (providers.metrics.trends as unknown as () => Promise<unknown>)()
    const first = renderHook(() => useAsync(load, []))
    await waitFor(() => expect(first.result.current.state).toEqual({ status: 'failed', message: 'Cădere.' }))
    first.unmount()
    const again = renderHook(() => useAsync(load, []))
    expect(again.result.current.state.status).toBe('loading')
    await waitFor(() => expect(again.result.current.state).toEqual({ status: 'done', value: [{ metric_key: 'a' }] }))
  })
})
