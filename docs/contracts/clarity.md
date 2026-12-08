# Contract Clarity (Data Export API)

Endpoint: `GET https://www.clarity.ms/export-data/api/v1/project-live-insights`
Autentificare: `Authorization: Bearer {token}` (un token per proiect, doar server-side).

## Configurare

- O conexiune per brand în `source_connections`: `provider = 'clarity'`, `tenant_id`, `brand_id`, `external_account_id` = ID-ul proiectului Clarity, `status`.
- Tokenul e în **Supabase Vault** (secret `source_connection:<id>`). Se setează din pagina site-ului → cardul Microsoft Clarity, sau cu `npm run set-source-token`. Ambele trec prin Edge Function `source-credentials`. Frontend-ul vede doar `credential_status` (`missing` / `unverified` / `valid` / `invalid`).
- Worker-ul citește conexiunile active cu service role. Le sare pe cele `missing` sau `invalid` și citește tokenul cu `get_source_token` doar după verificarea bugetului.
- Proba (`npm run probe:clarity`) citește în continuare `CLARITY_PROJECTS` din `.env.local`, până există UI-ul.

## Stocare: `clarity_daily`

- **Ziua stocată (`date`) = ziua anterioară rulării, în Europe/Bucharest.** Exemplu: o rulare la 22:05 UTC pe 7 oct (01:05 pe 8 oct la București) scrie `date = 2026-10-07`.
- **Fereastra reală a datelor = cele 24 de ore care se încheie la `collected_at`**, în UTC (`numOfDays=1`; `window_days` × 24 h în general). Ziua stocată e o aproximare a zilei calendaristice: cu rularea programată la 22:05 UTC, fereastra acoperă 01:05–01:05 ora României vara (decalaj de o oră) și 00:05–00:05 iarna. La 25 octombrie (zi de 25 de ore), o oră din ziua calendaristică nu e acoperită.
- `window_days` = 2 sau 3 marchează un agregat de recuperare (`numOfDays` 2–3), nu o zi reală. View-ul de observații îl exclude.
- Cheie unică: `(tenant_id, brand_id, date, dimension, dimension_value)`; upsert idempotent (`on_conflict`). O a doua rulare în aceeași zi suprascrie rândurile cu fereastra ei de 24 h: cu același payload, aceleași valori și niciun duplicat. Rândurile unei dimensiuni care lipsesc din a doua rulare rămân din prima.
- Dimensiuni: `all` (fără `dimension1`), `device` (`Device`), `source` (`Source`), `page` (`URL`). `dimension_value` = valoarea cheii cu numele dimensiunii; valoare lipsă → `(unknown)` (notă în log); valoare repetată în același bloc → se păstrează primul rând, fără adunare.
- Proveniență pe fiecare rând: `source_id` (conexiunea), `sync_run_id`, `collected_at`, `collection_method = 'api'`, `payload_hash` (SHA-256 al corpului brut), `window_days`, `schema_version = 'docs-2025-12-05'`.
- RLS: citire pentru oricine are acces la brand (inclusiv client); scriere doar de worker (service role), cu verificarea tenantului înainte și după upsert.
- **O metrică absentă din payload rămâne NULL, nu 0.**

### Maparea câmpurilor (parser: `connectors/clarity/parse.ts`, Zod)

| metricName | Câmp | Coloană | Sursa mapării |
|---|---|---|---|
| `Traffic` | `totalSessionCount` (string) | `sessions` | documentație (exemplu) |
| `Traffic` | `totalBotSessionCount` (string) | `bot_sessions` | documentație (exemplu) |
| `Traffic` | `distantUserCount` (string) | `distinct_users` | documentație (exemplu) |
| `Traffic` | `PagesPerSessionPercentage` (număr, de forma 1.0931) | `pages_per_session` | documentație (exemplu) |
| `Scroll Depth`, `Engagement Time`, `Dead Click Count`, `Rage Click Count`, `Quickback Click`, `Excessive Scroll`, `Script Error Count`, `Error Click Count` | **nedocumentate**; pe payload real (12 oct 2026) numele vin fără spații (`ScrollDepth`, `RageClickCount`…). `ScrollDepth` → `averageScrollDepth`; `EngagementTime` → `totalTime`, `activeTime`; blocurile de clicks/erori → `sessionsCount`, `sessionsWithMetricPercentage`, `sessionsWithoutMetricPercentage`, `pagesViews`, `subTotal` | `scroll_depth` ← `averageScrollDepth` (mapat). `dead_click_count`, `rage_click_count`, `quickback_click`, `excessive_scroll`, `script_error_count`, `error_click_count` ← `sessionsCount` **doar cu dovada din același payload** (D-24). `engagement_time` rămâne NULL | **D-24:** pe fiecare rând, `sessionsCount / totalSessionCount (Traffic) × 100` trebuie să fie la cel mult 0,5 pp de `sessionsWithMetricPercentage`; atunci `sessionsCount` = sesiunile cu metrica și se scrie nemodificat. Altfel NULL, cu nota `behavior_count_is_total` (egal cu totalul), `behavior_inconsistent` sau `behavior_unverified` (lipsește un termen); pe „all” nota are cele trei valori. Nimic nu se calculează din procent. `totalTime` / `activeTime` nu au registru: rămân nemapate |
| `Popular Pages`, `Browser`, `Device`, `OS`, `Country/Region`, `Page Title`, `Referrer URL` | — | — | blocuri de defalcare, ignorate explicit (notă în log) |

Parserul e tolerant: câmpurile și blocurile necunoscute nu opresc parsarea. Ele se loghează (`console.warn` și `sync_runs.errors`, coduri `parser_unknown_field`, `parser_unconfirmed_field`, `parser_unknown_block`, `parser_unknown_block_key`) fără să schimbe statusul run-ului. După prima rulare reală, notele `parser_unconfirmed_field` dau numele exacte ale câmpurilor: se completează `FIELD_MAP`, apoi contractul și registrul (definițiile Clarity ies din `draft`). O formă de bază invalidă (nu e listă de `{ metricName, information[] }`) pierde dimensiunea respectivă (`invalid_payload`), fără să scrie nimic.

### Observații pentru metrics.compute

View-ul `public.clarity_metric_observations` (`security_invoker`, RLS din `clarity_daily`) transformă rândurile `dimension = 'all'` și `window_days = 1` în observații pentru definițiile draft din registru:

| metric_key | value | weight |
|---|---|---|
| `clarity_rage_click_sessions` | `rage_click_count` | — |
| `clarity_dead_click_sessions` | `dead_click_count` | — |
| `clarity_quickback_sessions` | `quickback_click` | — |
| `clarity_scroll_depth` | `scroll_depth` | `sessions` |

Cât timp coloanele sunt NULL, `metrics.compute` întoarce `unavailable` (`no_confirmed_data`, plus `definition_draft`), nu 0. Zilele confirmate = zilele cu `value` nenul.

### Rulare programată

`.github/workflows/clarity-daily.yml`: zilnic la 22:05 UTC, **dezactivat** până la `CONNECTOR_CLARITY_ENABLED = true` (GitHub Variables). `workflow_dispatch` e activ oricând. Vezi `docs/runbook.md`.

## Bugetul zilnic

- 10 apeluri per proiect (token) pe zi, contorizate în `provider_api_calls` pentru colectare **și** pentru „Testează conexiunea".
- **Ziua de buget e UTC.** Momentul la care Clarity resetează limita **nu e documentat**; resetarea la 00:00 UTC e o presupunere. **De verificat în prima săptămână de rulare:** ora primului 429 și ora la care apelurile reușesc din nou.
- Worker-ul pornește cu 10 minus apelurile de azi și **nu pornește sub 4** (run `failed`, cod `insufficient_budget`, nicio cerere trimisă).
- Retry-urile intră în buget. La buget epuizat se pierd dimensiunile de la coada listei (paginile primele).
- **429 nu se reîncearcă** (D-24): e limita zilnică a proiectului, nu una de ritm. Primul 429 oprește rularea (`rate_limited`, apoi `skipped_after_rate_limit`), ca să nu consume apelurile zilei următoare.
- **Observat 13 oct 2026:** rularea de la 02:58 UTC a primit 429 după rulări manuale ieri pe la 15:10 UTC. Limita **nu** se resetează la 00:00 UTC; probabil e o fereastră de 24 h. Rulările manuale în timpul zilei pot bloca rularea de noapte.
Sursa: [Clarity Data Export API](https://learn.microsoft.com/en-us/clarity/setup-and-installation/clarity-data-export-api), pagină actualizată 2025-12-05, citită 2026-10-07.

## Din documentație (verificat 2026-10-07)

- **Limite:** 10 apeluri/zi per proiect; maximum 3 dimensiuni per apel; **maximum 1.000 de rânduri per răspuns, fără paginare**.
- **`numOfDays`:** 1, 2 sau 3 = **ultimele 24, 48 sau 72 de ore de la momentul apelului**, nu zile calendaristice. Rezultatele sunt în **UTC**.
- **Dimensiuni valide (exact):** `Browser`, `Device`, `Country/Region`, `OS`, `Source`, `Medium`, `Campaign`, `Channel`, `URL`.
- **Alegerea pentru pilot:** sursă de trafic = `Source`; pagini = `URL`. `Channel` și `Medium` sunt alternative documentate, nefolosite.
- **Metrici listate:** Scroll Depth, Engagement Time, Traffic, Popular Pages, Browser, Device, OS, Country/Region, Page Title, Referrer URL, Dead Click Count, Excessive Scroll, Rage Click Count, Quickback Click, Script Error Count, Error Click Count. Acestea sunt etichete din documentație; valorile exacte ale `metricName` se iau doar din fixtures.
- **Exemplul din documentație** (`metricName: "Traffic"`): câmpurile `totalSessionCount`, `totalBotSessionCount`, `distantUserCount` vin ca **string**, iar `PagesPerSessionPercentage` ca număr; dimensiunea apare ca o cheie cu numele ei (de exemplu `"OS": "Android"`). **De confirmat în fixtures.**
- **Erori documentate:** 400 parametri invalizi · 401 token lipsă, invalid sau expirat · 403 token fără drept pe operație · 429 limită zilnică depășită. Nu sunt documentate `Retry-After` sau 5xx.

## Ce citește interfața (decizia AP, migrația `20261203130000_ux_trend_pages.sql`)

Două funcții `SECURITY INVOKER`, cu accesul la brand verificat în corp și filtru explicit pe `tenant_id` și `brand_id`. Ambele citesc doar zilele reale (`window_days = 1`) și întorc `{"connected": false}` când brandul nu are colectarea activă.

- **`brand_ux_trend(p_brand_id, p_start, p_end)`** → `{connected, weeks: [{week_start, week_end, collected_days, sessions, dead_click_pct, rage_click_pct}]}`. Din rândurile `dimension = 'all'`. Săptămâna începe luni; prima și ultima sunt tăiate la capetele perioadei. `collected_days` = zilele cu numărul de sesiuni primit.
- **`brand_ux_pages(p_brand_id, p_start, p_end, p_min_sessions = 50, p_limit = 50)`** → `{connected, min_sessions, total_pages, eligible_pages, pages: [{url, sessions, dead_click_pct, rage_click_pct, scroll_depth}], data_as_of}`. Din rândurile `dimension = 'page'`, fără `(unknown)`. `total_pages` = paginile cu sesiuni în perioadă; `eligible_pages` = cele cu cel puțin `p_min_sessions`; `pages` = primele `p_limit`, după ponderea clickurilor fără efect (descrescător, lipsa la urmă), apoi după sesiuni.

Reguli de calcul, aceleași în ambele:

- **Ponderea** = 100 × sesiuni cu semnul / sesiuni, din totalurile intervalului (`metrics.ratio`), nu media ponderilor zilnice.
- **Numărătorul și numitorul se adună pe aceleași rânduri.** O zi în care coloana de comportament e `NULL` (valoare neconfirmată, D-24) nu intră nici la numitor. Fără niciun rând confirmat, ponderea e `null`; cu rânduri confirmate și zero sesiuni cu semnul, e `0`.
- **Derularea medie** e ponderată cu sesiunile zilei, ca `clarity_scroll_depth`; `null` când sursa nu a trimis-o.
- **Limite:** cele 1.000 de rânduri pe răspuns și locul paginilor la coada bugetului zilnic (mai jos) fac ca suma pe pagini să poată fi sub totalul site-ului. Nu se redistribuie și nu se estimează nimic.

`engagement_time` nu e citit de nicio funcție: coloana nu a fost scrisă niciodată (AP-1).

## Ordinea apelurilor zilnice (prioritate)

| # | Dimensiune | `dimension` în `clarity_daily` | Fixture |
|---|---|---|---|
| 1 | (fără) | `all` | `{brand_slug}-totals.json` |
| 2 | `Device` | `device` | `{brand_slug}-device.json` |
| 3 | `Source` | `source` | `{brand_slug}-source.json` |
| 4 | `URL` | `page` | `{brand_slug}-page.json` |

La buget epuizat se pierd dimensiunile de la coada listei; run-ul devine `partial`, iar ce nu s-a colectat apare în `sync_runs.errors`.

**Răspunsuri fără rânduri (`empty_payload`, decizia BU).** O defalcare goală (dispozitiv, sursă sau pagină), când celelalte au rânduri, e o observație: se scrie în `sync_runs.errors`, iar run-ul rămâne `succeeded`. Run-ul e `partial` când totalurile (`all`) vin goale, fiindcă ziua nu are date confirmate, și când toate cele trei defalcări vin goale: Clarity n-a înregistrat nicio vizită, iar zi după zi asta înseamnă că site-ul nu îi trimite trafic.

Fixtures se generează cu `npm run probe:clarity`: 4 apeluri per proiect, fără retry.

> **Status (8 oct 2026):** conectorul e construit pe forma din documentație, cu fixtures în `tests/fixtures/clarity/docs-derived/` marcate „derivat din documentație, neconfirmat". Secțiunile de mai jos se completează după prima probă reală (`npm run probe:clarity`), doar cu ce apare în fixtures reale.

## Observații înainte de probă

- 7 oct 2026: un token inexistent primește **403**, nu 401 (testat cu un token fals; nu consumă bugetul vreunui proiect). Conectorul tratează 401 și 403 identic: eroare de acces, fără retry.

## Decizii deschise

- ~~Fereastra de 24 h față de ziua calendaristică~~ — **decis 8 oct 2026:** ziua stocată = ziua anterioară rulării în Europe/Bucharest; fereastra reală = 24 h până la `collected_at` (vezi „Stocare"). Rulare programată la 22:05 UTC.
- **Numele câmpurilor pentru metricile non-Traffic** nu sunt documentate; se confirmă la prima rulare reală din notele parserului.
- **`PagesPerSessionPercentage`:** numele sugerează procent, dar exemplul (1.0931, 2.2609) arată pagini per sesiune. De confirmat pe payload real.
- **Limita de 1.000 de rânduri pentru `URL`** poate trunchia paginile pe un site mare. De verificat în fixture dacă `page` are exact 1.000 de rânduri.

## Rulare

| Data rulării | Proiecte (brand_slug) | Coduri HTTP | Observații |
|---|---|---|---|
| _de completat_ | | | |

## Metrici disponibile

| metricName (exact) | Câmpuri în `information` | Unitate / tip | Prezent în totals | Prezent în device | Observații |
|---|---|---|---|---|---|
| _de completat_ | | | | | |

## Dimensiuni

| Dimensiune (exact) | Validată în probă | Valori observate | Observații |
|---|---|---|---|
| Device | _de completat_ | | |
| Source | _de completat_ | | |
| URL | _de completat_ | | Atenție la limita de 1.000 de rânduri |

## Forma payload-ului

- _de completat:_ structura de nivel superior (listă de blocuri `{ metricName, information[] }`?), tipul valorilor (string sau număr), câmpuri lipsă sau null, intervalul de timp acoperit de `numOfDays=1` (UTC sau fusul proiectului?), dacă răspunsul include data.

## Semantică null / zero / eroare

- _de completat după probă:_ cum apare o metrică fără date (bloc lipsă, listă goală, valoare `0`, `null`).
