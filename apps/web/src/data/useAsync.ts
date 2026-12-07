import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DependencyList } from 'react'
import { cachedValue, forcingRefresh, hasData, watchCached } from './cache'

export type AsyncState<T> = { status: 'loading' } | { status: 'done'; value: T } | { status: 'failed'; message: string }

const LOADING = { status: 'loading' } as const

/**
 * Încarcă o valoare asincronă. Un răspuns întârziat al unei cereri vechi nu suprascrie cererea
 * curentă (schimbare de brand sau de filtre). `reload` reia cererea (de ex. „Reîncearcă").
 *
 * Rezultatul e legat de cererea care l-a produs: din primul render după schimbarea dependențelor starea e
 * `loading`, deci cifrele brandului sau ale perioadei precedente nu apar nici măcar un cadru sub contextul nou.
 *
 * `reload` reia aceeași cerere. Datele deja afișate rămân pe ecran până vine răspunsul nou (`reloading` e `true` între
 * timp): o listă reîncărcată după o salvare nu e înlocuită de „se încarcă”, deci formularele, mesajele și ferestrele
 * din ea nu se pierd (decizia BO). O eroare, „fără sursă” sau o valoare goală nu sunt date: reluarea lor trece prin
 * `loading`, ca „Reîncearcă” să se vadă. Dacă răspunsul nou e o eroare, eroarea înlocuiește datele.
 *
 * Memoria furnizorilor (`./cache`, decizia BN): dacă răspunsul cererii e deja venit, starea devine `done` înainte de
 * prima desenare (de aceea efectul e de layout), deci întoarcerea pe o pagină nu clipește prin „se încarcă”. Un răspuns
 * diferit, venit în fundal pentru aceeași cerere, înlocuiește valoarea. `reload` cere mereu un răspuns nou.
 */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList): { state: AsyncState<T>; reload: () => void; reloading: boolean } {
  const [settled, setSettled] = useState<{ run: () => Promise<T>; state: AsyncState<T> } | null>(null)
  const [nonce, setNonce] = useState(0)
  const [reloading, setReloading] = useState(false)
  const latest = useRef(0)
  const finished = useRef(0)
  const force = useRef(false)
  const run = useCallback(load, deps)

  // Cererea pornește aici, o singură dată. Dacă răspunsul e deja în memorie, starea e `done` înainte de desenare.
  useLayoutEffect(() => {
    const id = ++latest.current
    const forced = force.current
    force.current = false
    const promise = forced ? forcingRefresh(run) : run()
    const finish = (state: AsyncState<T>) => {
      if (id !== latest.current) return
      finished.current = id
      setSettled({ run, state })
      setReloading(false)
    }
    const done = (value: T) => finish({ status: 'done', value })
    const hit = cachedValue(promise)
    if (hit) done(hit.value)
    else promise.then(done, (e: unknown) => finish({ status: 'failed', message: e instanceof Error ? e.message : 'Eroare necunoscută.' }))
    const unwatch = watchCached(promise, done)
    return () => {
      latest.current++
      unwatch()
    }
  }, [run, nonce])

  // Cererea reluată al cărei răspuns nu a sosit încă: datele deja afișate rămân, orice altceva trece prin „se încarcă”.
  useEffect(() => {
    if (finished.current === latest.current) return
    const shown = settled && settled.run === run ? settled.state : null
    if (shown && shown.status === 'done' && hasData(shown.value)) setReloading(true)
    else setSettled({ run, state: LOADING })
  }, [run, nonce])

  const state: AsyncState<T> = settled && settled.run === run ? settled.state : LOADING
  return {
    state,
    reloading: reloading && state.status === 'done',
    reload: () => {
      force.current = true
      setNonce((n) => n + 1)
    },
  }
}
