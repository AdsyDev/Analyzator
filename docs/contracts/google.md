# Contract Google: GA4 Data API și Search Console API

Surse (citite 2026-10-08):
[GA4 `runReport`](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport),
[`checkCompatibility`](https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/checkCompatibility),
[schema API GA4](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema),
[Search Analytics `query`](https://developers.google.com/webmaster-tools/v1/searchanalytics/query).
Biblioteci: `@google-analytics/data`, `@googleapis/searchconsole`, `google-auth-library`.
Fixtures: `tests/fixtures/google/docs-derived/` (**derivate din documentație, neconfirmate**; niciun payload real încă).

## Configurare (`source_connections`)

| provider | brand_id | external_account_id | token în Vault | timezone |
|---|---|---|---|---|
| `google_service_account` | NULL (per tenant) | etichetă liberă (de ex. adresa service account-ului) | **da**: un singur JSON de service account per tenant | — |
| `ga4` | brandul | ID-ul proprietății GA4 (numeric, sau `properties/NNN`) | nu | fusul proprietății GA4 |
| `gsc` | brandul | `site_url`: `https://…/` sau `sc-domain:…` | nu | (ignorat: GSC e în PT) |

- Service account-ul trebuie adăugat ca utilizator cu drept de citire pe proprietatea GA4 și pe proprietatea Search Console.
- JSON-ul se setează din pagina site-ului → cardul GA4 sau Search Console → pasul 1 (fișierul e verificat în browser și trimis o singură dată funcției `source-credentials`) sau cu `npm run set-source-token` (conexiunea `google_service_account`); niciodată din fișiere sau din mediul workerului.
- **Fără credential** (conexiune lipsă, `missing` sau `invalid`): conexiunile `ga4`/`gsc` ale tenantului raportează `not_connected`, fără excepție, fără `sync_run`, fără cereri.
- Un `403` pe o proprietate înseamnă „service account-ul nu are acces la proprietatea asta”; credentialul tenantului nu se marchează invalid.
- **O singură proprietate Search Console per brand**, de preferat **Domain property** (`sc-domain:…`): include toate protocoalele și subdomeniile, deci e sursa completă (D-27). URL prefix doar când clientul nu are Domain property. Cheia rândurilor (`search_daily`, `search_queries`) nu conține proprietatea: două proprietăți active pe același brand nu s-ar aduna, s-ar suprascrie una pe alta. Pagina site-ului permite o singură conexiune `gsc`.
- `external_account_id` nu se schimbă pe loc (utilizatorii nu au drept de UPDATE pe coloană): proprietatea se schimbă arhivând conexiunea veche și adăugând una nouă, apoi reimportând istoricul (procedura din `docs/runbook.md`).

## GA4: rapoarte

| Raport | Dimensiuni | Metrici | Tabel |
|---|---|---|---|
| zilnic | `date`, `sessionDefaultChannelGroup`, `sessionSourceMedium`, `landingPagePlusQueryString` | `sessions`, `activeUsers`, `engagedSessions`, `keyEvents` | `web_daily` |
| key events | `date`, `eventName` | `keyEvents` | `web_key_events` |
| dispozitive (decizia BD) | `date`, `deviceCategory` | `sessions`, `engagedSessions`, `sessionKeyEventRate` | `web_device_daily` |
| totaluri | (niciuna) | `sessions`, `engagedSessions`, `keyEvents` | (doar reconciliere) |
| utilizatori activi | (niciuna; **fără `date`**), câte unul per interval | `activeUsers` | `web_active_users_interval` |

- Fereastra: ultimele **35 de zile până ieri**, în fusul proprietății (reimport al sursei mutabile, spec cap. 9). Search Console: aceleași 35 de zile, dar terminate cu **2 zile înainte de ieri** (PT, `GSC_FINAL_LAG_DAYS`), pentru că datele `final` apar cu 2–3 zile întârziere (D-25). Zilele sărite intră la rularea următoare.
- Prospețimea: colectarea rulează **zilnic** (decizia BK, 4 dec. 2026; până atunci marțea). Dimineața, înainte de rulare, ultima zi cu date e la 1 zi în urma lui „ieri” la GA4 și la 3 zile la Search Console. Toleranța stale din registru e 2 zile (GA4) și 4 zile (GSC), de la versiunea 4 a metricilor (rata de implicare: versiunea 2): o rulare ratată nu schimbă nimic, a doua apare ca `stale`. Până la decizia BK toleranța era 8 și 10 zile (versiunile 2 și 3, decizia AA). Dacă programul se schimbă din nou, toleranța se revede printr-o versiune nouă a definițiilor.
- Paginare: `limit` 100.000, `offset` până la `rowCount`; peste 20 de pagini, `ga4_too_many_pages`.
- **`checkCompatibility` rulează înainte de fiecare `runReport`** (o dată per combinație). Metrici incompatibile: se elimină din cerere și rămân NULL (`ga4_incompatible_metrics`). Dimensiune incompatibilă: raportul se sare (`ga4_incompatible_dimensions`). Ambele în `sync_runs.errors`; run-ul nu e `succeeded`.
- Din `metadata` se raportează: `dataLossFromOtherRow` (`ga4_data_loss_other_row`), `samplingMetadatas` (`ga4_sampled`), `subjectToThresholding` (`ga4_thresholding`), `timeZone` diferit de conexiune (`timezone_mismatch`).
- Valorile metricilor vin ca **string**; absente → NULL. `"0"` primit de la sursă = 0 real.
- `activeUsers` din raportul pe zile se stochează ca `active_users_not_additive` și **nu** intră în metrici.
- **Raportul pe dispozitive (decizia BD, migrația `20261204130000_traffic_devices_funnel.sql`).** Cheie `(tenant_id, brand_id, date, device_category)`; categoria se păstrează cum o dă sursa, cu litere mici (`desktop`, `mobile`, `tablet`, `smart tv`…), iar gruparea în cele trei dispozitive ale paginii plus `other` e în `metrics.device_group`. `session_key_event_rate` e rata raportată (0–1), neschimbată. **Numărul de sesiuni cu cel puțin un eveniment cheie nu vine de la sursă**: se reface în SQL (`metrics.key_event_sessions`) ca sesiuni × rată, doar când produsul e un întreg (toleranță 0,01); altfel rămâne `NULL`. Colectorul semnalează un produs care nu e întreg (`normalize_key_event_rate_rounded`) și o rată peste 1 (`normalize_invalid_metric_value`, rata rămâne `NULL`). Suma sesiunilor pe dispozitive se compară cu totalul raportat pe fereastră: peste toleranța de 1 %, `device_sessions_mismatch` în `sync_runs.errors` (fără rând în `source_reconciliations`). Acoperirea intră în `sync_runs.coverage.web_device_daily`. Scrie doar workerul. **Forma răspunsului e derivată din documentație, neconfirmată pe un cont real.**
- **Intervale pentru utilizatori activi** (nesumabile), două grupuri (`connectors/google/intervals.ts`):
  - cele din specificație: ultima săptămână completă (luni–duminică), ultimele 4 și 13 săptămâni, luna calendaristică precedentă, plus perioada anterioară de aceeași lungime pentru fiecare;
  - **cele pe care le cere aplicația (decizia AN, 3 dec. 2026):** ultimele 7, 28, 90 și 365 de zile și luna curentă, toate terminate **ieri** (ziua dinaintea rulării, în fusul proprietății), fiecare cu perioada anterioară și cu aceeași perioadă de acum un an. Capetele sunt cele din `resolvePeriod` și `comparisonRange` (`apps/web/src/lib/period.ts`), oglinda lui `metrics.comparison_period`. Intervalele identice se cer o singură dată: într-o zi obișnuită sunt 22 de rapoarte pe proprietate, față de 8 înainte.
  - Cardul „Utilizatori activi” are valoare doar când perioada cerută este **exact** un interval colectat. Cu rularea zilnică (decizia BK), asta înseamnă perioadele terminate ieri, adică perioada implicită a aplicației, în fiecare zi după rulare; dimineața, înainte de rulare, perioada „ultimele date înregistrate” (aceeași lungime, terminată în ultima zi cu date). Până la decizia BK rularea era marțea și cardul avea valoare pe perioada implicită doar în acea zi. O perioadă terminată în altă zi și orice interval personalizat rămân `unavailable`. Vezi AN-2 pentru ce rămâne de hotărât.

## Search Console: rapoarte

| Raport | Dimensiuni | Tabel |
|---|---|---|
| totaluri pe zi și device | `date`, `device` | `search_daily` (include interogările anonimizate) |
| totaluri pe zi | `date` | (doar reconciliere) |
| detalii | `date`, `query`, `page`, `device` | `search_queries` (nu însumează la total) |

- Datele sunt interpretate și întoarse în **PT** (`America/Los_Angeles`); `source_timezone` pe fiecare rând.
- `dataState = final`; `type = web`; `rowLimit` 25.000, paginare `startRow` până la o pagină incompletă; plafon 40 de pagini (`gsc_truncated`).
- Zilele fără date lipsesc din răspuns: sunt **neconfirmate**, nu zero.
- Poziția medie GSC ≠ poziția urmărită pe cuvinte (SE Ranking; până la decizia CF, SEOmonitor); păstrează numele complet.

## Reimportul istoricului (Search Console și GA4)

`npm run collect:google -- --only gsc --brand <uuid> --from YYYY-MM-DD` (sau `google-daily` → Run workflow cu `only`, `brand`, `from`). Folosit când se schimbă proprietatea unui site, ca toată seria să vină din aceeași proprietate (D-27).

- O singură sursă și un singur brand: altfel conectorul refuză înainte de orice citire. `from` nu poate fi mai vechi de 16 luni (`GSC_HISTORY_MONTHS`): mesajul spune cea mai veche zi permisă.
- Intervalul de la `from` până la sfârșitul ferestrei obișnuite se împarte în ferestre de 35 de zile, rulate **de la cea mai veche**; ultima e chiar fereastra obișnuită. Fiecare fereastră are `sync_run`-ul ei, reconcilierea ei și acoperirea raportată la zilele ei (prima poate fi mai scurtă). Ultima rulare rămâne astfel cea de zi cu zi, iar starea sursei (`source_status`, după ultima rulare) nu arată o fereastră veche.
- La prima fereastră `failed` (de ex. `access_denied` pe proprietatea nouă), reimportul se oprește; datele existente rămân. Se reia cu aceeași comandă (upsert idempotent).
- Rândurile se scriu pe aceleași chei naturale: o zi reimportată își înlocuiește rândurile, nu le dublează. `source_id` devine conexiunea nouă.
- **GA4 (H-3, 10 nov. 2026):** aceeași comandă cu `--only ga4` reimportă `web_daily`, `web_key_events` și, din decizia BD, `web_device_daily` pe aceleași ferestre, cel mult 16 luni în urmă (`GA4_HISTORY_MONTHS`, limita noastră de volum, nu a furnizorului). Utilizatorii activi (`web_active_users_interval`) sunt rapoarte pe intervale relative la azi: îi aduce doar fereastra obișnuită, ultima din reimport; ferestrele vechi nu îi cer și nu raportează acoperire pentru ei. Reconcilierea rulează pe fiecare fereastră. `--from` cere acum o singură sursă (`--only gsc` sau `--only ga4`).

**Verificarea și trecerea mai multor site-uri:** `npm run gsc:properties` (sau workflow-ul `gsc-properties`). Fără `--apply`, doar citește: conexiunile `gsc`, site-urile active și proprietățile văzute de cheia clientului (aceeași listare ca selectorul, `discover`; o cerere per client). Acțiunea pe fiecare site e `switch`, `connect`, `keep` sau ceva de lămurit. Cu `--apply --brand <uuid>… [--from …]`, trece doar site-urile `switch` / `connect`, numai când cheia vede `sc-domain:<domeniul site-ului>` și proprietatea veche ține de același domeniu, apoi rulează colectarea de mai sus. Toate site-urile se verifică înainte de prima scriere. Scrierile filtrează pe `tenant_id`, `brand_id` și `provider`; dacă adăugarea conexiunii noi eșuează, cea veche se reactivează.

**Istoricul vechi dintr-o proprietate arhivată:** Domain property are date doar de când a fost creată (D-27). `npm run gsc:properties -- --history --brand <uuid>… [--from …]` (sau `mode = history`) aduce zilele dinaintea primei zile cu date de la proprietatea activă (din `search_daily`) din singura proprietate URL prefix arhivată a domeniului, pe care cheia trebuie s-o vadă încă; `from` implicit = cea mai veche zi permisă (16 luni).

- Ferestrele acoperă exact [`from`, ziua dinaintea proprietății active], de la cea mai veche; fiecare are `sync_run`-ul ei pe **conexiunea arhivată**, iar rândurile o au ca `source_id` (proveniența rămâne cea reală). Conexiunea rămâne arhivată.
- Niciun rând din afara ferestrei cerute nu se scrie (`normalize_out_of_window`, rândul se sare), deci zilele proprietății active nu se rescriu, chiar dacă API-ul ar trimite mai mult. Totalurile pentru reconciliere se iau tot doar din fereastră.
- La final rulează fereastra obișnuită pe proprietatea activă: ultima rulare rămâne cea de zi cu zi (`source_status`). Oprire la prima fereastră `failed`; reluarea e sigură (upsert).
- Refuz înainte de orice scriere: site-ul nu e pe Domain property, proprietatea activă nu are date, zero sau mai multe proprietăți URL prefix arhivate ale domeniului, cheia nu mai vede proprietatea arhivată. Toate site-urile cerute se verifică înainte de prima scriere.
- Verificarea (`gsc:properties` fără argumente) arată, pe fiecare site, prima și ultima zi a proprietății active și a celor arhivate, și dacă proprietățile arhivate au rânduri din prima zi a celei active încolo („zile amestecate”, trebuie `nu`).

## Proveniență (pe fiecare rând)

`source_id` (conexiunea brandului), `sync_run_id`, `collected_at`, `collection_method = 'api'`, `payload_hash` (SHA-256 al paginii brute), `window_days`, `source_timezone`, `schema_version`, `data_state` (GSC). Chei unice naturale: vezi migrația `20261008140000_google_ga4_gsc.sql`. Textele lungi (landing page, query, page) intră în cheie prin `md5`, verificat de CHECK.

## Acoperire și statusul run-ului

`sync_runs.coverage`: `web_daily`, `web_key_events`, `web_device_daily`, `web_active_users_interval`, `search_daily`, `search_queries` (zile cu rânduri / zile așteptate, sau intervale scrise / intervale cerute). Run-ul e `succeeded` fără erori (observațiile nu se numără: un interval de utilizatori activi pentru care GA4 nu are date, de exemplu pe o perioadă de anul trecut în care proprietatea nu exista, se scrie ca `normalize_empty_report` și lipsește din `coverage.web_active_users_interval`, fără să schimbe starea; decizia BU. Un răspuns cu rânduri, dar fără antetul `activeUsers`, rămâne eroare.) (D-25: zilele fără rânduri nu îl mai fac parțial; GA4 nu trimite zilele fără trafic, iar Search Console zilele nefinalizate, iar acoperirea rămâne în `coverage` și metricile o aplică singure); `partial` cu erori sau cu zero rânduri; `failed` la acces refuzat, configurare invalidă sau zero rânduri cu erori.

## Reconcilierea

`source_reconciliations`: totalul nostru (suma rândurilor scrise) față de totalul raportat de sursă pe **același interval, fus orar și proprietate**. Toleranță 3% (GA4; 1% până la decizia BU, 7 dec. 2026) și 0,5% (GSC). La GA4, suma rândurilor pe zile depășește constant totalul pe interval cu 1-2% (Proenzi 1,67%, Modafen 1,23% pe 35 de zile), cel mai probabil din sesiunile care trec de miezul nopții, numărate în ambele zile; cauza nu e confirmată pe date reale. Aceeași toleranță se aplică verificării sesiunilor pe dispozitive. Stări: `match`, `within_tolerance`, `mismatch` (devine eroare în `sync_runs`), `incomparable` (interval, fus sau proprietate diferite, sau un total lipsește). Vizibilă doar agenției.

## Observații pentru `metrics.compute`

| View | metric_key | Agregare | Coloane |
|---|---|---|---|
| `web_metric_observations` | `ga4_sessions`, `ga4_engaged_sessions` (din `web_daily`), `ga4_key_events` (din `web_key_events`) | `sum` | `date`, `value` |
| `web_metric_observations` | `ga4_engagement_rate` (din `web_daily`; decizia AN) | `ratio` (×100) | `date`, `numerator` = sesiuni cu implicare, `denominator` = sesiuni |
| `web_active_users_observations` | `ga4_active_users` | `interval_report_only` | `start`, `end`, `value` |
| `search_metric_observations` | `gsc_clicks`, `gsc_impressions` | `sum` | `date`, `value` |
| | `gsc_ctr` | `ratio` (×100) | `date`, `numerator` = clicks, `denominator` = impressions |
| | `gsc_average_position` | `weighted_mean` | `date`, `value` = poziția zilei (ponderată pe device-uri), `weight` = impressions |

Toate sunt `security_invoker`, deci RLS-ul tabelelor se aplică celui care citește. Un `value` NULL rămâne NULL: `metrics.compute` îl exclude și raportează motivul.

## RLS

Citire pentru oricine are acces la brand (inclusiv client), cu excepția `source_reconciliations` (doar agenția). Scriere doar prin service role (worker), cu verificarea tenantului înainte și după upsert.

## Rulare

`.github/workflows/google-daily.yml`: zilnic la 06:00, ora României (decizia BK; până atunci `google-weekly`, marțea), **dezactivat** până la `CONNECTOR_GOOGLE_ENABLED = true`; `workflow_dispatch` activ oricând (`only`: `ga4` sau `gsc`). Local: `npm run collect:google [-- --only ga4|gsc]`.

## Indexare (URL Inspection)

Etapa 3 (deciziile L din `docs/decisions.md`). Conector: `connectors/google/index-core.ts`; rulare: `.github/workflows/gsc-index-daily.yml` (zilnic la 07:30, ora României, după `google-daily`; până la decizia BK `gsc-index-weekly`, marțea; activ cu `CONNECTOR_GOOGLE_ENABLED = true`; `workflow_dispatch` oricând, opțional pe un brand) sau local `npm run collect:index [-- --brand <uuid>]`. **Forma răspunsului e derivată din documentația API-ului, neconfirmată pe un cont real.**

- **Apel:** `urlInspection.index.inspect` cu `siteUrl` = proprietatea Search Console a brandului (conexiunea `gsc`), `inspectionUrl` și `languageCode = ro`. Același scope de citire (`webmasters.readonly`) și același service account ca Search Analytics.
- **Ce se inspectează,** cel mult 200 de URL-uri pe brand și rulare: întâi lista agenției (`index_urls`, cel mult 150), apoi cele mai bune 50 de pagini după clickuri (la egalitate sau fără clickuri, după afișări) din ultimele 28 de zile (`search_queries`), fără dubluri. Prima rulare reală (11 nov. 2026) a arătat că un site mic poate să nu aibă niciun click pe rândurile query × pagină. Cota Google e de 2.000 de inspecții pe zi și 600 pe minut, pe proprietate; între apeluri e o pauză de 150 ms.
- **`index_urls`:** `url` (http/https, cel mult 2.048 de caractere), `url_md5` calculat de bază, `created_by`. Citire: oricine are acces la brand. Scriere: `agency_admin`, `strategist`, `account` cu acces la brand; fără `UPDATE`; inserarea și ștergerea se auditează.
- **`index_inspections`,** cheie `(tenant_id, brand_id, url_md5, inspected_on)`; `inspected_on` e ziua din Europe/Bucharest. Câmpurile din `indexStatusResult` se păstrează neschimbate: `verdict`, `coverage_state`, `indexing_state`, `robots_txt_state`, `page_fetch_state`, `crawled_as`, `last_crawl_time`, `google_canonical`, `user_canonical`. Un câmp absent e `NULL`. `origin` = `priority` sau `top_page`. Scrie doar workerul.
- **Date structurate (decizia BC, migrația `20261204120000_sitemaps_rich_results.sql`).** Din același răspuns al inspecției se păstrează `richResultsResult`: `rich_results_verdict` (neschimbat) și `rich_results_types` (valorile `detectedItems[].richResultType`, fără dubluri, în ordine alfabetică, cel mult 30). `rich_results_checked = true` pe orice inspecție scrisă de colectorul nou; inspecțiile mai vechi rămân `false`, adică „nu știm”, nu „nicio dată structurată”. O inspecție citită fără `richResultsResult` înseamnă că Google nu a detectat nimic: verdict `NULL`, listă goală.
- **Sitemapuri (decizia BC).** După inspecții, un singur apel `sitemaps.list` pe proprietate (același scope). Rezultatul se scrie în `sitemap_checks`, cheie `(tenant_id, brand_id, checked_on)`, ca listă JSON normalizată (cel mult 200): `path`, `is_index`, `is_pending`, `type`, `last_submitted`, `last_downloaded`, `errors`, `warnings`, `urls_submitted` (doar din intrarea `contents` cu `type = web`; altfel `null`). **Lista goală e o constatare** (proprietatea nu are niciun sitemap trimis); lipsa rândului înseamnă că lista nu a fost citită. Dacă apelul cade sau răspunsul nu are forma așteptată, nu se scrie nimic, rularea rămâne `partial`, cu `sitemaps_failed` sau `invalid_sitemaps_payload`. Fără niciun URL de inspectat nu se citesc nici sitemapurile. Scrie doar workerul; citește oricine are acces la brand.
- **Rularea** se scrie în `sync_runs` cu `source = gsc_index`. Un URL din afara proprietății nu se cere (`url_outside_property`); un URL respins de Google (`inspection_rejected`) nu oprește restul. Accesul refuzat, cota epuizată sau o cădere opresc rularea, cu ce s-a adunat. Fără nimic de inspectat nu se deschide nicio rulare.

### `brand_index_status(p_brand_id)`

Regimul E8 (`SECURITY INVOKER`, `has_brand_access` în corp). Nu depinde de perioadă: întoarce ultima inspecție a fiecărui URL.

```json
{
  "connected": true,
  "inspected_on": "2026-11-10",
  "summary": { "total": 5, "indexed": 2, "not_indexed": 2, "unknown": 1, "canonical_mismatch": 1 },
  "crawl": { "within_7": 2, "within_14": 1, "within_30": 0, "older": 1, "unknown": 1, "recent": 3 },
  "structured_data": { "checked": 4, "detected": 3, "valid": 2, "types": [{ "type": "FAQ", "urls": 2 }] },
  "sitemaps": { "checked_on": "2026-11-10", "items": [{ "path": "…/sitemap.xml", "is_index": true, "type": "sitemap", "state": "ok", "last_submitted": "…", "last_downloaded": "…", "errors": 0, "warnings": 0, "urls_submitted": 120 }] },
  "urls": [{ "url": "…", "priority": true, "state": "indexed", "verdict": "PASS", "coverage_state": "…", "last_crawl_time": "…", "crawl_age_days": 3, "crawl_bucket": "within_7", "google_canonical": "…", "user_canonical": "…", "canonical_matches": true, "rich_checked": true, "rich_verdict": "PASS", "rich_valid": true, "rich_types": ["FAQ"], "inspected_on": "2026-11-10" }],
  "priority_urls": [{ "id": "…", "url": "…", "inspected": false }]
}
```

- `state` vine din `metrics.index_state(verdict)`: `PASS` = `indexed`; `FAIL` și `NEUTRAL` = `not_indexed`; orice altceva, inclusiv lipsa verdictului = `unknown`.
- `canonical_matches` e `null` când Google sau pagina nu declară un canonical.
- `summary` numără URL-urile din lista inspectată, nu din tot site-ul. Nu există o metrică de registru „rată de indexare”.
- **Prospețimea accesării (decizia AO, migrația `20261203120000_index_crawl_freshness.sql`).** `crawl_age_days` = zilele dintre ziua ultimei accesări (`last_crawl_time`, în Europe/Bucharest) și ziua inspecției acelei pagini (`metrics.crawl_age_days`); `null` fără dată de accesare, 0 dacă accesarea e din ziua inspecției sau de după. `crawl_bucket` (`metrics.crawl_age_bucket`): `within_7` (0–7 zile), `within_14` (8–14), `within_30` (15–30), `older` (peste 30), `unknown` (fără dată de accesare; nu se trece la „peste 30”). `crawl` numără paginile pe intervale; cele cinci intervale se adună la `summary.total`, iar `recent` = `within_7` + `within_14` (cardul „Accesate recent”).
- **Date structurate (decizia BC).** Pe fiecare URL: `rich_checked` (inspecția a citit și datele structurate), `rich_verdict` (cum l-a dat Google), `rich_valid` (`null` fără verdict; altfel verdictul e `PASS`), `rich_types`. Un URL cu `rich_checked = false` nu are verdict și nici tipuri. `structured_data` numără doar URL-urile cu `rich_checked = true`: `checked`, `detected` (cel puțin un tip), `valid` (`rich_valid = true`), iar `types` spune pe câte pagini apare fiecare tip, cele mai răspândite întâi. Numele tipurilor sunt ale Google, neschimbate.
- **Sitemapuri (decizia BC).** `sitemaps` vine din ultima citire (`sitemap_checks`): `checked_on` e `null` când lista nu a fost citită niciodată (atunci `items` e gol); `checked_on` cu `items` gol înseamnă „niciun sitemap trimis”. `state` vine din `metrics.sitemap_state`, în această ordine: `pending` (Google încă îl procesează), `not_read` (fără dată de citire), `errors` (cel puțin o eroare), `warnings` (cel puțin un avertisment), `read` (citit, dar numărul de erori sau de avertismente lipsește), `ok` (citit, zero erori și zero avertismente). `errors`, `warnings` și `urls_submitted` sunt `null` când Google nu le dă; nu devin zero. Nu există un verdict de ansamblu al sitemapurilor și niciun număr de pagini din sitemap aflate în index: API-ul nu îl mai raportează.
- `connected: false` când brandul nu are Search Console conectat.
- Aplicația respinge un răspuns fără `structured_data` sau `sitemaps`: migrația se publică înaintea aplicației.

De confirmat la prima rulare reală: forma `richResultsResult` și a răspunsului `sitemaps.list` (numere venite ca text, intrările din `contents`), valorile `verdict` și clasificarea lor, limba în care vine `coverageState` cu `languageCode = ro`, comportamentul la proprietăți `sc-domain:` și timpul unei rulări de 200 de URL-uri.

