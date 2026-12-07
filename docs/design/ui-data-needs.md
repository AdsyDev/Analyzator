# Seturi de date de care are nevoie interfața (UI-3, UI-4)

Ecranele **AI Visibility**, **SEO și Search**, **Trafic și conversii**, **Paid Media** și **Social** citesc, în afara metricilor din registru, liste și agregate pentru care **nu există încă un contract de server** (`docs/contracts/` are doar `metric-response.md` și `clarity.md`, iar tabelele `ai_answers`, `keywords`, `rank_observations` din spec cap. 25 nu sunt în baza de date). Tipurile din `apps/web/src/contracts/ai.ts`, `search.ts`, `traffic.ts`, `paid.ts` și `social.ts` sunt cerințele UI-ului, nu un contract: se aliniază la cel real când există, la fel cum s-a făcut cu `MetricResponse`.

Interfețele sunt `AiVisibilityProvider` și `SearchProvider` (`contracts/providers.ts`). Providerul `supabase` întoarce `not_connected` cu motiv pentru toate; providerul `fixtures` (doar previzualizare) generează date fictive din `tests/fixtures/ui/ai.json` și `search.json`.

## Reguli pe care contractul de server trebuie să le păstreze

- **Fără formule în UI.** Ratele, numărătorii, clasificările și variațiile vin calculate. Textul răspunsului AI vine **segmentat** de server (text, brand, citare), UI-ul nu detectează branduri.
- **Stări distincte** (spec 2.2). Un răspuns are `outcome`: `recommended`, `mentioned`, `not_mentioned` (valide), `refused`, `error`, `not_collected`. Ultimele trei nu intră în numitorul niciunei rate și nu sunt „brand absent".
- **`null` ≠ 0.** Rank absent e `null` („Fără rank", nu 100); o celulă de matrice fără răspunsuri valide are `value: null`; `key_events: null` înseamnă „maparea GA4 nu e validată".
- **Reproductibilitate** (spec cap. 13, acceptare): `numerator` și `denominator` ale fiecărei celule din matrice, `valid_answers` și `total_answers` ale fiecărui engine permit refacerea ratei din răspunsurile afișate. Fixtures sunt testate pe asta.
- **URL-uri.** Citările au `url: string | null`; UI-ul le validează (`lib/safeUrl.ts`: doar http/https, fără credențiale) înainte de a deveni link, cu `rel="noopener noreferrer"`.
- **Acces.** Toate cererile primesc `brandId` și se verifică pe server (RLS); UI-ul nu face cereri pentru un brand din afara listei permise.

## AI Visibility

| Cerere | Răspuns | Note |
|---|---|---|
| `groups(brandId)` | `string[]` | Opțiunile filtrului „grup" (topicuri); filtru dinamic, cheia `group` din URL. |
| `engines(ctx, filters)` | `AiEngineStat[]` | `mention_rate` (%), `delta_pp`, `valid_answers`, `total_answers`, `status`. Respectă doar filtrul `group`. |
| `trends(ctx, filters)` | `AiEngineTrend[]` | Serie zilnică pe engine; zilele necolectate `null`. Marcajele de schimbare de panel/metodologie (spec) nu sunt încă în contract. |
| `topicMatrix(ctx, filters)` | `AiTopicMatrix` | `entities` (brand + competitorii setului versionat), `topics` (`n`, `coverage` 0-1), `cells[topic][entity]` cu `value`, `numerator`, `denominator`, `status`. |
| `citedSources(ctx, filters)` | `AiCitedSource[]` | `domain`, `kind` (owned / third_party), `count` în răspunsuri valide, `brand_id`. |
| `answers(ctx, filters, page)` | `Page<AiAnswerSummary>` | Întrebare, engine, grup, `collected_at`, `outcome`, `pv_flag`. |
| `answer(brandId, id)` | `AiAnswerDetail` | `segments`, `citations`, `entities_present/recommended`, `collection_note` (de ex. clarificarea rutei „Gemini AI Mode"). Gol pentru `refused`, `error`, `not_collected`. |

Filtrele ecranului: `engine` (`chatgpt`, `gemini`, `perplexity`, `aio`) și `group`, ambele în URL.

## SEO și Search

| Cerere | Răspuns | Note |
|---|---|---|
| `keywords(ctx, {keywordType})` | `SearchKeyword[]` | Lista de mărime de pilot; sortarea și paginarea sunt în UI. `rank_*` și `change_mobile` pot fi `null`; `competitor` cu etichetă și poziție; `shared` pentru URL comun mai multor branduri. |
| `landingPages(ctx)` | `LandingPage[]` | `clicks`, `impressions`, `ctr` (calculat de server), `position`, `key_events` (`null` dacă maparea nu e validată), `shared`. |
| `contentGaps(ctx)` | `ContentGap[]` | Keyword, volum, competitor și poziție. |
| `queries(ctx)` | `SearchQueries` | „Ce caută oamenii” (AM-8). `rows`: primele 50 de interogări după clickuri, cu `clicks`, `impressions`, `ctr` și `position` calculate de server (`brand_search_queries`); `total_queries` spune câte sunt în perioadă. `position` poate fi `null`. |
| `rankDistribution(ctx)` | `RankDistribution` | „Distribuția pozițiilor” (AM-4). `device` și câte o intrare pe săptămână; `counts: null` când săptămâna nu are nicio colectare (lipsă, nu zero). Numărătoarea e în `brand_rank_distribution`. |

Filtrul ecranului: `kw` (`brand`, `nonbrand`), în URL. KPI-urile vin din registru (`gsc_*`, `seomonitor_*`). Graficul de clickuri citește `metrics.trends(ctx, keys, { comparison: true })`: seriile zilnice și, în `comparison_points`, aceleași serii pe perioada de comparație (AM-3).

## Ce lipsește din registrul de metrici

Cheile `ai_mention_rate`, `ai_recommendation_rate`, `ai_owned_citation_rate`, `ai_sov`, `ai_valid_answers` nu sunt în `metric_definitions`. Cardurile KPI ale paginii AI arată „Sursă neconectată", fără definiție inventată, până intră în registru (cu pragurile AI din spec: 50 de răspunsuri, acoperire minimă 80%).

---

# UI-4: Trafic și conversii, Paid Media, Social

Interfețele sunt `TrafficProvider`, `PaidProvider` și `SocialProvider`. Aceleași reguli ca mai sus (fără formule în UI, `null` ≠ 0, acces verificat pe server). În plus, pentru bani: **moneda vine din sursă și se afișează lângă valoare**, fără conversii (spec 2.3). Registrul nu are unitate monetară (`currency`); KPI-urile Paid nu sunt metrici din registru.

## Trafic și conversii

KPI-urile vin din registru (`ga4_sessions`, `ga4_active_users`, `ga4_engaged_sessions`, `ga4_engagement_rate`, `ga4_key_events`). Rata de implicare e în registru din decizia AN și vine calculată de server, din totaluri. Graficul „Sesiuni pe zi” citește `metrics.trends(ctx, keys, { comparison: true })`, ca graficul de clickuri din Căutări și SEO.

| Cerere | Răspuns | Note |
|---|---|---|
| `channels(ctx, device)` | `TrafficChannels` | Pe grup de canale GA4: `sessions`, `share_pct` (cota în totalul filtrat), `change_pct` (relativă, în %), `engagement_rate`, `key_events`. Filtrul `device` (`desktop`, `mobile`, `tablet`) se aplică doar canalelor; KPI-urile rămân pe toate device-urile (UI-ul o spune explicit). |
| `aiReferrals(ctx)` | `AiReferrals` | Surse cu `sessions`, `key_events`, `conversion_rate` (calculată de server; `null` cât timp rata nu are definiție, J-2); `rules_version` și `rules_effective_from` (regulile sunt versionate, spec cap. 16). Construit: `docs/contracts/traffic-quality-budget.md`. |
| `aiReferralWeeks(ctx)` | `AiReferralWeeks` | „Vizite din asistenții AI”, pe săptămâni (AN-6). `weeks` (`week_start`, `week_end`, `collected_days`), `series` (primele trei surse, cu `sessions` și câte o valoare pe săptămână; `null` = săptămână fără colectare, `0` = fără vizite), `other` (restul surselor, adunate; `null` când nu există), `rules_version`. Construit: `brand_ai_referral_weeks`, `docs/contracts/traffic-quality-budget.md`. |
| `clarityDevices(ctx)` | `ClarityDevices` | Defalcarea pe device pentru cele patru metrici `clarity_*`. Coloana „Toate" vine din registru; `clarity_daily` are dimensiunea `device`, dar view-ul de observații o exclude, deci defalcarea cere un view nou. |
| `uxTrend(ctx)` | `UxTrend` | „Evoluția semnelor de frustrare”, pe săptămâni (AP-3…AP-5). `weeks`: `week_start`, `week_end`, `collected_days`, `sessions`, `dead_click_pct`, `rage_click_pct` (ponderi din totalurile săptămânii; `null` = fără valoare confirmată, `0` = zero măsurat). Construit: `brand_ux_trend`, `docs/contracts/clarity.md`. |
| `uxPages(ctx)` | `UxPages` | „Pagini cu cele mai multe semne de frustrare” (AP-7…AP-9). `min_sessions`, `total_pages`, `eligible_pages`, `pages` (în ordinea serverului: `url`, `sessions`, `dead_click_pct`, `rage_click_pct`, `scroll_depth`), `data_as_of`. Pragul, ordinea și limita sunt ale serverului; interfața nu filtrează și nu recalculează. Construit: `brand_ux_pages`. |
| `trackingQuality(ctx)` | `TrackingQuality` | Verificări cu `status` (`ok`, `warning`, `problem`, `unknown`), titlu și notă, plus `checked_at`. Construit: cinci verificări din datele GA4 colectate (J-3). |

Starea sincronizării Clarity (bannerul „Sincronizarea Clarity are probleme") se citește din `SourcesProvider.statuses`, nu dintr-o cerere nouă.

## Paid Media

`summary` e poarta paginii: `not_connected` = niciun import pentru brand; pagina arată „Sursă neconectată" cu acțiunea „Importă CSV" (intrare în cardul Import CSV din pagina site-ului, doar `agency_admin`).

| Cerere | Răspuns | Note |
|---|---|---|
| `summary(ctx, {platform})` | `PaidSummary` | Șapte KPI (`spend`, `impressions`, `clicks`, `ctr`, `cpc`, `conversions`, `cpa`), fiecare cu `definition` (tooltip), `change` (relativă în %, la CTR în p.p.), `status`; moneda, `source_timezone`, `imported_at`, `data_as_of`. CTR, CPC, CPA din totaluri, nu medii de rate; CPA doar pentru campaniile cu conversii (awareness fără). |
| `budget(ctx)` | `PaidBudget` | `approved_budget` (încărcat de agenție), `spent`, zile trecute/planificate, `spend_pct` și `time_pct` calculate de server. UI-ul arată cele două procente fără verdict. |
| `series(ctx, {platform})` | `PaidSeries` | Spend și rezultate separate, cu zile `null` unde nu există import. |
| `rows(ctx, {platform})` | `PaidRow[]` | Câte un rând pe zi, platformă, cont, campanie, cu `attribution_window`. `conversions` și `cpa` sunt `null` unde nu se aplică. |
| `breakdown(ctx, {platform})` | `PaidBreakdown` | „Cheltuială pe platformă” și „Campanii, pe toată perioada” (decizia AR), dintr-o singură cerere. `currency`, `mixed_currency`, `total_spend`, `platforms` (`platform`, `currency`, `spend`, `share_pct`, `campaigns`), `campaigns` în ordinea costului (`platform`, `account`, `campaign_id`, `campaign`, `currency`, `days`, `spend`, `impressions`, `clicks`, `ctr`, `cpc`, `share_pct`), `total_campaigns`. Cu monede diferite, totalul și ponderile sunt `null`. |

Nu sunt în UI (nu au contract): „Observații" (modificări de campanie notate de echipă) și „Creatives proprii" (după lansare; designul cere explicit fără galerie).

## Social propriu

`summary` e poarta paginii, ca la Paid (sursa: Planable).

| Cerere | Răspuns | Note |
|---|---|---|
| `summary(ctx, filters)` | `SocialSummary` | Șase KPI (`posts`, `followers`, `net_growth`, `interactions`, `interactions_per_post`, `reach`) cu `definition`, `status` și `note`. `interactions_per_post` vine din câmpul cu același nume al răspunsului, nu din `kpis` (AQ-1…AQ-4); nota lui spune din câte postări e media. Reach din raportul pe interval (nu se însumează); followers la sfârșit de interval. |
| `posts(ctx, filters)` | `SocialPost[]` | `mature` (fereastra comună de maturizare, 7 zile) decisă de server; `reach` și `interactions` `null` când lipsesc datele de performanță; `permalink` validat în UI. |
| `groups(ctx, filters)` | `SocialGroups` | Pe topic și pe format: `n`, `posts_per_week`, `median_interactions`. Mediana include doar postările mature cu date; perioada de observare e în răspuns. |
| `calendar(ctx, filters)` | `SocialCalendarItem[]` | Publicări observate; postările fără analytics rămân, cu `has_performance: false`. |
| `competitors(ctx)` | `SocialCompetitor[]` | Doar date publice (cadence, followers, interacțiuni pe postare); fără reach privat. |
| `followers(ctx, filters)` | `SocialFollowers` | „Evoluția urmăritorilor” (AQ-6, AQ-7). `weeks` (`week_start`, `week_end`), `series` în ordinea serverului (`platform`, `accounts`, `latest`, `values` cu câte o valoare pe săptămână; `null` = săptămână în care lipsește observația unui cont), `data_as_of`. Fără serii: mesaj, nu grafic gol. |
| `timing(ctx, filters)` | `SocialTiming` | „Când reacționează publicul” (AQ-8…AQ-11). `window` (90 de zile, fixă), `min_posts`, `maturity_days`, `posts`, `outside_posts`, `cells` (`weekday` 1-7, `slot` 0-4, `posts`, `interactions_per_post` sau `null` sub prag). Depinde de brand și de platformă, nu de perioadă. |

Filtrele ecranului în URL: `platform` (`facebook`, `instagram`, `linkedin`) și `format` (`image`, `video`, `carousel`, `story`). La Paid: `platform` (`google_ads`, `meta_ads`).

## Listening și Competiție (UI-5)

### Listening — `MentionsProvider`

| Metodă | Răspuns | Cerință |
|---|---|---|
| `list(ctx, query)` | `Page<Mention>` | Filtre `sentiment` (`positive`, `neutral`, `negative`, `unreviewed`) și `source`. `sentiment: null` + `reviewed_by: null` = nerevizuit; nu se presupune neutru. |
| `sources(brandId)` | `string[]` | Sursele distincte ale brandului, independent de perioadă, pentru filtrul „Sursă". |
| `sentiment(ctx)` | `SentimentDistribution` | `total` = doar mențiunile revizuite; `unreviewed` separat; `shares` în procente calculate de provider (UI-ul nu împarte). |
| `pvPreview` / `pvFlag` | snapshot / marcaj | Starea „marcat" vine din răspunsul `list`, deci persistă la reîncărcare. |
| `pvLog(ctx)` | `PvLogEntry[]` | Doar `agency_admin` (brief cap. 6, spec cap. 28); UI-ul nu apelează metoda pentru alte roluri. Serverul trebuie să refuze oricum. |

KPI-urile `listening_mentions`, `listening_sov`, `listening_negative_share` nu sunt în registru: carduri `not_connected`, fără definiție.

### Competiție — `CompetitionProvider`

| Metodă | Răspuns | Cerință |
|---|---|---|
| `matrix(ctx)` | `CompetitionMatrix` | Entități (brand + competitori validați), grupuri AI / SEO / Social public / Listening, `set_version`, `effective_from`, `data_as_of`. Fiecare celulă are `status`, `coverage` și `reason`; N/A cu motiv, niciodată zero. |
| `gaps(ctx)` | `CompetitionGap[]` | Subiecte AI și căutări SEO în care apare un competitor și brandul lipsește sau e mai slab. |
| `channels(ctx)` | `CompetitionChannels` | „Locul în…”, „Share of voice pe canale”, „Evoluția share of voice în AI” și „Setul de competitori” (decizia AS), dintr-o singură cerere. `entities` (cu `since`), `set_version`, `effective_from`, `set_changed_in_period`, `channels` (`ai`, `search`, `conversations`, `social`: `status`, `reason`, `data_as_of`, `total`, `cells[id]` cu `value`, `share_pct`, `included`, `reason`, și `rank` cu `position` și `of`), `ai_trend` (`collections`, `series`). Locul și cotele vin de la server; `null` = lipsă, nu zero. Contractul: `docs/contracts/competition-channels.md`. |

Filtre Listening în URL: `sentiment`, `source`.

## Sursele unui site și Analize (UI-6, seria 1)

### Surse — `SourcesProvider` (implementare reală, prin sesiunea utilizatorului / RLS)

| Metodă | Citește | Note |
|---|---|---|
| `connections(brandId)` | `source_connections` (coloanele publice) + `provider_api_calls` (ziua UTC curentă) | `calls_today` = suma pe conexiune. Fără `vault_secret_id`. |
| `syncRuns(brandId)` | `sync_runs`, ultimele 50 | `provider` = `sync_runs.source` (poate fi o sursă fără etichetă). `rows` e null cât timp jobul e în coadă. Mesajul de eroare = primul `code`/`message` din `errors`. |
| `statuses(brandId)` | derivat din conexiuni, `sync_runs`, `import_batches` | Vezi regulile de mai jos. |
| `createConnection` | insert în `source_connections` | `tenant_id` se ia din brand. Duplicat (23505) și lipsa dreptului (42501) au mesaje proprii. |
| `setToken`, `validate` | Edge Function `source-credentials` | Tokenul pleacă doar în corpul cererii și nu apare în rezultat. Erorile funcției (`{ error }`) se afișează ca atare. |

Reguli de derivare a stării (clasificare, nu metrică): fără conexiune → `not_connected`; token `invalid` → `error`; ultima sincronizare `failed` → `error` (cu ultimele date reușite păstrate); `partial` → `partial`; reușită → `connected`; conexiune fără nicio sincronizare cu date → `not_connected` (tokenul singur nu înseamnă date). `data_as_of` = `period_end` al ultimei rulări cu date, `imported_at` = `finished_at`. `stale` nu se derivă: **nu există o politică de prospețime aprobată**. Import CSV: `connected` dacă există un `import_batches` cu status `imported`.

`BrandsProvider.list` și `competitorSet` sunt acum reale (`brands`, `competitor_sets` + `competitor_set_members`; versiunea efectivă = cea mai mare `effective_from <= azi`, Europe/Bucharest).

### Analize și acțiuni — `InsightsProvider`

Doar citire. Nu există tabele pentru analize și acțiuni în `supabase/migrations`, deci providerul `supabase` rămâne `not_connected`. Ecranul funcționează pe fixtures în previzualizare. Server: clientul primește doar `published` (RLS); acțiunile vin împreună cu analiza lor.

**Decizia AT (3 dec. 2026).** `InsightsProvider.summary(brandId)` → `InsightsSummary` (`brand_insights_summary`): `as_of`, `window { days, from, to }`, `published`, `actions { open, in_progress, closed, overdue }`. `BrandsProvider.portfolioStatus(ctx, keys)` → `PortfolioStatus` (`brand_portfolio_status`), chemat de Portofoliu o dată pe brand, cu indicatorii din tabel: `status` (`growing`, `watch`, `stable` sau `null`), `up`, `down`, `compared`, `open_actions { value, open, in_progress, overdue }`, `actions[] { id, title, due_date, state, overdue }`. Contract: `docs/contracts/portfolio-status.md`. Cardul „De revizuit” din Social listening citește `unreviewed` și `total` din `MentionsProvider.sentiment`, iar întrebările sugerate din AdSy AI citesc `MetricsProvider.metrics` cu indicatorii de pe cardurile din Imagine de ansamblu: niciuna nu are cerere nouă.

## Administrare → Utilizatori și Configurare (UI-6, seria 2)

### Utilizatori — `UsersProvider` (real, prin sesiunea utilizatorului / RLS)

| Metodă | Tabele | Note |
|---|---|---|
| `people()` | `memberships` (+ `tenants.name`), `brand_access` | RLS: `agency_admin` vede toți membrii tenantului. `name` și `email` sunt **null**: trăiesc doar în `auth.users`, ilizibil din client. UI-ul afișează „Utilizator <id scurt>". |
| `setRole` | `update memberships set role` | Granturile permit `role` și `revoked_at`. Propriul rând e refuzat în provider și dezactivat în UI (nu te poți bloca singur). |
| `setMembershipActive` | `update memberships set revoked_at` | Revocarea nu șterge. |
| `setBrandAccess` | `brand_access` (insert cu `granted_by = utilizatorul curent` sau update `revoked_at`) | Unic pe (tenant, brand, user): un acces revocat se restabilește, nu se reinserează. Persoana trebuie să aibă membership în tenant (FK). |

**Cerințe server rămase:** (1) o sursă citibilă pentru nume și email (view/RPC de profil, pe tenant); (2) o funcție de invitare care creează utilizatorul, membership-ul și accesul într-un singur pas; (3) protecția „ultimul `agency_admin`" în server. Până atunci, „Trimite invitație" spune că nu e disponibilă.

### Configurare — `ConfigProvider`

| Metodă | Tabele | Note |
|---|---|---|
| `competitorVersions(brandId)` | `competitor_sets` + `competitor_set_members` | Citire. Versiunea în vigoare = cea mai mare `effective_from <= azi`. **Scriere disponibilă server-side** (UI încă nelegat): vezi „Versiune nouă” mai jos. |
| `aliases(brandId)` | — | Nu există tabel: `not_connected` cu motiv. |
| `seomonitorMappings()` | `seomonitor_group_mappings` | Doar citire; ultima versiune în vigoare per (campanie, grup). **Depinde de migrația `20261008120000_seomonitor.sql`, încă necomisă în repo la data scrierii.** |

**Versiune nouă a setului de competitori — funcția `create_competitor_set_version`** (migrația `20261009000100_competitor_set_version_fn.sql`; contractul complet și erorile în `docs/security-tests.md`, E4).

```ts
const { data, error } = await supabase.rpc('create_competitor_set_version', {
  p_brand_id: brandId,                 // uuid
  p_effective_from: '2026-11-01',      // ISO, ≥ azi (Europe/Bucharest), unică per brand
  p_note: 'Intră Competitor X',        // text | null, max 1000
  p_members: [{ name: 'Alfa', domain: 'alfa.ro', color: '#A1B2C3' }], // 1–10; domain și color opționale
})
// data: [{ competitor_set_id, version, effective_from, member_count }]
```

- Tranzacție unică: set + membri + audit, sau nimic. Rolul (agency_admin sau strategist cu acces la brand) este verificat în funcție și de RLS; UI-ul poate ascunde formularul pentru ceilalți, dar nu se bazează pe asta.
- `error.message` este în română și se poate afișa direct; `error.code`: `42501` (drept), `22023` (validare, mesaje „Membrul N: …”), `23505` (dată deja folosită).
- Domeniul se stochează normalizat (fără schemă și cale); formularul poate afișa valoarea normalizată din citirea ulterioară.
- Formularul „Versiune nouă” cu previzualizarea diferențelor față de versiunea curentă rămâne un task separat în `apps/web`.
