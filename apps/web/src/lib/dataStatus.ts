import type { AiEngine, DataChannel, DataChannelKey, DataChannelState, DataIssue, DataStatus, SourceProviderId } from '../contracts'
import type { ChipTone } from '../components/ui/Chip'
import { AI_ENGINE_LABELS } from './ai'
import { formatDate, formatDateTime } from './format'
import { runReason } from './runReason'
import { COLLECTION_SCHEDULE, NOT_YET_SCHEDULED } from './schedule'
import { channelName } from './sources'

/**
 * Cuvintele ecranului „Starea datelor” (decizia AY). Aici nu se calculează nimic: stările, acoperirea și problemele vin de la
 * `brand_data_status`; fișierul le dă nume și le pune în propoziții.
 */

/** Platforma, la canalul „Publicitate”, care are câte un rând pe platformă. Sunt platforme măsurate, nu instrumente de colectare. */
const PLATFORM: Partial<Record<DataChannelKey, string>> = { google_ads: 'Google Ads', meta_ads: 'Meta Ads', tiktok_ads: 'TikTok Ads' }

/** Numele canalului, din același dicționar ca restul aplicației (`channelName`). */
export function dataChannelName(c: Pick<DataChannel, 'key' | 'source'>): string {
  return channelName(c.source, c.key === 'ai' ? 'ai_' : undefined) ?? c.key
}
export const dataChannelPlatform = (key: DataChannelKey): string | null => PLATFORM[key] ?? null
/** Numele întreg, pentru propoziții: „Publicitate (Meta Ads)”. */
export function dataChannelLabel(c: Pick<DataChannel, 'key' | 'source'>): string {
  const platform = dataChannelPlatform(c.key)
  return platform ? `${dataChannelName(c)} (${platform})` : dataChannelName(c)
}

export const DATA_STATE: Record<DataChannelState, { label: string; tone: ChipTone; help: string }> = {
  current: { label: 'La zi', tone: 'pos', help: 'Datele au sosit în fereastra normală a canalului.' },
  delayed: { label: 'Întârziată', tone: 'warn', help: 'Ultima zi cu date e mai veche decât toleranța canalului.' },
  failing: { label: 'Nu răspunde', tone: 'neg', help: 'Cheia de acces a fost refuzată sau ultimele două colectări au eșuat.' },
  no_data: { label: 'Fără date', tone: 'neutral', help: 'Canalul e conectat, dar nu a adus încă nicio zi cu date.' },
  not_connected: { label: 'Neconectată', tone: 'neutral', help: 'Canalul nu are o sursă conectată pentru acest brand.' },
}

/** Ecranele pe care le alimentează fiecare canal (segmentele din meniu), în ordinea din machetă. */
export const DATA_CHANNEL_FEEDS: Record<DataChannelKey, readonly string[]> = {
  ai: ['ai', 'competition', 'overview'],
  rank: ['seo', 'competition'],
  gsc: ['seo', 'indexing'],
  ga4: ['traffic'],
  clarity: ['ux'],
  social: ['social'],
  mentions: ['listening', 'competition'],
  google_ads: ['paid'],
  meta_ads: ['paid'],
  tiktok_ads: ['paid'],
}

/** Cheia de program a sursei (`lib/schedule`): cele două seturi de date din social și mențiuni au aceeași colectare. */
const SCHEDULE_OF: Record<string, SourceProviderId> = { planable_analytics: 'planable', planable_listening: 'planable' }
const WEEKDAY = ['duminica', 'lunea', 'marțea', 'miercurea', 'joia', 'vinerea', 'sâmbăta']

/**
 * Frecvența configurată a colectării. Un canal alimentat ultima dată dintr-un fișier nu are program: „La încărcare”.
 * Răspunsurile AI se colectează zilnic, dar pagina lor și acoperirea canalului se măsoară pe săptămâni: frecvența o
 * spune, ca „Zilnic” să nu promită date noi în fiecare zi (decizia BK-3; păstrată la SE Visible, decizia CF-24, până
 * se confirmă pe un cont real cât de des verifică proiectul).
 */
export function dataChannelFrequency(c: Pick<DataChannel, 'source' | 'last_import_method'> & { key?: DataChannel['key'] }): string {
  if (c.last_import_method === 'csv') return 'La încărcare'
  const s = COLLECTION_SCHEDULE[SCHEDULE_OF[c.source] ?? (c.source as SourceProviderId)]
  if (!s) return (NOT_YET_SCHEDULED as readonly string[]).includes(c.source) ? 'Încă neprogramată' : 'La încărcare'
  if (s.kind === 'weekly') return `Săptămânal, ${WEEKDAY[s.weekday]}`
  return c.key === 'ai' ? 'Zilnic (măsurare săptămânală)' : 'Zilnic'
}

const PERCENT = new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 })
/** Procentul acoperirii, rotunjit la întreg, cu spațiu fin înainte de semn. `null` rămâne `null`. */
export const formatShare = (share: number | null): string | null => (share === null ? null : `${PERCENT.format(share * 100)} %`)

/** „18 din 28 de zile”, „2 din 4 săptămâni”: din ce e făcut procentul. */
export function coverageDetail(c: Pick<DataChannel, 'coverage_unit' | 'covered' | 'expected'>): string | null {
  if (c.coverage_unit === null || c.covered === null || c.expected === null) return null
  return c.coverage_unit === 'week' ? `${c.covered} din ${c.expected} săptămâni cu măsurare` : `${c.covered} din ${c.expected} de zile cu date`
}

/** De ce a fost parțială sau a eșuat ultima colectare, în cuvintele din pagina site-ului; `null` dacă a reușit. */
export function lastRunNote(c: DataChannel): string | null {
  if (c.last_run_status !== 'partial' && c.last_run_status !== 'failed') return null
  const head = c.last_run_status === 'failed' ? 'Ultima colectare a eșuat' : 'Ultima colectare a adus date parțiale'
  const reason = runReason(c.last_run_status, c.last_run_errors, c.last_run_coverage, c.source)
  return reason ? `${head}: ${reason}.` : `${head}.`
}

const REASON: Record<string, string> = {
  no_connection: 'fără conexiune',
  credential_missing: 'cheia de acces lipsește',
  credential_invalid: 'cheia de acces a fost refuzată',
  no_import: 'niciun import încă',
}
/** Motivul pentru care un canal e neconectat, pe scurt; un cod necunoscut nu se traduce prin ghicit. */
export const disconnectedReason = (code: string | null): string | null => (code ? (REASON[code] ?? null) : null)

/** Cheile platformelor AI din baza de date, pe numele lor din aplicație. */
const ENGINE: Record<string, AiEngine> = { openai: 'chatgpt', gemini: 'gemini', perplexity: 'perplexity', google_ai_overview: 'aio' }
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} și ${xs[xs.length - 1]}`)

export type IssueKind = 'failing' | 'watch' | 'setup'
export const ISSUE_KIND: Record<IssueKind, { label: string; tone: ChipTone }> = {
  failing: { label: 'Nu răspunde', tone: 'neg' },
  watch: { label: 'De urmărit', tone: 'warn' },
  setup: { label: 'De configurat', tone: 'neutral' },
}

export interface IssueText {
  id: string
  kind: IssueKind
  title: string
  text: string
}

/** O problemă deschisă, în cuvinte simple. Regula care a produs-o e pe server; aici e doar formularea. */
export function issueText(issue: DataIssue, status: DataStatus): IssueText {
  if (issue.code === 'not_connected') {
    const names = issue.items.map((i) => {
      const c = status.channels.find((x) => x.key === i.key)
      return c ? dataChannelLabel(c) : i.key
    })
    return {
      id: 'not_connected',
      kind: 'setup',
      title: names.length === 1 ? `${names[0]}: canal neconectat` : `${names.length} canale nu sunt conectate`,
      text: names.length === 1 ? 'Ecranele care depind de el nu au date.' : `${list(names)}. Ecranele care depind de ele nu au date.`,
    }
  }
  const channel = status.channels.find((c) => c.key === issue.key)
  const name = channel ? dataChannelLabel(channel) : issue.key
  const id = `${issue.code}:${issue.key}`
  switch (issue.code) {
    case 'failing': {
      const cause = issue.cause === 'credential_invalid' ? 'Cheia de acces a fost refuzată de furnizor.' : `Ultimele ${issue.failures} colectări au eșuat.`
      const since = issue.data_as_of ? ` Datele de după ${formatDate(issue.data_as_of)} nu sunt încă în aplicație.` : ' Nu există încă date pe acest canal.'
      return { id, kind: 'failing', title: `${name}: colectarea nu răspunde`, text: cause + since }
    }
    case 'delayed': {
      const grace = issue.grace_days === null ? '' : `, de ${issue.grace_days} ${issue.grace_days === 1 ? 'zi' : 'zile'}`
      if (issue.key === 'mentions') {
        return { id, kind: 'watch', title: issue.last_import_at ? `${name}: ultimul import pe ${formatDateTime(issue.last_import_at)}` : `${name}: import întârziat`, text: `Ultimul import e mai vechi decât toleranța canalului${grace}.` }
      }
      return { id, kind: 'watch', title: issue.data_as_of ? `${name}: date până la ${formatDate(issue.data_as_of)}` : `${name}: date întârziate`, text: `Ultima zi cu date e mai veche decât toleranța canalului${grace}.` }
    }
    case 'last_run_failed':
      return { id, kind: 'watch', title: `${name}: ultima colectare a eșuat`, text: `${issue.data_as_of ? `Afișăm datele de până la ${formatDate(issue.data_as_of)}. ` : ''}La al doilea eșec la rând, canalul apare ca „Nu răspunde”.` }
    case 'last_run_partial': {
      // Titlul spune deja ce s-a întâmplat; textul dă doar motivul, ca să nu se repete.
      const reason = channel ? runReason('partial', channel.last_run_errors, channel.last_run_coverage, channel.source) : null
      return { id, kind: 'watch', title: `${name}: ultima colectare a adus date parțiale`, text: reason ? `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.` : 'O parte din date lipsește din ultima colectare.' }
    }
    case 'no_data':
      return { id, kind: 'watch', title: `${name}: conectat, fără date încă`, text: 'Sursa e conectată, dar nu a adus nicio zi cu date. Nu afișăm zero în locul lor.' }
    case 'ai_engines_missing': {
      const names = issue.engines.map((e) => (ENGINE[e] ? AI_ENGINE_LABELS[ENGINE[e]] : e))
      return {
        id,
        kind: 'setup',
        title: names.length === 1 ? 'O platformă AI nu este colectată' : `${names.length} platforme AI nu sunt colectate`,
        text: `${list(names)}: niciun răspuns valid în ultimele ${status.window.days} de zile.`,
      }
    }
  }
}
