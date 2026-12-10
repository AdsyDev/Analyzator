import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ScrollToTop } from './ScrollToTop'

const TOP = { top: 0, left: 0, behavior: 'instant' }

function Page({ name, withAnchor = false }: { name: string; withAnchor?: boolean }) {
  const navigate = useNavigate()
  return (
    <div>
      <h1>{name}</h1>
      {withAnchor && <section id="competitors">Competitori</section>}
      <Link to="/a">spre A</Link>
      <Link to="/b">spre B</Link>
      <Link to="/a?period=7d">filtru pe A</Link>
      <Link to="/b#competitors">B la ancoră</Link>
      <Link to="/a#nu-exista">A la o ancoră care lipsește</Link>
      <Link to="/b" replace>
        înlocuiește cu B
      </Link>
      <button onClick={() => navigate(-1)}>înapoi</button>
    </div>
  )
}

function setup(route = '/a') {
  const scrollTo = vi.fn()
  vi.stubGlobal('scrollTo', scrollTo)
  const scrollIntoView = vi.fn()
  Element.prototype.scrollIntoView = scrollIntoView
  render(
    <MemoryRouter initialEntries={[route]}>
      <ScrollToTop />
      <Routes>
        <Route path="/a" element={<Page name="A" />} />
        <Route path="/b" element={<Page name="B" withAnchor />} />
      </Routes>
    </MemoryRouter>,
  )
  return { scrollTo, scrollIntoView, user: userEvent.setup() }
}

describe('ScrollToTop', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('la prima afișare nu mută nimic: poziția e a browserului (reîncărcare, link direct)', () => {
    const { scrollTo, scrollIntoView } = setup('/b#competitors')
    expect(scrollTo).not.toHaveBeenCalled()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('trecerea pe altă pagină din meniu duce sus, o singură dată', async () => {
    const { scrollTo, user } = setup()
    await user.click(screen.getByRole('link', { name: 'spre B' }))
    expect(screen.getByRole('heading', { name: 'B' })).toBeInTheDocument()
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith(TOP)
  })

  it('și o înlocuire a adresei (redirect) duce sus', async () => {
    const { scrollTo, user } = setup()
    await user.click(screen.getByRole('link', { name: 'înlocuiește cu B' }))
    expect(scrollTo).toHaveBeenCalledWith(TOP)
  })

  it('un filtru sau un link spre aceeași pagină nu mută cititorul', async () => {
    const { scrollTo, user } = setup()
    await user.click(screen.getByRole('link', { name: 'filtru pe A' }))
    await user.click(screen.getByRole('link', { name: 'spre A' }))
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('„Înapoi” lasă poziția în seama browserului', async () => {
    const { scrollTo, user } = setup()
    await user.click(screen.getByRole('link', { name: 'spre B' }))
    scrollTo.mockClear()
    await act(async () => {
      await user.click(screen.getByRole('button', { name: 'înapoi' }))
    })
    expect(screen.getByRole('heading', { name: 'A' })).toBeInTheDocument()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('un link cu ancoră duce la secțiunea ei, nu sus; o ancoră care lipsește duce sus', async () => {
    const { scrollTo, scrollIntoView, user } = setup()
    await user.click(screen.getByRole('link', { name: 'B la ancoră' }))
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView.mock.contexts[0]).toBe(document.getElementById('competitors'))
    expect(scrollTo).not.toHaveBeenCalled()
    await user.click(screen.getByRole('link', { name: 'A la o ancoră care lipsește' }))
    expect(scrollTo).toHaveBeenCalledWith(TOP)
  })
})
