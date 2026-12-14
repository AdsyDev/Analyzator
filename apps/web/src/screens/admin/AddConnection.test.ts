import { describe, expect, it } from 'vitest'
import { suggestAccount } from './AddConnection'

describe('contul propus pentru site (doar o propunere)', () => {
  const projects = [
    { id: '1201', name: 'proenzi.ro', detail: 'Proenzi RO' },
    { id: '1202', name: 'www.minimartieni.ro', detail: null },
    { id: '1203', name: 'blog.proenzi.ro', detail: 'Proenzi blog' },
  ]

  it('SE Ranking și SE Visible: proiectul cu exact domeniul site-ului, fără protocol și fără „www.”', () => {
    expect(suggestAccount(projects, 'seranking', 'Proenzi', 'proenzi.ro')?.id).toBe('1201')
    expect(suggestAccount(projects, 'sevisible', 'Minimartieni', 'https://minimartieni.ro/')?.id).toBe('1202')
    // Un subdomeniu e alt proiect: nu se propune în locul domeniului.
    expect(suggestAccount(projects.slice(2), 'seranking', 'Alt nume', 'proenzi.ro')).toBeNull()
  })

  it('fără domeniu sau fără potrivire pe domeniu: după numele site-ului; altfel nimic', () => {
    expect(suggestAccount(projects, 'seranking', 'Proenzi', null)?.id).toBe('1201')
    expect(suggestAccount(projects, 'sevisible', 'Necunoscut', 'altceva.ro')).toBeNull()
  })

  it('Search Console rămâne pe proprietatea domeniului', () => {
    const sites = [{ id: 'https://www.proenzi.ro/', name: 'https://www.proenzi.ro/', detail: 'URL prefix' }, { id: 'sc-domain:proenzi.ro', name: 'sc-domain:proenzi.ro', detail: 'Domain property' }]
    expect(suggestAccount(sites, 'gsc', 'Proenzi', 'proenzi.ro')?.id).toBe('sc-domain:proenzi.ro')
  })
})
