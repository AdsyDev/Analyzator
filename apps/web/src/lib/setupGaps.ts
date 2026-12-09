import type { SetupGap, SetupGaps } from '../contracts'
import { formatInteger } from './format'

/**
 * Lista „De configurat” în cuvinte simple (decizia BV). Regula care a produs fiecare element e pe server
 * (`brand_setup_gaps`); aici e doar formularea: ce lipsește, ce efect are și ce e de făcut.
 */
export interface SetupGapText {
  id: string
  /** Zona din aplicație pe care o afectează, pentru eticheta rândului. */
  area: 'Competitori' | 'Trafic pe site'
  title: string
  text: string
}

const NETWORKS: Record<string, string> = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', linkedin: 'LinkedIn', youtube: 'YouTube', twitter: 'X', x: 'X', threads: 'Threads', pinterest: 'Pinterest' }
const network = (p: string | null) => (p === null ? null : (NETWORKS[p.toLowerCase()] ?? p))
const quoted = (xs: string[]) => xs.map((x) => `„${x.trim()}”`).join(', ')
/** „1 zi”, „7 zile”, „27 de zile”: de la 20 în sus, numărul cere „de”. */
const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${formatInteger(n)} ${n % 100 === 0 || n % 100 >= 20 ? 'de ' : ''}${many}`)

/** Numele unui profil urmărit: numele afișat și handle-ul, cu rețeaua când o știm. */
function profileName(g: Extract<SetupGap, { code: 'tracker_unmatched' }>): string {
  const name = g.display_name?.trim() || null
  const handle = g.label?.trim() ? `@${g.label.trim().replace(/^@/, '')}` : null
  const base = name && handle ? `${name} (${handle})` : (name ?? handle ?? '')
  const net = network(g.platform)
  return net ? `${base}, ${net}` : base
}

export function setupGapText(gap: SetupGap, gaps: SetupGaps, index: number): SetupGapText {
  return { area: gap.code === 'no_key_events' ? 'Trafic pe site' : 'Competitori', ...wording(gap, gaps, index) }
}

function wording(gap: SetupGap, gaps: SetupGaps, index: number): Omit<SetupGapText, 'area'> {
  switch (gap.code) {
    case 'no_competitor_set': {
      const tracked = [gap.tracked_keywords > 0 ? count(gap.tracked_keywords, 'cuvânt', 'cuvinte') : null, gap.tracked_profiles > 0 ? count(gap.tracked_profiles, 'profil social', 'profiluri sociale') : null].filter((x): x is string => x !== null)
      return {
        id: gap.code,
        title: 'Brandul nu are un set de competitori',
        text: tracked.length
          ? `Se urmăresc deja ${tracked.join(' și ')} ale competitorilor, dar fără set datele lor nu apar în Competiție. Definește setul de competitori.`
          : 'Pagina Competiție nu are ce arăta până când definești setul de competitori.',
      }
    }
    case 'competitor_tracking_missing':
      return gap.dimension === 'listening'
        ? { id: `${gap.code}:listening`, title: 'Mențiunile competitorilor nu sunt urmărite', text: 'Niciun cuvânt de tip „competitor” nu e urmărit în Planable Listening. În Competiție, mențiunile competitorilor rămân fără date.' }
        : { id: `${gap.code}:social`, title: 'Profilurile sociale ale competitorilor nu sunt urmărite', text: 'Niciun profil nu e urmărit în Planable Competitors. În Competiție, social media a competitorilor rămâne fără date.' }
    case 'tracker_unmatched':
      return gap.dimension === 'listening'
        ? {
            id: `${gap.code}:listening:${index}`,
            title: `Cuvântul „${(gap.label ?? '').trim()}” nu e legat de niciun competitor`,
            text: 'Mențiunile lui se colectează, dar nu apar în Competiție. Adaugă-l la competitorul potrivit într-o versiune nouă a setului sau scoate-l din urmărire.',
          }
        : {
            id: `${gap.code}:social:${index}`,
            title: `Profilul „${profileName(gap)}” nu e legat de niciun competitor`,
            text: 'Datele lui se colectează, dar nu apar în Competiție. Adaugă-l la competitorul potrivit într-o versiune nouă a setului sau scoate-l din urmărire.',
          }
    case 'competitor_untracked': {
      const who = `${gap.member.label} ${gap.member.name}`.trim()
      const looked = gap.looked_for.length ? ` S-a căutat: ${quoted(gap.looked_for)}.` : ''
      return gap.dimension === 'listening'
        ? {
            id: `${gap.code}:listening:${gap.member.label}`,
            title: `${who}: niciun cuvânt urmărit`,
            text: `În Competiție, mențiunile lui apar ca N/A.${looked} Urmărește în Planable Listening un cuvânt de tip „competitor” cu acest text sau trece în set cuvântul urmărit deja.`,
          }
        : {
            id: `${gap.code}:social:${gap.member.label}`,
            title: `${who}: niciun profil social urmărit`,
            text: `În Competiție, social media apare ca N/A.${looked} Urmărește profilul în Planable Competitors sau trece în set profilul urmărit deja.`,
          }
    }
    case 'competitor_no_domain':
      return {
        id: `${gap.code}:${gap.member.label}`,
        title: `${`${gap.member.label} ${gap.member.name}`.trim()}: fără domeniu în set`,
        text: 'Fără domeniu, competitorul nu poate fi găsit în răspunsurile AI: în Competiție, vizibilitatea lui în AI apare ca N/A, iar poziția competitivă a brandului se calculează fără el. Adaugă domeniul site-ului său într-o versiune nouă a setului.',
      }
    case 'no_key_events':
      return {
        id: gap.code,
        title: 'GA4 nu trimite evenimente cheie',
        text: `În ultimele ${count(gaps.window.days, 'zi', 'zile')}, site-ul are sesiuni în ${count(gap.sessions_days, 'zi', 'zile')} și niciun eveniment cheie. Conversiile și ratele lor rămân fără date până când marchezi evenimentele cheie în GA4.`,
      }
  }
}

/** Elementele care se rezolvă din setul de competitori: pentru ele ecranul arată legătura spre „Competitori”. */
export const needsCompetitorSet = (gaps: SetupGaps) => gaps.items.some((i) => i.code !== 'no_key_events')
