import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { onAskUsageConsent, readUsageChoice, saveUsageChoice, trackPage, usageMeasured, type UsageChoice } from '../lib/usage'
import { Button } from './ui/Button'

/** Acordul pentru statisticile de utilizare și pornirea lor (decizia CL). În afara aplicației publicate nu apare. */
export function UsageConsent() {
  const { pathname } = useLocation()
  const measured = usageMeasured()
  const [choice, setChoice] = useState(() => (measured ? readUsageChoice() : null))
  const [asked, setAsked] = useState(false)
  const box = useRef<HTMLElement>(null)

  useEffect(() => onAskUsageConsent(() => setAsked(true)), [])
  useEffect(() => {
    if (asked) box.current?.querySelector('button')?.focus()
  }, [asked])
  useEffect(() => {
    if (measured && choice === 'da') trackPage(pathname)
  }, [measured, choice, pathname])

  if (!measured || (choice !== null && !asked)) return null

  function choose(next: UsageChoice) {
    saveUsageChoice(next)
    setChoice(next)
    setAsked(false)
  }

  return (
    <section ref={box} aria-label="Cookie-uri" className="fixed inset-x-4 bottom-4 z-[65] max-w-[520px] rounded-xl border border-border bg-surface p-5 text-[14px] leading-normal text-text shadow-drawer print:hidden">
      <p>Folosim un serviciu Google de statistici ca să vedem ce pagini din aplicație se folosesc. Nu îi trimitem datele brandului tău. Cookie-urile lui se pun doar dacă ești de acord.</p>
      <div className="mt-4 flex gap-2">
        <Button onClick={() => choose('nu')}>Refuz</Button>
        <Button onClick={() => choose('da')}>Accept</Button>
      </div>
    </section>
  )
}
