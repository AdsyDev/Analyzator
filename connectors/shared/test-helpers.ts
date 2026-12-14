// Utilitare doar pentru teste: fetch simulat și o bază în memorie compatibilă cu interfața Db.

import type { FetchLike } from './http-budget.ts'
import type { Db, Row } from './supabase-rest.ts'

export type FakeResponse = { status: number; body?: string; headers?: Record<string, string> } | Error

/** fetch simulat: răspunde din coadă și înregistrează URL-urile apelate. */
export function fakeFetch(responses: FakeResponse[] | ((url: string, callIndex: number) => FakeResponse)) {
  const calls: Array<{ url: string; init?: RequestInit }> = []
  const queue = Array.isArray(responses) ? [...responses] : null
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, init })
    const next = queue ? queue.shift() : (responses as (url: string, i: number) => FakeResponse)(url, calls.length - 1)
    if (!next) throw new Error(`fakeFetch: niciun răspuns pregătit pentru apelul ${calls.length} (${url})`)
    if (next instanceof Error) throw next
    // Un răspuns 204, 205 sau 304 nu are voie să aibă corp: `Response` aruncă dacă primește unul, chiar și gol.
    const bodiless = next.status === 204 || next.status === 205 || next.status === 304
    return new Response(bodiless ? null : (next.body ?? ''), { status: next.status, headers: next.headers })
  }
  return { fetch: fn, calls }
}

export const noSleep = () => {
  const delays: number[] = []
  return { sleep: async (ms: number) => void delays.push(ms), delays }
}

/** Comparațiile PostgREST pe valori text (date ISO, care se compară corect ca text). */
const COMPARE: Record<string, (a: string, b: string) => boolean> = {
  'gte.': (a, b) => a >= b,
  'gt.': (a, b) => a > b,
  'lte.': (a, b) => a <= b,
  'lt.': (a, b) => a < b,
}

/**
 * Interpretează filtrele simple PostgREST folosite de conectori: col=eq.x, col=neq.x, col=in.(a,b), col=gte.x (și gt, lte, lt,
 * pe text). `order`, `limit` și `offset` se ignoră: codul care le folosește trebuie să-și ordoneze singur rezultatul.
 */
function matches(row: Row, query: string): boolean {
  for (const part of query.split('&')) {
    const [col, expr] = part.split('=', 2) as [string, string | undefined]
    if (col === 'select' || col === 'order' || col === 'limit' || col === 'offset' || expr === undefined) continue
    const cmp = Object.keys(COMPARE).find((op) => expr.startsWith(op))
    if (expr.startsWith('eq.')) {
      if (String(row[col]) !== expr.slice(3)) return false
    } else if (expr.startsWith('neq.')) {
      if (String(row[col]) === expr.slice(4)) return false
    } else if (expr.startsWith('in.(')) {
      if (!expr.slice(4, -1).split(',').includes(String(row[col]))) return false
    } else if (expr === 'not.is.null') {
      if (row[col] === null || row[col] === undefined) return false
    } else if (cmp) {
      if (typeof row[col] !== 'string' || !COMPARE[cmp]!(row[col] as string, expr.slice(cmp.length))) return false
    } else {
      throw new Error(`FakeDb: filtru nesuportat ${part}`)
    }
  }
  return true
}

export class FakeDb implements Db {
  readonly tables: Record<string, Row[]>
  readonly rpcs: Record<string, (args: Row) => unknown> = {}
  readonly log: Array<{ op: string; table: string; query?: string; row?: Row }> = []
  #seq = 0

  constructor(tables: Record<string, Row[]> = {}) {
    this.tables = tables
  }

  async select<T extends Row>(table: string, query: string): Promise<T[]> {
    this.log.push({ op: 'select', table, query })
    return (this.tables[table] ?? []).filter((r) => matches(r, query)).map((r) => ({ ...r }) as T)
  }

  async insert<T extends Row>(table: string, row: Row): Promise<T[]> {
    this.log.push({ op: 'insert', table, row })
    const stored = { id: `00000000-0000-4000-8000-${String(++this.#seq).padStart(12, '0')}`, ...row }
    ;(this.tables[table] ??= []).push(stored)
    return [{ ...stored } as unknown as T]
  }

  async update<T extends Row>(table: string, query: string, patch: Row): Promise<T[]> {
    this.log.push({ op: 'update', table, query, row: patch })
    const hit = (this.tables[table] ?? []).filter((r) => matches(r, query))
    for (const r of hit) Object.assign(r, patch)
    return hit.map((r) => ({ ...r }) as T)
  }

  async delete<T extends Row>(table: string, query: string): Promise<T[]> {
    this.log.push({ op: 'delete', table, query })
    const all = this.tables[table] ?? []
    const hit = all.filter((r) => matches(r, query))
    this.tables[table] = all.filter((r) => !hit.includes(r))
    return hit.map((r) => ({ ...r }) as T)
  }

  /** Upsert ca în Postgres: cheie unică pe onConflict; același rând de două ori în același apel → eroare. */
  async upsert<T extends Row>(table: string, rows: Row[], onConflict: string[]): Promise<T[]> {
    this.log.push({ op: 'upsert', table, row: { count: rows.length, onConflict } })
    const stored = (this.tables[table] ??= [])
    const keyOf = (r: Row) => onConflict.map((c) => String(r[c])).join('|')
    const batchKeys = new Set<string>()
    const out: Row[] = []
    for (const row of rows) {
      const key = keyOf(row)
      if (batchKeys.has(key)) throw new Error('ON CONFLICT DO UPDATE command cannot affect row a second time')
      batchKeys.add(key)
      const existing = stored.find((r) => keyOf(r) === key)
      if (existing) {
        Object.assign(existing, row)
        out.push({ ...existing })
      } else {
        const created = { id: ++this.#seq, ...row }
        stored.push(created)
        out.push({ ...created })
      }
    }
    return out as unknown as T[]
  }

  async rpc<T>(fn: string, args: Row): Promise<T> {
    this.log.push({ op: 'rpc', table: fn, row: args })
    const impl = this.rpcs[fn]
    if (!impl) throw new Error(`FakeDb: rpc ${fn} nedefinit`)
    return impl(args) as T
  }
}
