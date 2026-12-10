import { useEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'

/**
 * La trecerea pe altă pagină, conținutul începe de sus. Fără asta, pagina nouă rămâne la poziția de derulare a celei
 * vechi (aplicația e o singură pagină de browser, iar fereastra nu se mută singură).
 *
 * - Contează doar schimbarea adresei paginii (`pathname`): un filtru sau o perioadă schimbă doar parametrii și lasă
 *   cititorul unde era.
 * - „Înapoi” și „Înainte” (`POP`) rămân ale browserului, care reface poziția de dinainte.
 * - O ancoră (`#secțiune`) duce la elementul ei, dacă e deja pe pagină; altfel, sus.
 */
export function ScrollToTop() {
  const { pathname, hash } = useLocation()
  const type = useNavigationType()
  const previous = useRef(pathname)

  useEffect(() => {
    if (previous.current === pathname) return
    previous.current = pathname
    if (type === 'POP') return
    const target = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null
    if (target) target.scrollIntoView?.({ block: 'start' })
    else window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname, hash, type])

  return null
}
