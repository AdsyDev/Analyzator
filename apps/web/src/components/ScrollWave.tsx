import { useEffect, useRef } from 'react'

const HEIGHT = 12
const WAVES = 9
const DOT = 9
/** Înălțimea liniei la fracțiunea `t` din lățime (0…1). */
const waveY = (t: number) => HEIGHT / 2 + 3.5 * Math.sin(t * Math.PI * 2 * WAVES)
const PATH = Array.from({ length: 201 }, (_, i) => {
  const t = i / 200
  return `${i ? 'L' : 'M'}${(t * 1000).toFixed(1)} ${waveY(t).toFixed(2)}`
}).join(' ')

/** Cât din pagină s-a derulat, între 0 și 1; 0 când pagina încape în ecran. */
export function scrollProgress(scrollY: number, scrollHeight: number, viewportHeight: number): number {
  const max = scrollHeight - viewportHeight
  return max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0
}

/**
 * Linia ondulată de sub bara de sus, aceeași ca pe site-ul de prezentare: un punct se mișcă pe ea după cât s-a derulat
 * pagina (design.md, Mișcare). E decor: `aria-hidden`, fără informație care să lipsească fără ea.
 */
export function ScrollWave() {
  const dot = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let frame = 0
    const place = () => {
      frame = 0
      const el = dot.current
      if (!el) return
      const t = scrollProgress(window.scrollY, document.documentElement.scrollHeight, window.innerHeight)
      // Punctul rămâne întreg în ecran la ambele capete (raza lui e 4,5 px).
      el.style.left = `calc(${DOT / 2}px + ${t} * (100% - ${DOT}px))`
      el.style.top = `${waveY(t)}px`
    }
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(place)
    }
    place()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      if (frame) window.cancelAnimationFrame(frame)
    }
  }, [])

  return (
    <div aria-hidden="true" data-testid="scroll-wave" className="relative h-3 overflow-hidden">
      <svg viewBox={`0 0 1000 ${HEIGHT}`} preserveAspectRatio="none" className="block h-3 w-full">
        <path d={PATH} fill="none" stroke="var(--border)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <span ref={dot} className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent" style={{ left: DOT / 2, top: HEIGHT / 2, width: DOT, height: DOT }} />
    </div>
  )
}
