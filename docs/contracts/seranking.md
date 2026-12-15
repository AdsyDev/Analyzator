# Contract SE Ranking (Project API)

Pozițiile în Google și vizibilitatea în căutări, per brand (decizia CF, etapa 2). Înlocuiește colectarea SEOmonitor, oprită pe 14 dec. 2026; arhiva ei rămâne (`docs/contracts/seomonitor.md`). Răspunsurile asistenților AI vin separat, din SE Visible (etapa 3).

Cod: `connectors/seranking` (`client.ts`, `normalize.ts`, `collect-core.ts`, `collect.ts`, `config.ts`). Migrația cititorilor: `supabase/migrations/20261215090000_seranking_keyword_sources.sql`.

## Din documentație

Sursa: documentația publică SE Ranking, „Project API” (https://seranking.com/api/project/), citită la 14 dec. 2026. **Colectorul e scris doar din documentație**: nicio rută nu a fost chemată pe un cont real (hotărârea proprietarului produsului, decizia CF-15). Vezi „De confirmat la prima rulare reală”.

- Bază: `https://api.seranking.com/v1/project-management`. Autentificare: antetul `Authorization: Token <cheie API>`.
- Limită: 5 cereri pe secundă per cheie; depășirea dă `429`, iar depășirea repetată blochează cheia 10 minute. Colectorul face cel mult 4 cereri pe secundă și reîncearcă un `429` sau `5xx` după 2, 10 și 30 de secunde (±20%).
- Erori: `403` (cheie lipsă, greșită sau fără acces), `404`, `400`. Nu se reîncearcă.
- `pos: 0` în poziții înseamnă „negăsit în adâncimea urmărită”.
- În istoric, `value` vine când text, când număr; `search_engine_id` e de fapt `site_engine_id` (id-ul motorului în proiect); rândul „Average for all” nu e potrivit pentru analiză.

## Configurare (`source_connections`)

| `provider` | Nivel | `external_account_id` | Token |
|---|---|---|---|
| `seranking_account` | client (`brand_id` NULL) | o etichetă a contului | cheia API, în Vault (aceeași cheie servește și SE Visible) |
| `seranking` | brand | id-ul proiectului din SE Ranking (număr) | fără; folosește cheia clientului |

- Fără cheie (lipsă sau marcată invalidă), conexiunile `seranking` ale clientului raportează `not_connected`: fără `sync_run`, fără cereri.
- Un brand are un singur proiect colectat. A doua conexiune `seranking` activă a aceluiași brand nu se colectează și se raportează.
- Clientul demonstrativ (decizia CA) nu se colectează niciodată.
- Conectarea se face din aplicație, în pagina site-ului (decizia CF-25): cheia clientului, cu test (`GET /sites`, cel mult 20 de teste pe zi), apoi proiectul ales din lista văzută de cheie (funcția server `source-credentials`, `list_accounts`, tipul `seranking`) sau introdus manual (doar cifre). Ghid: `docs/connectors/seranking.md`.

## Rute folosite

| Rută | Pentru | Cereri |
|---|---|---|
| `GET /sites` | proiectele contului: adresa site-ului (`name`), starea (`is_active`); verifică și cheia | 1 pe client |
| `GET /system/search-engines` | catalogul motoarelor, cu numele lor | 1 pe client |
| `GET /keywords?site_id=` | cuvintele urmărite: `id`, `name`, `group_id` | 1 pe brand |
| `GET /sites/search-engines?site_id=` | motoarele proiectului (`site_engine_id`, `search_engine_id`, `keyword_count`) | 1 pe brand |
| `GET /sites/positions?site_id=&site_engine_id=&date_from=&date_to=&with_landing_pages=1` | pozițiile zilnice, volumul și paginile de destinație | 1 pe motor și fereastră |
| `GET /sites/positions/history?…&type=visibility_percent` și `type=avg_pos` | vizibilitatea și poziția medie, pe zi | 2 pe motor și fereastră |
| `GET /sites/check-dates?…` | zilele în care pozițiile au fost verificate efectiv | 1 pe motor și fereastră |

O rulare obișnuită face 2 cereri pe client și 10 pe brand. Plafon de siguranță: 2.000 de cereri pe rulare și client.

Nu se folosesc: grupurile de cuvinte (`/keywords/groups`: niciun cititor nu are nevoie de numele lor, iar tabela `keyword_groups` e folosită de paginile AI din arhivă), competitorii (`/competitors/*`: tabelele de poziții țin doar domeniul brandului; o poziție a unui competitor ar intra în „Cuvinte în Top 10”), rezumatul proiectului și rutele care scriu în SE Ranking. Colectorul doar citește.

## Tabele și reguli

Aceleași tabele ca arhiva SEOmonitor (decizia CF-14), cu `source_id` = conexiunea `seranking` a brandului și `campaign_id` = id-ul proiectului.

| Tabel | Cheie (upsert) | Ce se scrie |
|---|---|---|
| `keywords` | client, brand, conexiune, `keyword_id` | textul, grupul (`group_ids`), volumul (din răspunsul de poziții), `status` |
| `rank_observations` | client, brand, `keyword_id`, dispozitiv, zi, domeniu | poziția zilei, pagina de destinație, volumul |
| `seomonitor_group_visibility_daily` | client, brand, proiect, grup, zi, dispozitiv, domeniu | `visibility` (= `visibility_percent`, 0–100), `avg_rank` (= `avg_pos`), `group_id = 'all'`, `is_primary = true` |

- **Arhiva nu se atinge și nu se dublează (CF-14).** Se scriu doar zile de după ultima zi scrisă pentru brand de o altă conexiune (în poziții sau în vizibilitate). Astfel o zi are o singură sursă, iar „Cuvinte în Top 3 / Top 10” (care numără cuvintele unei zile) nu adună cuvintele vechi cu cele noi. Citirea ultimei zile filtrează explicit pe `tenant_id` și `brand_id`.
- **Fereastra.** Ultimele 35 de zile până ieri (Europe/Bucharest). La prima rulare a unui brand, până la 90 de zile în urmă, în cereri de câte 35 de zile, dar niciodată peste zilele arhivei.
- **Poziția.** `pos: 0` → fără poziție (`rank` NULL, `rank_status = 'not_ranked'`), niciodată 100. Valoare lipsă, negativă sau nenumerică → `invalid`, fără poziție. `rank_original` păstrează ce a venit.
- **Dispozitivul și motorul (CF-15).** Se colectează doar motoarele Google (fără Google Maps), cel mult unul pe dispozitiv. Dispozitivul se citește din numele motorului din catalog: „Mobile” în nume → mobil, altfel desktop. Dintre mai multe motoare pe același dispozitiv rămâne cel cu cele mai multe cuvinte, apoi cel cu id mai mic. Motoarele sărite apar ca note în rulare.
- **Pagina de destinație.** Cea raportată de SE Ranking pentru exact acea zi; pentru cea mai recentă zi cu poziție a unui cuvânt, în lipsa ei, ultima pagină raportată până atunci. Un cuvânt negăsit nu are pagină.
- **Volumul.** Din răspunsul de poziții (al motorului de desktop, altfel al celui de mobil). Lipsă → NULL; 0 rămâne 0. Dacă pozițiile nu au putut fi citite deloc, volumul deja salvat nu se suprascrie.
- **Semnul de brand (CF-16).** SE Ranking nu spune dacă un cuvânt e „de brand”: `keywords.is_branded` rămâne NULL. Pagina aplică regula produsului pe termenii de brand ai brandului (`metrics.query_has_term`, decizia BA), aceeași ca la interogările din Search Console; fără termeni, cuvântul apare generic, ca orice cuvânt fără semn.
- **Cuvinte scoase din proiect.** Cuvintele conexiunii care nu mai apar în lista proiectului devin `archived` (doar după o listare reușită; cuvintele altor conexiuni nu se ating).
- **Vizibilitatea** e a întregului proiect pe un motor, nu a unui grup. O valoare care nu e număr rămâne NULL, cu textul primit în `visibility_original`.
- **Valori absente:** rămân NULL; nimic nu se deduce (regula 8).
- **Tenant și brand:** fiecare scriere trece prin `upsertScoped` (verifică `tenant_id` și `brand_id` înainte și după), iar fiecare citire a colectorului filtrează explicit pe ele și verifică rândurile întoarse.

## În aplicație (migrația `20261215090000_seranking_keyword_sources.sql`, decizia CF-17)

Un brand ajunge să aibă cuvinte din două surse, iar numerele cuvintelor (`keyword_id`) din cele două surse nu au legătură între ele. Cititorii leagă de acum și după conexiune:

- `brand_search_keywords`: lista unei perioade vine dintr-o singură sursă, cea a ultimei zile observate din perioadă. O perioadă din arhivă arată cuvintele arhivei; una care trece peste schimbare arată cuvintele SE Ranking, cu schimbarea de poziție calculată doar din observațiile lor.
- `private.search_share` și `brand_terms_status`: un termen e „urmărit” dacă e printre cuvintele sursei curente (`private.brand_keyword_source`: conexiunea care a citit cel mai recent cuvintele brandului). Cât timp există doar arhiva, sursa curentă e arhiva.
- `brand_ai_answers`, `brand_ai_answer`, `brand_competition_gaps`: întrebarea unui răspuns AI e cuvântul scris de aceeași conexiune ca răspunsul (`private.ai_question`), nu un cuvânt SE Ranking cu același număr.

Formulele metricilor nu s-au schimbat. Metricile de poziții păstrează cheile `seomonitor_*` (decizia CF-3).

## Rulare

- `.github/workflows/seranking-daily.yml`, în fiecare zi la 06:30 ora României prin programatorul extern (`server/scheduler/schedule.json`; oglinda din aplicație: `apps/web/src/lib/schedule.ts`). Cron de rezervă: 04:30 UTC.
- Rularea programată e oprită până când variabila GitHub `CONNECTOR_SERANKING_ENABLED` e `true`. Rularea manuală (Actions → `seranking-daily` → Run workflow) merge oricând.
- Local: `npm run collect:seranking` (cere `SUPABASE_URL` și `SUPABASE_SERVICE_ROLE_KEY`).
- Fiecare brand are un `sync_run` cu `source = 'seranking'`. `coverage.ranks` = zile scrise din zilele verificate efectiv de SE Ranking. Apelurile se numără în `provider_api_calls`.

| Cod în `sync_runs.errors` | Înseamnă |
|---|---|
| `access_denied` | cheia a fost refuzată (`403`); cheia e marcată invalidă |
| `site_not_found` | proiectul din conexiune nu e în cont |
| `invalid_domain` | adresa site-ului din proiect nu e un domeniu |
| `no_google_engine` | proiectul nu are niciun motor Google |
| `rate_limited`, `server_error`, `network_error`, `budget_exhausted` | o cerere nu a reușit nici după reîncercări |
| `invalid_payload` | un răspuns are altă formă decât cea așteptată; mesajul spune forma primită („Primit: …”): doar tipuri și nume de câmpuri, niciodată valori |
| `parser_note` | note: motoare sărite, zile rămase din arhivă, cuvinte arhivate, elemente invalide sărite (nu schimbă starea rulării) |

## Teste

- `connectors/seranking/seranking.test.ts` (28): exemplele din documentație (`tests/fixtures/seranking/docs-derived`), regulile de normalizare, colectarea cap-coadă pe o bază în memorie (arhiva neatinsă, a doua rulare fără dubluri, fără cheie, cheie refuzată, client demonstrativ, doi clienți cu chei diferite, `429`, proiect lipsă, formă schimbată, istoric și zile verificate ca listă simplă, forma primită în mesajul erorii).
- `supabase/tests/database/67_seranking_keyword_sources.test.sql`: cititorii pe două surse, semnul de brand, „urmărit”, întrebările AI, accesul între clienți.

## De confirmat la prima rulare reală

1. Numele motoarelor din catalog, în special al celor de mobil (regula „Mobile” în nume) și dacă un proiect are motoare separate pe desktop și pe mobil.
2. Forma reală a răspunsurilor și dacă 35 de zile încap într-o cerere. **Prima rulare reală (15 dec. 2026, patru branduri):** lista proiectelor, catalogul, motoarele, cuvintele și `/sites/positions` au forma documentată (cuvinte și poziții scrise la toate brandurile). `/sites/positions/history` și `/sites/check-dates` **nu** au venit împachetate în `data`, cum arată documentația: vizibilitatea și zilele verificate nu s-au scris. De atunci colectorul le citește și ca listă simplă (cum vin celelalte rute), iar orice altă formă apare în eroare cu descrierea ei. **Confirmat la a doua rulare (15 dec. 2026, după CF-27):** cele două rute vin ca listă simplă; toate cele patru branduri au rulat fără erori, cu vizibilitatea și zilele verificate scrise.
3. Sensul datelor din `landing_pages` (pagina zilei sau ziua schimbării paginii).
4. Dacă `visibility_percent` e comparabil cu vizibilitatea din arhivă. Până atunci metricile de vizibilitate rămân `draft` în registru; graficul poate avea o treaptă la schimbarea sursei (decizia CF-12).
5. Ora la care SE Ranking termină verificările zilei (colectarea de la 06:30 citește până ieri).
6. Dacă un cont are destule cereri pentru toate brandurile într-o rulare (limita de 5 pe secundă e respectată; alte plafoane nu sunt documentate).
