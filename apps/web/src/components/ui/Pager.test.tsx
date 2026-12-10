import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { pageWindow, Pager } from './Pager'

const show = (current: number, pages: number) => pageWindow(current, pages).map((p) => p ?? '…').join(' ')

describe('pageWindow', () => {
  it('până la șapte pagini se văd toate', () => {
    expect(show(1, 1)).toBe('1')
    expect(show(3, 7)).toBe('1 2 3 4 5 6 7')
  })

  it('listele lungi: prima, ultima și vecinele paginii curente, cu „…” doar peste cel puțin două pagini', () => {
    expect(show(1, 54)).toBe('1 2 3 4 5 … 54')
    expect(show(3, 54)).toBe('1 2 3 4 5 … 54')
    expect(show(4, 54)).toBe('1 2 3 4 5 … 54')
    expect(show(5, 54)).toBe('1 … 4 5 6 … 54')
    expect(show(50, 54)).toBe('1 … 49 50 51 … 54')
    expect(show(51, 54)).toBe('1 … 50 51 52 53 54')
    expect(show(54, 54)).toBe('1 … 50 51 52 53 54')
    expect(show(5, 8)).toBe('1 … 4 5 6 7 8')
  })

  it('pagina curentă e mereu în listă, fără dubluri, în ordine', () => {
    for (const pages of [8, 9, 12, 54, 533]) {
      for (let c = 1; c <= pages; c++) {
        const nums = pageWindow(c, pages).filter((p): p is number => p !== null)
        expect(nums).toContain(c)
        expect(nums).toEqual([...new Set(nums)].sort((a, b) => a - b))
        expect([nums[0], nums[nums.length - 1]]).toEqual([1, pages])
        expect(pageWindow(c, pages).length).toBeLessThanOrEqual(7)
      }
    }
  })
})

describe('Pager', () => {
  it('fără `numbers` rămâne „a-b din n”, „Înapoi”, „Înainte”; nimic dacă totul încape pe o pagină', () => {
    const { container, rerender } = render(<Pager current={1} pages={1} pageSize={10} total={7} onPage={() => {}} />)
    expect(container).toBeEmptyDOMElement()
    rerender(<Pager current={2} pages={3} pageSize={10} total={25} onPage={() => {}} />)
    const nav = screen.getByRole('navigation', { name: 'Paginare' })
    expect(nav).toHaveTextContent('11-20 din 25')
    expect(within(nav).getAllByRole('button').map((b) => b.textContent)).toEqual(['Înapoi', 'Înainte'])
  })

  it('cu `numbers`: pagina curentă e marcată, un număr duce direct la pagina lui, capetele se opresc', async () => {
    const onPage = vi.fn()
    render(<Pager label="Paginare mențiuni" numbers current={5} pages={54} pageSize={10} total={532} onPage={onPage} />)
    const nav = screen.getByRole('navigation', { name: 'Paginare mențiuni' })
    expect(nav).toHaveTextContent('41-50 din 532')
    expect(nav).toHaveTextContent('Pagina 5 din 54')
    expect(within(nav).getByRole('button', { name: 'Pagina 5' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('button', { name: 'Pagina 4' })).not.toHaveAttribute('aria-current')
    await userEvent.click(within(nav).getByRole('button', { name: 'Pagina 54' }))
    await userEvent.click(within(nav).getByRole('button', { name: 'Înapoi' }))
    await userEvent.click(within(nav).getByRole('button', { name: 'Înainte' }))
    // Pagina curentă nu se cere din nou.
    await userEvent.click(within(nav).getByRole('button', { name: 'Pagina 5' }))
    expect(onPage.mock.calls.map((c) => c[0])).toEqual([54, 4, 6])
  })

  it('numerele mari se scriu ca în restul aplicației; cât vine o pagină nouă, butoanele nu se pot apăsa', () => {
    render(<Pager numbers busy current={1} pages={320} pageSize={10} total={3200} onPage={() => {}} />)
    const nav = screen.getByRole('navigation')
    expect(nav.textContent?.replace(/\s/g, ' ')).toContain('1-10 din 3.200')
    expect(within(nav).getByRole('button', { name: 'Înainte' })).toBeDisabled()
    expect(within(nav).getByRole('button', { name: 'Pagina 2' })).toBeDisabled()
  })
})
