import type { AiEngine, AnswerOutcome } from '../contracts'
import type { ChipTone } from '../components/ui/Chip'

/**
 * Ritmul măsurării AI (săptămânal la furnizor; decizia D-15). Colectarea rulează zilnic de la decizia BK, dar seriile
 * au valoare doar în ziua măsurării.
 */
export const AI_CADENCE_DAYS = 7

export const AI_ENGINE_LABELS: Record<AiEngine, string> = {
  chatgpt: 'ChatGPT',
  gemini: 'Gemini',
  perplexity: 'Perplexity',
  aio: 'AI Overviews',
}

/**
 * Starea unui răspuns, în română. Refuzul, eroarea și necolectatul sunt etichete proprii: nu se confundă cu
 * „brandul nu e menționat" (spec 2.2). La calcul, ca în registru (`ai_mention_rate`): refuzul e un răspuns valid și
 * intră la numitor; eroarea și necolectatul nu intră (decizia BT).
 */
export const OUTCOME_LABELS: Record<AnswerOutcome, { label: string; tone: ChipTone; explanation: string }> = {
  recommended: { label: 'Recomandat', tone: 'pos', explanation: 'Brandul e recomandat explicit în răspuns.' },
  mentioned: { label: 'Menționat', tone: 'accent', explanation: 'Brandul e menționat în răspuns.' },
  not_mentioned: { label: 'Nemenționat', tone: 'neutral', explanation: 'Răspunsul valid nu menționează brandul.' },
  refused: { label: 'Refuzat', tone: 'warn', explanation: 'Motorul a refuzat să răspundă. Îl arătăm separat de „Nemenționat”, dar e un răspuns valid: intră la numitorul mention rate și scade rata.' },
  error: { label: 'Eroare de colectare', tone: 'neg', explanation: 'Colectarea a eșuat. Nu avem un răspuns, deci nu putem spune dacă brandul apare; nu intră în mention rate.' },
  not_collected: { label: 'Necolectat', tone: 'neutral', explanation: 'Întrebarea nu a fost colectată pentru acest engine în perioada aleasă. Nu intră în mention rate.' },
}
