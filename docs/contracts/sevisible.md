# Contract SE Visible

Răspunsurile asistenților AI la întrebările urmărite ale unui brand: textul, paginile citate și brandurile menționate (decizia CF, etapa 3). Înlocuiește colectarea SEOmonitor, oprită pe 14 dec. 2026; arhiva ei rămâne (`docs/contracts/seomonitor.md`). Pozițiile în Google vin separat, din SE Ranking (`docs/contracts/seranking.md`).

Cod: `connectors/sevisible` (`normalize.ts`, `collect-core.ts`, `write.ts`, `collect.ts`, `config.ts`); clientul HTTP e cel din `connectors/seranking/client.ts`. Migrația: `supabase/migrations/20261216090000_sevisible_prompts.sql`.

## Din documentație

Sursa: documentația publică „SE Visible API” (https://seranking.com/api/se-visible/), citită la 14 dec. 2026. **Colectorul e scris doar din documentație**: nicio rută nu a fost chemată pe un cont real (decizia CF-15). Vezi „De confirmat la prima rulare reală”.

- Bază: `https://api.seranking.com/v1/se-visible`. Autentificare: antetul `Authorization: Token <cheie API>`, cu cheia contului SE Ranking.
- Un proiect (UUID) urmărește un brand principal, pe una sau mai multe locații și platforme. De el țin brandurile (principalul și competitorii, cu aliasuri), subiectele, întrebările și rezultatele (un rezultat = un răspuns al unei platforme la o întrebare).
- Listele sunt paginate (`limit`, `offset`, `total`). Listele de valori se trimit cu paranteze (`model_types[]=a&model_types[]=b`, la fel `location_ids[]`); cheia repetată fără paranteze e respinsă cu `422` („The model types field must be an array.”, confirmat pe contul real la 30 dec. 2026). Perioada e obligatorie: `date_range[0][from]`, `date_range[0][to]`.
- Erori: `401` (cheie lipsă sau greșită), `403` (cheie bună, acțiune nepermisă), `404`, `422`. Limita de cereri nu e documentată separat pentru SE Visible; colectorul ține ritmul SE Ranking (cel mult 4 pe secundă, reîncercare la `429` și `5xx`).
- `avg_position` al unui rezultat: locul brandului principal între brandurile numite în răspuns; `0` când răspunsul nu îl menționează.
- Un proiect se verifică zilnic (un răspuns pe întrebare și platformă) sau săptămânal (trei).

## Configurare (`source_connections`)

| `provider` | Nivel | `external_account_id` | Token |
|---|---|---|---|
| `seranking_account` | client (`brand_id` NULL) | o etichetă a contului | cheia API, în Vault (aceeași ca la SE Ranking) |
| `sevisible` | brand | UUID-ul proiectului din SE Visible | fără; folosește cheia clientului |

- Fără cheie (lipsă sau marcată invalidă), conexiunile `sevisible` ale clientului raportează `not_connected`: fără `sync_run`, fără cereri.
- Un brand are un singur proiect colectat. A doua conexiune `sevisible` activă a aceluiași brand nu se colectează și se raportează.
- Clientul demonstrativ (decizia CA) nu se colectează niciodată.
- `401` la lista proiectelor marchează cheia invalidă. `403` nu: cheia poate fi bună pentru SE Ranking și fără drept pe SE Visible.
- Conectarea se face din aplicație, în pagina site-ului (decizia CF-25): cardul SE Visible refolosește cheia salvată pentru SE Ranking, apoi proiectul se alege din lista văzută de cheie (funcția server `source-credentials`, `list_accounts`, tipul `sevisible`) sau se introduce manual (UUID, păstrat în litere mici). Un `403` la listare nu marchează cheia invalidă. Ghid: `docs/connectors/seranking.md`.

## Rute folosite

| Rută | Pentru | Cereri |
|---|---|---|
| `GET /projects` | proiectele contului; verifică și cheia | 1 pe client |
| `GET /projects/{id}` | subiectele, zilele verificate (`check_dates`), domeniul proiectului | 1 pe brand |
| `GET /projects/{id}/brands` | brandul principal și competitorii, cu domenii și aliasuri | 1 pe brand |
| `GET /projects/{id}/engines` | platformele urmărite de proiect | 1 pe brand |
| `GET /projects/{id}/locations` | locațiile proiectului | 1 pe brand |
| `GET /projects/{id}/prompts?group_mode=prompt&date_range…` | întrebările urmărite: text, subiect, semnul de brand | 1 la 1.000 de întrebări |
| `GET /projects/{id}/prompts/{întrebare}/results?date_range…&model_types[]=…` | răspunsurile unei întrebări în fereastră: text, poziție, sentiment | 1 pe întrebare |
| `GET /projects/{id}/prompts/{întrebare}/results/{rezultat}` | citările (`urls`) și brandurile (`brands`) unui răspuns | 1 pe răspuns nou cu citări sau branduri |

Plafon de siguranță: 6.000 de cereri pe rulare și client. Ce nu încape rămâne pentru rularea următoare (vezi „Reluarea”).

Nu se folosesc: metricile agregate ale furnizorului (`/brands/metrics`, `/sources`, scorurile din lista de întrebări: indicatorii produsului se calculează din răspunsuri, cu formulele din registrul de metrici), brandurile menționate dar neurmărite (`/brands/mentioned`) și rutele care scriu în SE Visible. Colectorul doar citește.

## Tabele și reguli

Aceleași tabele ca arhiva (decizia CF-20), cu `source_id` = conexiunea `sevisible` a brandului și `campaign_id` = UUID-ul proiectului.

| Tabel | Cheie (upsert) | Ce se scrie |
|---|---|---|
| `keyword_groups` | client, brand, conexiune, proiect, `group_id` | subiectele proiectului, ca grupuri: `group_id = 'sv-<id subiect>'`, numele subiectului |
| `keywords` | client, brand, conexiune, `keyword_id` | întrebările: `keyword_id` = id-ul întrebării, textul, `kind = 'ai_prompt'`, subiectul, semnul de brand al furnizorului |
| `ai_answers` | client, brand, platformă, `keyword_id`, zi, dispozitiv | răspunsul: text, stare, poziție, sentiment, citări |
| `ai_answer_originals` | răspuns | textul exact primit (audit, doar agenție) |
| `ai_citations` | …răspuns, `url` | paginile citate, în ordinea primită |
| `ai_brand_observations` | …răspuns, `observed_domain` | prezența brandului și a fiecărui competitor urmărit |

- **Arhiva nu se atinge și nu se dublează (CF-20).** Se scriu doar zile de după ultima zi scrisă pentru brand de o altă conexiune (în răspunsuri, citări sau prezențe). Citirea ei filtrează explicit pe `tenant_id` și `brand_id`.
- **Fereastra.** Ultimele 14 zile până ieri (Europe/Bucharest). La prima rulare a unui brand, până la 30 de zile în urmă, dar niciodată peste zilele arhivei. Ziua de azi intră doar când SE Visible o declară încheiată: apare în `check_dates`, proiectul e în starea `success`, iar `check.processed_percent` e 100 (decizia CF-30); un câmp lipsă înseamnă „nu se știe”, deci nu intră.
- **Ziua de azi, la cerere (decizia CF-31).** O rulare manuală cu opțiunea `include_today` ia ziua de azi și când verificarea ei e în curs (ziua apare în `check_dates`, dar nu e declarată încheiată). Se scrie ce e procesat până atunci, o notă spune procentul, iar ziua nu se numără ca acoperită în `sync_runs.coverage`. Rulările următoare o recitesc și adaugă ce lipsea, fără dubluri. Rularea programată nu poate cere asta: fluxul transmite opțiunea doar la `workflow_dispatch` fără `scheduled`.
- **Fără verificări în fereastră.** Dacă `check_dates` nu are nicio zi în fereastră, răspunsurile nu se cer (SE Visible ar refuza cu `400`, „No checks found for the given date range”) și rularea nu are eroare: o notă spune ultima zi verificată și, pentru ziua de azi, cât e procesat. Dacă `check_dates` lipsește din răspuns, răspunsurile se cer ca de obicei.
- **Ziua unui răspuns** e data din `created_at`, așa cum o dă furnizorul (fusul lui nu e documentat).
- **Un răspuns pe întrebare, platformă și zi.** E cheia tabelelor și unitatea tuturor ratelor. Dintre mai multe răspunsuri ale aceleiași zile (proiect săptămânal, cu trei răspunsuri pe verificare) rămâne primul: după numărul rulării (`request_number`), apoi după oră. Câte au rămas nesalvate apare ca notă în rulare. Un proiect cu mai multe locații se colectează doar pe prima (cea mai veche), cu notă.
- **Platformele (CF-22).** Doar cele patru ale produsului: `chatgpt` → `openai`, `google_gemini` → `gemini`, `perplexity`, `google_ai_overview`. Google AI Mode și Copilot nu se colectează și apar ca notă. Dispozitivul e `none` la toate.
- **Prezența brandului (CF-23).** `avg_position` > 0 → prezent (`brand_present`); `0` → absent (`brand_absent`); lipsă, negativ sau text → necunoscut (`technical_error`), niciodată „absent”. Un răspuns fără text e tot `technical_error`: se salvează, dar nu are citări sau prezențe și nu intră în numitorul ratelor.
- **Poziția** se scrie doar când e un număr întreg de la 1 în sus; valoarea primită rămâne în `rank_original`.
- **Sentimentul** e cel dat de furnizor pentru brandul principal (`positive`, `neutral`, `negative`); altceva rămâne NULL.
- **Textul afișat** e curățat de HTML și de linkuri `javascript:`; originalul rămâne în `ai_answer_originals`.
- **Citările:** doar adrese `http(s)`, o dată fiecare, cu poziția din lista primită. `is_own_domain` = domeniul brandului principal sau un subdomeniu al lui.
- **Competitorii** se țin pe domeniu (`observed_domain`), fiindcă așa îi leagă pagina de setul de competitori al brandului: domeniul din SE Visible trebuie să fie același cu cel din setul de competitori. Un competitor e prezent când el sau un alias al lui e printre brandurile răspunsului. Poziția și sentimentul competitorilor nu sunt date: rămân NULL. Un brand urmărit fără domeniu nu se poate lega și apare ca notă.
- **Subiectele (CF-21)** țin locul grupurilor. Identificatorul are prefixul `sv-`, ca să nu se confunde cu un grup al arhivei care are același număr; numele e cel din SE Visible. Filtrul de grup al paginii merge pe nume, deci un subiect cu același nume ca un grup din arhivă continuă seria lui.
- **Întrebările (CF-21)** au `kind = 'ai_prompt'`: nu sunt cuvinte de căutare, deci nu apar în lista de cuvinte, nu schimbă „sursa curentă a cuvintelor” și nu fac un termen de brand „urmărit”. O întrebare scoasă din proiect devine `archived` (doar după o listare reușită).
- **Valori absente:** rămân NULL; nimic nu se deduce (regula 8).
- **Tenant și brand:** fiecare scriere verifică `tenant_id` și `brand_id` înainte și după; fiecare citire filtrează explicit pe ele și verifică rândurile întoarse.

### Reluarea

Fiecare răspuns salvat poartă în `payload_hash` amprenta câmpurilor lui din listă (id, rulare, poziție, sentiment, text, oră, platformă). La rularea următoare, un răspuns cu aceeași amprentă nu se mai cere în detaliu și nu se rescrie; unul schimbat de furnizor (de exemplu, sentimentul apare mai târziu) se recitește. Citările și prezențele se scriu înaintea răspunsului: un răspuns salvat e un răspuns complet. Un răspuns al cărui detaliu nu a putut fi citit nu se scrie deloc și e luat de rularea următoare. Detaliile se cer de la ziua cea mai veche spre cea mai nouă.

După scriere, colectorul cheamă `refresh_ai_daily` pentru client și brand (totalurile zilnice ale paginii, decizia BM).

## Rulare

- `.github/workflows/sevisible-daily.yml`, în fiecare zi la 07:00 ora României prin programatorul extern (`server/scheduler/schedule.json`; oglinda din aplicație: `apps/web/src/lib/schedule.ts`). Cron de rezervă: 05:00 UTC.
- Rularea programată e oprită până când variabila GitHub `CONNECTOR_SEVISIBLE_ENABLED` e `true`. Rularea manuală (Actions → `sevisible-daily` → Run workflow) merge oricând.
- Local: `npm run collect:sevisible` (cere `SUPABASE_URL` și `SUPABASE_SERVICE_ROLE_KEY`).
- Fiecare brand are un `sync_run` cu `source = 'sevisible'`. `coverage.ai_answers` = zile cu toate răspunsurile salvate, din zilele în care SE Visible a verificat proiectul (`check_dates`). Apelurile se numără în `provider_api_calls`.

| Cod în `sync_runs.errors` | Înseamnă |
|---|---|
| `access_denied` | cheia a fost refuzată (`401`, cheia e marcată invalidă) sau nu are drept pe SE Visible (`403`) |
| `project_not_found` | proiectul din conexiune nu e în cont |
| `invalid_domain` | nici brandul principal, nici proiectul nu au un domeniu valid |
| `no_supported_engine` | proiectul nu urmărește niciuna dintre cele patru platforme ale produsului |
| `budget_exhausted` | plafonul de cereri s-a atins; restul răspunsurilor vin la rularea următoare |
| `rate_limited`, `server_error`, `network_error`, `unexpected_status` | o cerere nu a reușit nici după reîncercări (aceeași eroare pe mai multe întrebări apare o dată, cu numărul de apariții) |
| `invalid_payload` | un răspuns are altă formă decât cea așteptată; mesajul spune forma primită („Primit: …”): doar tipuri și nume de câmpuri, niciodată valori |
| `ai_originals_not_saved` | textele originale nu au putut fi scrise; răspunsurile sunt salvate |
| `ai_daily_not_refreshed` | totalurile zilnice nu au fost pregătite; cifrele rămân corecte, pagina se încarcă mai încet |
| `parser_note` | note: platforme sărite, răspunsuri în plus, zile rămase din arhivă, întrebări arhivate, branduri fără domeniu (nu schimbă starea rulării) |

## Teste

- `connectors/sevisible/sevisible.test.ts` (38): exemplele din documentație (`tests/fixtures/sevisible/docs-derived`), regulile de normalizare, colectarea cap-coadă pe o bază în memorie (arhiva neatinsă, a doua rulare fără detalii și fără rescrieri, răspuns schimbat, fără cheie, `401` și `403`, client demonstrativ, doi clienți cu chei diferite, detaliu eșuat, plafon atins, proiect săptămânal, mai multe locații, formă schimbată, lista proiectelor împachetată, proiect fără verificări în fereastră, ziua de azi doar când e încheiată, ziua în curs luată la cerere, opțiunea fluxului doar la rularea manuală).
- `supabase/tests/database/68_sevisible_prompts.test.sql`: indexurile pe zi ale celor trei tabele AI (căutarea arhivei); întrebările AI nu devin cuvinte de căutare; întrebarea, subiectul, citările și competitorii unui răspuns SE Visible în pagină; accesul între clienți.
- Coloanele rândurilor scrise de colector au fost comparate cu tabelele reale pe baza locală (toate există).

## De confirmat la prima rulare reală

**Prima rulare reală (30 dec. 2026)** s-a oprit înainte de orice cerere către SE Visible pentru branduri și înainte de orice scriere: căutarea ultimei zile din arhiva de citări (`ai_citations`, alt `source_id`, cea mai nouă zi) a depășit limita de timp a bazei (`57014`), fiindcă tabela nu avea index pe zi. Migrația `20261230090000_ai_citations_brand_crawl_idx.sql` îl adaugă (decizia CF-28). Lista proiectelor și cheia au fost acceptate; punctele de mai jos rămân de confirmat la rularea următoare.

**A doua rulare (30 dec. 2026, după CF-28)** a trecut de arhivă la toate cele cinci branduri: proiectul, brandurile, platformele, locațiile și întrebările au forma documentată (întrebările și subiectele s-au scris). Lista de răspunsuri a fost respinsă cu `422`: lista platformelor trebuie trimisă cu paranteze (`model_types[]`). Platformele `google_ai_mode` și `copilot` există în proiecte și rămân necolectate (CF-22).

**A treia rulare (30 dec. 2026, după CF-29):** parametrii au fost acceptați, dar lista de răspunsuri a fost refuzată cu `400`, „No checks found for the given date range”: proiectele erau abia adăugate, fără nicio verificare până ieri. De aici regulile „Fără verificări în fereastră” și ziua de azi (CF-30).

1. Forma reală a răspunsurilor și a parametrilor (`date_range[0][from]`, cheile repetate) și dacă 30 de zile încap într-o cerere de rezultate. La SE Ranking două rute au venit altfel decât în documentație (15 dec. 2026), așa că lista proiectelor se citește și împachetată (`items`, `data`, `projects`), atât în colector, cât și la alegerea proiectului din aplicație; acolo un răspuns cu altă formă spune ce câmpuri au venit (doar nume).
2. `avg_position` al unui singur răspuns: exemplul documentat are `1.5`. Dacă valorile reale nu sunt întregi, poziția rămâne goală (prezența și ratele nu depind de ea).
3. Dacă textul din lista de rezultate e complet (colectorul îl ia din listă; detaliul e cerut doar pentru citări și branduri).
4. Dacă brandurile unui răspuns poartă id-ul brandului sau al aliasului, și dacă domeniile competitorilor din SE Visible coincid cu cele din setul de competitori al brandului.
5. Fusul orar al lui `created_at` și ora la care se termină verificarea zilei (colectarea de la 07:00 citește până ieri).
6. Dacă România și limba română sunt disponibile ca locație de proiect (nu apar în listele documentate).
7. Limita de cereri a SE Visible și câte cereri consumă un cont întreg într-o rulare.
8. Dacă lista de rezultate e stabilă de la o zi la alta (altfel amprentele se schimbă și detaliile se recitesc; plafonul de cereri limitează efectul).
9. Cât de des verifică proiectul (zilnic sau săptămânal). Canalul „Răspunsuri AI” din „Starea datelor” numără acoperirea pe săptămâni și are frecvența „Zilnic (măsurare săptămânală)” (moștenite de la sursa veche, decizia BK-3); cu verificări zilnice rămân corecte, dar mai grosiere decât datele, și se pot revedea printr-o decizie de produs.
