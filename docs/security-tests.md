# Teste de securitate: izolare pe tenant și brand

Se rulează din nou înainte de lansare și după orice migration care adaugă tabele, view-uri, funcții, bucket-uri sau exporturi.

## Cum rulez

Necesită Docker (OrbStack) și Supabase CLI. Rulează **doar pe Supabase local**: scriptul refuză alt `API_URL`.

```bash
supabase start
npm run test:security
```

Scriptul (`scripts/test-security.sh`) face patru pași:
1. `supabase db reset`: migrații și seed-ul de test (`supabase/tests/seed/seed.sql`);
2. pgTAP (`supabase/tests/database/*.test.sql`);
3. pornește `supabase functions serve source-credentials` în fundal (oprit la final);
4. atacuri prin API și pe Edge Function (`tests/security/*.test.mjs`, `node --test --test-concurrency=1`), cu JWT-uri semnate local pentru utilizatorii din seed. Fișierele rulează **secvențial**, pentru că modifică aceeași bază (revocări, tokenuri, contoare); rulate în paralel, dau eșecuri false.

**Verificarea gărzilor prin mutații:**

```bash
npm run test:guards
```

`scripts/test-guard-mutations.sh` aplică pe rând câte o mutație care slăbește o protecție, rulează testul pgTAP care ar trebui s-o prindă și iese cu eroare dacă testul trece. La final resetează baza locală. Vezi secțiunea M.

## Date de test

| Tenant | Branduri | Utilizatori |
|---|---|---|
| T1 `1000…0001` | 1A `2000…0011`, 1B `2000…0012` | admin T1 · strategist T1 (acces 1A) · account T1 (acces 1B) · client T1 (acces 1A) · client fără acces |
| T2 `1000…0002` | 2A `2000…0021`, 2B `2000…0022` | admin T2 · strategist T2 (acces 2A) |

## Excepții aprobate

### E1. Funcții server în `public` (aprobată 7 oct 2026)

Garda inițială interzicea orice funcție în `public` și orice SECURITY DEFINER care returnează date. Excepție pentru credențialele din Vault:

| Funcție | Returnează | Cine o apelează |
|---|---|---|
| `set_source_token(actor, connection, token)` | starea (`unverified`) | Edge Function `source-credentials` |
| `get_source_token(connection)` | **tokenul decriptat** | worker-ul, Edge Function (validare) |
| `record_source_validation(connection, ok, error)` | starea | Edge Function, worker |

Condiții, verificate de teste:
- `anon`, `authenticated` și `PUBLIC` nu au EXECUTE (A10, A11, V1, B8).
- Fiecare funcție din `public` e într-o listă explicită în `04_security_inventory.test.sql`. O funcție nelistată pică testul.
- Corpul fiecărei funcții verifică singur că apelantul e `service_role` (claim JWT **și** rolul de bază de date), nu se bazează doar pe GRANT (V3, plus verificare prin mutație).
- `set_source_token` verifică în corp că actorul e `agency_admin` activ în tenantul conexiunii (V4).
- `get_source_token` verifică faptul că secretul are numele `source_connection:<id>` al conexiunii cerute; o referință mutată spre secretul altei conexiuni e refuzată (V8).

### E2. `metric_definitions` fără `tenant_id` (aprobată 7 oct 2026)

Registrul de metrici e al produsului, nu al unui client: aceleași definiții pentru toți tenanții. Personalizarea per client va sta în `dashboard_configs`.
- Citire: orice utilizator cu sesiune (`(select auth.uid()) is not null`), nu `anon` (06: A1, A2).
- Scriere: doar prin migrație. Politicile pentru INSERT, UPDATE și DELETE sunt `false`, iar un trigger refuză UPDATE și DELETE chiar și pentru owner: versiunile sunt imutabile (06: D2).
- Registrul nu conține date de client.

### E3. Schema `metrics` executabilă de `authenticated` (aprobată 7 oct 2026)

Funcțiile de calcul al metricilor sunt pure: primesc definiția și observațiile ca `jsonb` și nu citesc tabele. De aceea `authenticated` le poate executa fără risc de acces la date. Garda A15 cere: IMMUTABLE sau STABLE, fără SECURITY DEFINER, `search_path` gol, nicio referință la tabele sau view-uri, nicio relație în schemă, fără EXECUTE pentru `anon`. Schema nu e expusă prin API (`PGRST_DB_SCHEMAS = public,graphql_public`).

### E4. `create_competitor_set_version` executabilă de `authenticated` (aprobată 8 oct 2026)

Singura funcție din `public` apelabilă de utilizatori. Creează atomic o versiune nouă a setului de competitori (set + membri), pentru că `competitor_sets` și `competitor_set_members` sunt imutabile și două insert-uri separate puteau lăsa un set efectiv fără membri.

- **SECURITY INVOKER**, nu DEFINER: rulează cu drepturile apelantului, deci RLS (`competitor_sets_insert`, `competitor_set_members_insert`) rămâne autoritatea; funcția nu poate scrie nimic ce politicile nu permit. Nu primește actor din exterior: `created_by = auth.uid()`. Garda A10 (nicio funcție DEFINER executabilă de clienți) rămâne neschimbată. Nu e nevoie de Edge Function.
- Verificarea explicită din corp (`private.has_brand_role`, agency_admin sau strategist) există pentru mesaje clare în română; brand inexistent, brand străin și rol insuficient dau **același** răspuns (fără oracol de existență).
- Concurența: `pg_advisory_xact_lock` pe brand serializează apelurile, deci `max(version)+1` nu poate produce aceeași versiune de două ori, iar două „prime versiuni” concurente nu pot începe amândouă în trecut (verificarea datei stă după lock).
- Data din trecut (23 nov. 2026): doar prima versiune a brandului o poate avea. Înainte de ea nu exista nicio comparație văzută, deci nimic nu se rescrie; versiunile următoare rămân de azi înainte.
- Auditul: triggerele existente scriu în `audit_events` un rând pentru set și câte unul pentru fiecare membru, cu actorul din JWT, în aceeași tranzacție.
- `anon` și `PUBLIC` nu au EXECUTE (A11/E4). Garda A11 admite exact această funcție pentru `authenticated`; orice altă funcție din `public` executabilă de clienți pică testul.

**Contractul pentru UI** (`supabase.rpc('create_competitor_set_version', …)`):

| Parametru | Tip | Note |
|---|---|---|
| `p_brand_id` | uuid | brandul; tenantul se deduce din brand |
| `p_effective_from` | date (ISO `YYYY-MM-DD`) | ≥ azi în Europe/Bucharest; **prima versiune** a brandului poate începe în trecut, dar nu înainte de 2020-01-01 (migrația `20261123180000`, Z-1); unic per brand |
| `p_note` | text sau null | tăiată; maximum 1000 de caractere; gol → null |
| `p_members` | jsonb, listă de 1–10 obiecte `{ "name": text, "domain"?: text, "color"?: "#RRGGBB", "listening_keywords"?: text[], "social_handles"?: text[], "ads_advertiser_ids"?: text[] }` | ordinea din listă devine `sort_order`; cele trei liste din deciziile Y (23 nov. 2026) sunt opționale |

Răspuns: un rând `{ competitor_set_id, version, effective_from, member_count }`.

Normalizări: `name` tăiat (maximum 120 de caractere), unic fără deosebire de majuscule; `domain` lowercase, fără schemă, utilizator, port, cale, query sau fragment, gol → null; `color` gol → null. `listening_keywords`: cel mult 10 cuvinte, tăiate, 1–200 de caractere, fără duplicate; un cuvânt (sau, la lista goală, numele competitorului) aparține unui singur competitor din set. `social_handles`: cel mult 10, fără @ și cu litere mici, 1–100 de caractere fără spații, fiecare la un singur competitor. `ads_advertiser_ids`: cel mult 10, cu majuscule, forma `AR` + cifre, fiecare la un singur competitor. Constrângerile tabelului le verifică și la o scriere directă.

Erori (`error.code` PostgREST = SQLSTATE, `error.message` în română, afișabil direct):

| SQLSTATE | Cazuri |
|---|---|
| `42501` | „Nu ai dreptul să creezi o versiune a setului de competitori pentru acest brand” (fără sesiune, rol altul decât agency_admin/strategist, fără acces la brand, alt tenant, brand inexistent) |
| `22023` | dată lipsă, în trecut (cu excepția primei versiuni) sau înainte de 2020-01-01; notă prea lungă; membrii nu sunt listă; mai puțin de 1 sau mai mult de 10 membri; nume lipsă, gol, prea lung sau duplicat; domeniu sau culoare invalide. Mesajele pe membru încep cu „Membrul N”. |
| `23505` | există deja o versiune cu aceeași `effective_from` |

Orice eroare anulează toată tranzacția: nu rămâne set parțial. Versiunile existente nu se modifică. O versiune cu `effective_from` mai mică decât a unei versiuni viitoare existente primește totuși numărul următor (versiunea efectivă se alege după dată, nu după număr).

### E5. Crearea unui client de către orice `agency_admin` activ (aprobată 12 oct 2026)

Decizia D-1 din `docs/decisions.md`. Până la 12 oct, `tenants_insert` era `with check (false)` (clienții se creau doar cu service role). Migrația `20261012090000_tenant_creation.sql`:

- **Cine:** `authenticated` primește `INSERT (id, slug, name)` pe `tenants`. Politica cere un rol `agency_admin` nerevocat într-un tenant activ (prin `private.has_role`, deja în lista A10). Statusul nu se alege: coloana nu are grant, iar politica cere `active`.
- **Creatorul devine `agency_admin`** în tenantul nou prin triggerul `tenants_add_creator` (`private.add_tenant_creator`, SECURITY DEFINER, `search_path` gol, returnează `trigger`, neexecutabil de `anon`/`authenticated`). Actorul e `auth.uid()`, nu un parametru. O inserție cu service role (fără utilizator) nu creează membership.
- **Neschimbat:** nimeni nu se poate adăuga într-un tenant existent; brandurile, accesul și conexiunile rămân pe politicile existente (`agency_admin` al tenantului). Lista A10/A11 de funcții executabile de clienți e aceeași.
- **Riscul acceptat:** un `agency_admin` al oricărui client (de regulă oameni AdSymphony) poate crea clienți noi, goi, în care doar el are acces. Nu poate vedea sau modifica alți clienți. Ștergerea nu există (doar arhivare prin `status`).
- **Teste:** `11_tenant_creation.test.sql` (H1–H6): roluri respinse, anon, status impus, creare și membership, unicitatea slug-ului, izolare față de alți admini, admin revocat, service role, audit, arhivarea și restaurarea brandurilor.

### E6. `rotate_source_token` (aprobată 12 oct 2026)

Funcție `SECURITY DEFINER` în `public`, executabilă **doar de service_role** (verificat în corp cu `assert_service_role`, ca E1). Workerul salvează tokenul reînnoit de furnizor (TikTok). Restricții: doar conexiunile `google_ads_account` și `tiktok_account`; starea credențialului nu se schimbă; auditul e `actor_type = worker`, `action = credential_refreshed`. Lista aprobată din `04_security_inventory.test.sql` o include explicit. Teste: `14_oauth.test.sql` (K2).

### E7. Funcția `oauth` fără verificarea JWT la poartă (aprobată 12 oct 2026)

Întoarcerea de la Google / TikTok nu are JWT, deci `verify_jwt = false`. Compensări: pornirea verifică sesiunea și rolul `agency_admin` în handler; `state` aleatoriu de 32 de octeți, păstrat doar ca hash, legat de client, furnizor și utilizator, valabil 10 minute și revendicat atomic o singură dată; PKCE la Google; rolul se reverifică la întoarcere; răspunsul e doar un redirect fix spre `APP_BASE_URL`, fără token. `oauth_states` nu e accesibil lui `authenticated` sau `anon` (K1). Teste: `supabase/functions/oauth/handler.test.ts`.

### E8. Poarta de metrici pentru ecranele de brand (aprobată 12 oct 2026)

Migrația `20261012180000_brand_metrics_rpc.sql`, decizia D-11.

- `public.brand_metrics` și `public.brand_metric_trends`: executabile de `authenticated`, **SECURITY INVOKER**. Verifică în corp `has_brand_access`; brand străin, brand inexistent și lipsa sesiunii dau **același** răspuns (42501). Datele vin din view-urile de observații prin RLS-ul apelantului; UI-ul trimite doar chei, perioadă și brand, iar formulele rămân în `metrics` (regula 4).
- `private.compute_metric_snapshot` și `private.metric_observations`: executabile de `authenticated`, tot SECURITY INVOKER (citesc prin RLS). `metric_observations` acceptă doar view-urile din allowlist.
- `private.brand_source_connected` și `private.brand_source_query_ok`: SECURITY DEFINER, întorc **doar boolean** și răspund `false` fără acces la brand (fără oracol). Sunt necesare pentru că `source_connections` și `sync_runs` sunt vizibile prin RLS doar agenției, iar un client trebuie totuși să vadă metricile brandului său.
- Același regim pentru ecranele de brand care au urmat (D-12 … D-15): `brand_paid`, `brand_mentions`, `brand_mention_sentiment`, `brand_insights`, `brand_traffic_channels`, `brand_clarity_devices`, `brand_search_keywords`, `brand_landing_pages`, `brand_ai_*`, `brand_competition`, `brand_competition_gaps`, plus utilitarele private INVOKER `competition_registry_cell`, `ai_check`, `ai_scope`, `ai_engine_db`, `ai_engine_ui`, `ai_outcome`.
- **AO (3 dec. 2026):** `brand_index_status` a fost înlocuită cu aceeași semnătură și același regim (INVOKER, `has_brand_access` în corp, fără permisiuni noi); a primit filtrul explicit pe `tenant_id` lângă `brand_id` (regula 3), pe care versiunea dinainte îl lăsa în seama RLS. Funcțiile pure `metrics.crawl_age_days` și `metrics.crawl_age_bucket` nu citesc niciun tabel și nu sunt deschise pentru `anon`. Teste: `42_index_crawl_freshness.test.sql` (S1: alt client, alt brand al aceluiași client, client fără acces și anon primesc 42501; brandul 1B își vede doar pagina lui), plus `27_stage3_indexing.test.sql`, neschimbat.
- **AT (3 dec. 2026):** `brand_portfolio_status` și `brand_insights_summary` intră în același regim: INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, parametri validați înainte de orice citire. Citesc analizele și acțiunile prin RLS-ul cititorului (clientul nu numără acțiunile doar propuse) și, pentru stare, refolosesc `brand_metrics`. Portofoliul le cheamă o dată pe brand. O variantă care citea toate brandurile cititorului într-o singură funcție (`portfolio_summary`) a picat garda A11 și **nu** a fost adoptată: inventarul nu a primit nicio excepție nouă (decizia AT-1). Cele două funcții noi din schema `metrics` (`action_state`, `portfolio_trend`) sunt pure și trec garda A15. Testul `47_portfolio_insights_summary.test.sql` acoperă accesul pe roluri, pe brand și pe tenant.
- **AS (3 dec. 2026):** `brand_competition_channels` intră în același regim: INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id` la fiecare citire, perioadă validată înainte de orice interogare. Citește seturile de competitori, observațiile din răspunsurile AI și comparația profilurilor publice prin RLS-ul cititorului și refolosește `brand_competition` (aceeași poartă). `private.competitor_social` a primit două chei în răspuns (`posts`, `engagement`), cu aceeași semnătură și aceleași permisiuni; nicio permisiune și nicio politică nu se schimbă. Teste: `46_competition_channels.test.sql` (P1: client fără acces la brand, brand al aceluiași client la care utilizatorul nu are acces, alt client, fără sesiune, perioadă invalidă) și inventarul din `04_security_inventory.test.sql`.
- **AW (3 dec. 2026):** `private.ai_brand_measured_at` și `private.ai_realign_competitor_dates` sunt funcții de întreținere, nu RPC-uri: stau în `private`, sunt INVOKER și nu pot fi executate de `anon` sau `authenticated` (testul `48_ai_competitor_dates.test.sql`, V3). Prima filtrează explicit pe `tenant_id` și `brand_id`; realinierea nu compară niciodată rânduri din branduri diferite (testul R1, cu două branduri ale aceluiași client și un brand al altui client). View-ul `ai_metric_observations` rămâne `security_invoker`. Nicio permisiune nouă și nicio excepție nouă în inventar.
- **AR (3 dec. 2026):** `brand_paid_breakdown` intră în același regim: INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, perioadă, platformă și limită (1–500) validate înainte de orice interogare. Citește doar `paid_daily`, al cărui RLS se aplică cititorului; nicio permisiune și nicio politică nu se schimbă. Teste: `45_paid_breakdown.test.sql` (S1: alt brand al aceluiași client, brandul altui client, client fără acces și anon primesc 42501; fiecare brand își vede doar campaniile lui).
- **AQ (3 dec. 2026):** `brand_social_followers` și `brand_social_timing` intră în același regim: INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, perioadă și platformă validate înainte de orice interogare. `brand_social` a fost înlocuită cu aceeași semnătură și același regim, fără permisiuni noi; a primit filtrul explicit pe `tenant_id` (regula 3). Citesc doar `social_daily` și `social_posts`, al căror RLS se aplică cititorului. Funcțiile pure `metrics.publish_weekday` și `metrics.publish_slot` nu citesc niciun tabel și nu sunt deschise pentru `anon`. Teste: `44_social_followers_timing.test.sql` (S1: alt brand al aceluiași client, brandul altui client, client fără acces și anon primesc 42501; fiecare brand își vede doar rândurile lui), plus `20_brand_social.test.sql`, neschimbat.
- **AY (3 dec. 2026):** `brand_data_status` intră în același regim (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`) și are o poartă în plus: `has_brand_role` cu rolurile de agenție, deci `client_viewer` primește `42501` chiar pe brandul lui. Din erorile colectărilor întoarce doar `code` și `dimension`, niciodată mesajul furnizorului. Testul `49_brand_data_status.test.sql`, A1–A7: strategist pe brand alocat și refuzat pe altul, account, client refuzat, client fără acces, admin din alt tenant, anonim, INVOKER și `anon` fără drept de execuție. Nicio permisiune existentă nu s-a schimbat.
- **AZ (3 dec. 2026):** tabelă nouă, `domain_types`, cu `tenant_id`, `brand_id` și FK compus, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (38 de politici în R1), scriere doar pentru `agency_admin` și `strategist` cu acces la brand, `created_by` = utilizatorul curent la inserare, doar `type` modificabil (A7), `anon` fără niciun drept. `brand_ai_domain_types` intră în regimul E8 și are, ca `brand_data_status`, poarta rolurilor de agenție (`client_viewer` primește `42501`). `brand_ai_cited_sources` rămâne în E8, cu `p_kind` în semnătură. `private.ai_cited_domains` e INVOKER și intră în lista funcțiilor private executabile de `authenticated` (A10). Funcțiile noi din `metrics` sunt pure (A15). Testul `50_domain_types.test.sql`, W1–W8 și D1–D7: strategist pe brand alocat și refuzat pe altul, account și client fără drept de scriere, client fără acces și admin din alt tenant fără nicio citire, anonim refuzat, domeniul și brandul unui rând nu se pot schimba. Nicio permisiune existentă nu s-a schimbat.
- **BL (7 dec. 2026):** nicio tabelă, nicio politică și niciun drept nou. `ai_metric_observations` e rescrisă cu aceleași coloane și aceleași rezultate; rămâne INVOKER, deci citește prin RLS-ul utilizatorului, iar drepturile (`authenticated` da, `anon` nu) sunt cele dinainte. Un index nou pe `ai_brand_observations` și `jit = off` pe `private.metric_observations` (INVOKER, `search_path` fix, ca înainte). Limita de timp a cererilor nu se ridică. Teste: `58_ai_metric_observations_pushdown.test.sql` (BL1: clientul nu vede observațiile brandului la care nu are acces, citarea proprie a altui brand nu contează; BL3: vederea INVOKER, drepturile neschimbate).
- **BM (7 dec. 2026):** trei tabele noi, `ai_answer_daily`, `ai_cited_domain_daily` și `ai_daily_pending`, cu `tenant_id`, `brand_id` și FK compus, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (47 de politici în R1), scriere interzisă utilizatorilor autentificați (`false`), nimic pentru `anon`. Le scrie doar `refresh_ai_daily`, care e INVOKER, executabilă doar de `service_role` (în lista A10, în afara listei pentru `authenticated`), verifică explicit că brandul aparține clientului primit și filtrează pe `tenant_id` și `brand_id` la fiecare instrucțiune (regula 3). Marcajele le scriu triggere pe `ai_answers` și `ai_citations`; funcțiile lor stau în `private` și nu pot fi executate de `public`, `anon` sau `authenticated`. Funcțiile de numărare `private.ai_answer_daily_live`, `private.ai_cited_domain_daily_live` și `private.ai_scope_daily` sunt INVOKER, cu `search_path` gol (adăugate în lista A11), iar vederile `ai_answer_daily_current` și `ai_cited_domain_daily_current` sunt `security_invoker` (A8): și totalurile, și rândurile brute ale zilelor marcate se citesc prin RLS-ul utilizatorului, deci un client nu vede nici totalurile, nici marcajele altui brand. Testat în `59_ai_daily_totals.test.sql` (BM5: client, alt client, `anon`, scriere refuzată; BM2: brandul altui client refuzat cu `22023`). Nicio permisiune existentă nu a fost schimbată.
- **BN (7 dec. 2026):** rezultatele citirilor se păstrează în memoria paginii (`apps/web/src/data/cache.ts`), nu pe server și nu în stocarea browserului (`localStorage`, `sessionStorage`, IndexedDB rămân neatinse; test). Fiecare sesiune are memoria ei: `CachedDataProviders` creează una nouă la schimbarea utilizatorului, a rolului sau la ieșirea din cont, deci un răspuns primit de un utilizator nu poate fi dat altuia pe același calculator (test `DataProvidersContext.test.tsx`). Nu există cache comun (Cloudflare sau altul): fiecare răspuns vine tot prin RLS, cu sesiunea celui care îl cere. Erorile, inclusiv refuzul de acces (`42501`), nu se păstrează. Limită cunoscută, aceeași ca la o pagină lăsată deschisă: după retragerea accesului unui utilizator, ce a încărcat deja poate rămâne pe ecran cel mult o oră, până la următoarea cerere, care e refuzată de server. Nicio permisiune și nimic din bază nu se schimbă.
- **BP (7 dec. 2026):** nicio tabelă, nicio politică și niciun drept nou. `ai_citations` primește coloana generată `domain` și un index; RLS-ul tabelei e cel dinainte și acoperă și coloana nouă. `brand_competition` și `brand_competition_gaps` sunt rescrise cu aceleași semnături și aceleași rezultate; rămân INVOKER, cu `search_path` gol (gardă în migrație), deci citesc totalurile, observațiile și citările prin RLS-ul utilizatorului, iar fiecare interogare filtrează explicit pe `tenant_id` și `brand_id` (regula 3). Limita de timp a cererilor nu se ridică. Teste: `60_competition_ai_speed.test.sql` (BP6: administratorul altui client primește `42501` la ambele funcții și nu vede nicio citare, nici prin coloana nouă; BP5: indexul e folosit de un utilizator autentificat; BP7: funcțiile INVOKER, coloana nu poate fi scrisă).
- **BV (9 dec. 2026):** `brand_setup_gaps` intră în același regim ca `brand_data_status`: INVOKER, `has_brand_access` în corp, poarta rolurilor de agenție (`client_viewer` primește `42501` chiar pe brandul lui), filtru explicit pe `tenant_id` și `brand_id` la fiecare citire, `anon` fără drept de execuție. Nu citește nimic din erorile colectărilor. Testul `61_brand_setup_gaps.test.sql`, A1–A7: strategist pe brand alocat și refuzat pe altul, account, client refuzat, client fără acces, admin din alt tenant, anonim, INVOKER, `anon` fără drept de execuție și `stable`. Nicio permisiune existentă nu s-a schimbat. **BW (9 dec. 2026):** corpul funcției primește un element nou (`competitor_no_domain`), prin `create or replace`; semnătura, drepturile și porțile rămân aceleași, iar A1–A7 rulează pe funcția nouă.
- **CC (10 dec. 2026):** nicio tabelă și nicio politică nouă. `brand_mention_platforms` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, `anon` fără drept de execuție) și în inventarul funcțiilor aprobate; `brand_mentions` își păstrează semnătura și drepturile și întoarce în plus `platforms`. Testul `64_mention_platforms.test.sql` verifică accesul (alt brand, alt client, client fără acces, anon) și că numerele pe platformă sunt doar ale brandului cerut.
- **CF, etapa 2 (14 dec. 2026):** nicio tabelă și nicio politică nouă. Colectorul SE Ranking (`connectors/seranking`) rulează doar în worker, cu service role: cheia API se citește din Vault prin `get_source_token` și ajunge doar în antetul cererii, niciodată în URL, în `sync_runs` sau în jurnal; fiecare citire a lui filtrează explicit pe `tenant_id` și `brand_id` și verifică rândurile întoarse, iar fiecare scriere trece prin `upsertScoped`. Două ajutoare noi în `private`, ambele INVOKER (citesc prin RLS-ul apelantului) și neexecutabile de `anon`: `ai_question` și `brand_keyword_source`; au intrat în inventarul A10. Cititorii rescriși (`brand_search_keywords`, `search_share`, `brand_terms_status`, `brand_ai_answers`, `brand_ai_answer`, `brand_competition_gaps`) păstrează poarta `has_brand_access` și filtrele lor; migrația le schimbă doar legătura cu `keywords`, cu gardă pe textul sursei. Teste: secțiunea „CF, etapa 2” de mai jos.
- **CF, etapa 4 (14 dec. 2026):** conectarea SE Ranking și SE Visible din aplicație, fără schemă nouă. Cheia API pleacă o singură dată din formular (câmp parolă, golit după salvare) spre funcția server `source-credentials` și ajunge în Vault; nu apare în niciun răspuns, în adresa vreunei cereri sau în jurnal. Testul cheii și listarea proiectelor sunt doar pentru `agency_admin` al clientului, doar pe conexiunea de client `seranking_account` (o conexiune de brand sau cheia altui furnizor → `422`, fără cerere), numărate în `provider_api_calls` și limitate pe zi. Din răspunsul furnizorului ies doar ID-ul, domeniul și titlul proiectelor; un ID care nu e număr, respectiv UUID, e sărit. `403` de la SE Visible nu marchează cheia invalidă. Teste: `supabase/functions/source-credentials/discover.test.ts`, `handler.test.ts` (grupul „SE Ranking și SE Visible”), `apps/web/src/screens/admin/SitePage.test.tsx`.
- **CF, etapa 3 (14 dec. 2026):** o coloană nouă, `keywords.kind` (`search` / `ai_prompt`), fără tabelă și fără politică nouă: întrebările SE Visible stau sub același RLS ca restul cuvintelor brandului. `private.brand_keyword_source` rămâne INVOKER și numără doar cuvintele de căutare. Colectorul SE Visible (`connectors/sevisible`) rulează doar în worker, cu service role și cu cheia contului SE Ranking din Vault (doar în antet); fiecare citire filtrează explicit pe `tenant_id` și `brand_id` și verifică rândurile întoarse; fiecare scriere verifică rândurile înainte și după. UUID-ul proiectului, id-ul întrebării și id-ul răspunsului sunt validate înainte să ajungă în adresa cererii. Textul răspunsurilor e curățat de HTML și de linkuri `javascript:` înainte de salvare. `401` marchează cheia invalidă; `403` nu. Teste: secțiunea „CF, etapa 3” de mai jos.
- **CF (14 dec. 2026):** nicio tabelă și nicio politică nouă; SEOmonitor iese din produs. Poarta `private.brand_source_connected` acceptă pentru `seranking` și `sevisible` o conexiune activă a brandului sau date deja colectate; cititorii paginilor rămân INVOKER, cu `has_brand_access` și filtrele explicite pe `tenant_id` și `brand_id` neschimbate (migrația le rescrie corpul doar în textul sursei, cu gardă). Vederile `source_status`, `source_freshness` și `source_dataset_days` rămân `security_invoker`; `source_freshness` are în plus coloana `archive_only`. `private.retire_seomonitor_connections()` (INVOKER, `search_path` gol; o rulează doar migrația, ca proprietar) arhivează conexiunile SEOmonitor și le șterge tokenurile din Vault; nu e executabilă de `authenticated`, `anon` sau `service_role`. Funcția `source-credentials` nu mai testează și nu mai listează conturi SEOmonitor, iar propunerile de competitori citesc `ai_brand_observations` cu filtru pe `tenant_id` și `brand_id`. Teste: secțiunea CF de mai jos.
- **BZ (10 dec. 2026):** `brand_metric_change_driver` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, `anon` fără drept de execuție); o pot chema toți cei cu acces la brand, inclusiv `client_viewer`, fiindcă întoarce doar un canal de trafic și cifrele lui. `metric_drop_candidates` e INVOKER și executabilă doar de `service_role`: dă explicit clientul și brandul fiecărui calcul și nu primește niciun identificator de la apelant. `private.compute_metric_snapshot_for` (miezul lui `compute_metric_snapshot`) și `private.metric_change_driver` sunt INVOKER și citesc prin RLS-ul apelantului; `service_role` a primit drept de execuție pe ele și pe `private.metric_observations`, doar pentru regula alertei. `ops_notifications` acceptă tipul `metric_drop` (fără `sync_run`, cu brand, metrică și săptămână); politicile RLS ale tabelei nu s-au schimbat: citire doar `agency_admin`, scriere doar `service_role`. Workerul verifică în `brands` perechea client–brand a fiecărui candidat înainte de scriere. Fluxul `ci` (verificările de la fiecare PR) nu are `environment` și nu citește secrete. Teste: `62_change_driver_drop_alerts.test.sql`, `connectors/orchestrator/drop-alerts.test.ts` și, prin API, `tests/security/refresh-status.test.mjs` (G4).
- **BF (4 dec. 2026):** nicio tabelă și nicio politică nouă. `brand_mention_source_types` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`) și în inventarul funcțiilor din `04_security_inventory`. O funcție nouă în `metrics` (`mention_source_type`), pură (A15). Teste: `56_mention_source_types.test.sql` (alt brand al aceluiași client, alt client, client fără acces, `anon`).
- **BE (4 dec. 2026):** tabelă nouă, `mention_reviews` (jurnalul revizuirilor de sentiment), cu `tenant_id`, `brand_id` și FK compuse spre brand și spre mențiune, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (43 de politici în R1), inserare doar pentru `strategist` și `agency_admin` pe brand (decizia AU-1), modificarea și ștergerea refuzate; `anon` fără niciun drept. Dreptul de inserare e pe trei coloane (`brand_id`, `mention_native_id`, `sentiment`): clientul de pe rând, autorul și momentul nu se pot trimite. Triggerul `private.apply_mention_review` e SECURITY DEFINER (politica de UPDATE de pe `mentions` rămâne `false` pentru utilizatori, neschimbată), cu `search_path` gol, neapelabil direct; verifică el însuși utilizatorul și rolul înainte de a căuta mențiunea (cine nu revizuiește primește același refuz și pentru o mențiune inexistentă), citește mențiunea cu filtru explicit pe `tenant_id` și `brand_id` și ia `tenant_id` de pe mențiune, nu de la apelant. Jurnalul e doar de adăugare, inclusiv pentru service role. `brand_mention_review_summary` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe client și brand) și în inventarul funcțiilor din `04_security_inventory`; `brand_listening_overview` e modificată pe loc (o coloană din baza mențiunilor), cu același regim și aceleași drepturi. O funcție nouă în `metrics` (`review_delay_seconds`), pură (A15). `private.reviewer_roles()` nu a fost deschisă utilizatorilor: politica și funcția scriu rolurile explicit. Teste: `55_mention_reviews.test.sql` (rolul `account`, clientul, clientul fără acces, alt brand al aceluiași client, alt client, workerul, `anon`; coloanele care nu se pot trimite; jurnalul nu se modifică).
- **BG (4 dec. 2026):** tabelă nouă, `ai_crawler_access` (ce spune robots.txt despre roboții AI), cu `tenant_id`, `brand_id` și FK compus spre brand, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (44 de politici în R1), iar inserarea, modificarea și ștergerea din aplicație sunt refuzate (scrie doar workerul). `brand_ai_crawler_access` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`) și în inventarul funcțiilor din `04_security_inventory`. Trei funcții pure noi în `metrics`. Colectorul verifică `tenant_id` și `brand_id` la fiecare scriere (`upsertScoped`, `startSyncRun`) și nu folosește niciun secret de furnizor. Cererea către site e protejată: doar https, doar nume de domeniu publice, adresele private refuzate și după redirecționări (testat în `connectors/robots/robots.test.ts`). Teste: `57_ai_crawler_access.test.sql`.
- **BD (3 dec. 2026):** tabelă nouă, `web_device_daily`, cu `tenant_id`, `brand_id` și FK compus, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (42 de politici în R1), iar inserarea, modificarea și ștergerea refuzate pentru `authenticated` (scrie doar workerul, cu service role și cu filtrul explicit de client și brand din `upsertScoped`); `anon` fără niciun drept. `brand_traffic_devices` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id` la fiecare citire, inclusiv din `web_daily`) și în inventarul funcțiilor din `04_security_inventory`. Două funcții noi în `metrics` (`device_group`, `key_event_sessions`), pure, fără acces la tabele (A15). Teste: `54_traffic_devices_funnel.test.sql` (alt brand al aceluiași client, alt client, client fără acces, `anon`, nimeni nu scrie din aplicație).
- **BC (3 dec. 2026):** tabelă nouă, `sitemap_checks`, cu `tenant_id`, `brand_id` și FK compus, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (41 de politici în R1), iar inserarea, modificarea și ștergerea refuzate pentru `authenticated` (scrie doar workerul, cu service role și cu filtrul explicit de client și brand din `upsertScoped`); `anon` fără niciun drept. Trei coloane noi pe `index_inspections` (`rich_results_checked`, `rich_results_verdict`, `rich_results_types`), fără drepturi noi: tabela rămâne scrisă doar de worker. `brand_index_status` e re-creată cu aceeași semnătură, același regim E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, inclusiv la citirea din `sitemap_checks`) și aceleași drepturi; nicio funcție nouă în `public`, deci inventarul rămâne neschimbat. Trei funcții noi în `metrics` (`sitemap_state`, `json_count`, `json_time`), pure, fără acces la tabele (A15). Teste: `53_sitemaps_rich_results.test.sql` (client fără acces, alt brand, alt client, `anon`, nimeni nu scrie din aplicație).
- **BB (3 dec. 2026):** tabelă nouă, `annotations`, cu `tenant_id`, `brand_id` și FK compus, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (40 de politici în R1), inserare și ștergere pentru `agency_admin`, `strategist` și `account` cu acces la brand (aceleași roluri care scriu acțiunile), `created_by` = utilizatorul curent la inserare, nicio coloană modificabilă (politica de `update` refuză tot), `anon` fără niciun drept. `brand_action_board` și `brand_annotations` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`) și întorc doar ce îi dă RLS cititorului; numele utilizatorilor nu ies din SQL (E10). `actions` primește coloana `priority`, cu drept de inserare și actualizare pentru `authenticated` sub politicile existente ale tabelei. `private.annotations_before_insert` e funcție de trigger, fără drept de execuție pentru `authenticated`. Testul `52_action_board_annotations.test.sql`, B0–B4 și N1–N3: clientul vede pe tablă doar acțiunile agreate ale analizelor publicate, nu poate scrie prioritatea, nu poate adăuga sau șterge adnotări; client fără acces și admin din alt tenant fără nicio citire; `tenant_id` străin și `created_by` al altcuiva refuzate la inserare; o adnotare nu se poate modifica; anonim refuzat. Nicio permisiune existentă nu s-a schimbat.
- **BA (3 dec. 2026):** tabelă nouă, `brand_terms`, cu `tenant_id`, `brand_id` și FK compus, RLS cu politici explicite pe cele patru comenzi: citire pe `accessible_brand_ids()` (39 de politici în R1), inserare și ștergere doar pentru `agency_admin` și `strategist` cu acces la brand, `created_by` = utilizatorul curent la inserare, nicio coloană modificabilă (politica de `update` refuză tot), `anon` fără niciun drept. `brand_share_of_search` și `brand_search_split` intră în regimul E8 (INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`); `brand_terms_status` are în plus poarta rolurilor de agenție (`client_viewer` primește `42501`). `brand_search_queries` și `brand_competition_channels` au fost re-create cu aceeași semnătură, același regim și aceleași drepturi. `private.search_share` și `private.search_share_channel` sunt INVOKER și intră în lista funcțiilor private executabile de `authenticated` (A10); primesc tenantul din rândul brandului deja verificat. `metrics.search_text` și `metrics.query_has_term` sunt pure (A15). Testul `51_brand_terms.test.sql`, W1–W8 și A1–A4: strategist pe brand alocat și refuzat pe altul, account și client fără drept de scriere, client fără acces și admin din alt tenant fără nicio citire, anonim refuzat, un termen nu se poate modifica, `tenant_id` străin refuzat la inserare. Nicio permisiune existentă nu s-a schimbat.
- **AP (3 dec. 2026):** `brand_ux_trend` și `brand_ux_pages` intră în același regim: INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, perioadă, prag de sesiuni (1–100.000) și limită (1–200) validate înainte de orice interogare. Citesc doar `clarity_daily`, al cărui RLS se aplică cititorului; nicio permisiune și nicio politică nu se schimbă. Teste: `43_ux_trend_pages.test.sql` (S1: alt brand al aceluiași client, brandul altui client, client fără acces, account cu acces doar la alt brand, adminul altui client care își vede doar datele lui, anon; drepturile de execuție și `prosecdef`), plus inventarul din `04_security_inventory.test.sql`.
- **AN (3 dec. 2026):** `brand_ai_referral_weeks` intră în același regim: INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, perioadă și număr de surse (1–8) validate înainte de orice interogare. View-ul `web_metric_observations` a primit o ramură (`ga4_engagement_rate`) din același tabel, cu același filtru; rămâne `security_invoker`, deci RLS-ul lui `web_daily` se aplică cititorului. Teste: `41_traffic_engagement_ai_weeks.test.sql` (S1: alt brand al aceluiași client, alt client, client fără acces și anon primesc 42501; view-ul nu arată rândurile altui client).
- **AM (3 dec. 2026):** `brand_search_queries` și `brand_rank_distribution` intră în același regim: INVOKER, `has_brand_access` în corp, filtru explicit pe `tenant_id` și `brand_id`, parametri validați (perioadă, limită 1–200, dispozitiv din listă) înainte de orice interogare. Teste: `40_seo_queries_rank_distribution.test.sql` (S1: alt brand al aceluiași client, alt client, client fără acces și anon primesc 42501; S2: fiecare brand își vede doar rândurile lui).
- **G-4 (10 nov. 2026):** `public.brand_metric_evidence` (dovezile unei metrici, `docs/contracts/metric-evidence.md`) intră în același regim: INVOKER, `has_brand_access` în corp, aceleași view-uri prin `private.metric_observations`, același răspuns pentru brand străin, inexistent și anon. Cheia metricii e validată cu expresie regulată înainte de orice interogare. Teste: `24_stage2_evidence_action_plan.test.sql` (N1–N4). Tot acolo, P1–P4: `actions.effort` și `actions.tracked_metric_key` se scriu doar de rolurile care puteau deja scrie acțiunea, iar indicatorul urmărit trebuie să existe în registru.
- **M (11 nov. 2026):** `brand_ai_settings` intră în același regim (lista A10). Tabele noi: `ai_brand_policies` (scrie doar `agency_admin`; fără `DELETE`), `ai_user_preferences` (fiecare doar rândul lui, pe un brand la care are acces) și `ai_requests` (scrie doar funcția server). pgTAP: `28_stage4_adsy_ai_controls.test.sql` (51 de verificări). Funcția `adsy-ai`: 23 de teste pentru poartă (chat oprit = nicio cerere spre date sau spre model), izolare (datele se citesc cu sesiunea utilizatorului, cache-ul e pe client și brand), verificarea dovezilor și secrete (cheia modelului pleacă doar spre Google; nu apare în jurnal, în răspuns sau în prompt). **Neacoperit:** testele HTTP reale din `tests/security` pentru această funcție și un test cu două conturi de client în aplicația live.
- **O (11 nov. 2026):** ciorne generate de AdSy AI. `insights.origin` și `ai_request_id` nu se pot rescrie (nici cu cheia de service); marcajul `adsy_ai` cere o cerere de generare reușită a aceluiași utilizator, brand și perioadă; clientul nu poate scrie o ciornă nici cu o cerere a lui; o ciornă generată nu sare peste review. `brand_insights` și `brand_ai_settings` rămân `SECURITY INVOKER` cu `has_brand_access` (E8); controlul „afișare” e prezentare, nu acces. pgTAP: `29_stage4_generated_insights.test.sql` (50 de verificări). Funcția server scrie ciorna cu sesiunea utilizatorului; testele ei (`supabase/functions/adsy-ai/handler.test.ts`) verifică refuzul pentru client, oprirea înaintea oricărei citiri când generarea sau afișarea e oprită, respingerea cifrelor nesusținute și ștergerea ciornei când dovezile nu se pot scrie.
- **P (11 nov. 2026):** documente aprobate. `brand_document_search` intră în regimul E8 (lista A10). Tabele noi: `brand_documents` și `brand_document_fragments`, cu SELECT pe `accessible_brand_ids()` (29 de politici în R1). Clientul nu introduce, nu aprobă, nu retrage și nu șterge; `account` nu aprobă; un document aprobat nu se rescrie nici cu cheia de service; căutarea nu întoarce ciorne, documente retrase, expirate sau ale altui brand, iar întrebarea e tratată ca text (nu ca SQL). pgTAP: `30_stage4_brand_documents.test.sql` (72 de verificări). În funcția server, căutarea se face cu sesiunea utilizatorului, iar un fragment pe care căutarea nu l-a întors nu poate fi citat.
- **S (11 nov. 2026):** răspunsul clientului la recomandări și comentariile. Tabele noi: `recommendation_responses` și `insight_comments`, doar de adăugare, cu SELECT pe `accessible_brand_ids()` (31 de politici în R1). Echipa nu răspunde în numele clientului; nimeni nu semnează cu alt utilizator, brand sau rol; pe ciorne nu se scrie; istoricul nu se rescrie nici cu cheia de service. pgTAP: `32_client_feedback.test.sql` (60 de verificări). Prin HTTP: `tests/security/client-feedback.test.mjs` (secțiunea O).
- **AI (25 nov. 2026):** ecranul Listening. `brand_listening_overview` intră în regimul E8 (lista A10): SECURITY INVOKER, `has_brand_access` în corp, apelează `brand_competition` cu aceleași drepturi. Tabele noi, scrise doar de worker: `listening_trackers` și `topic_mentions` (SELECT pe `accessible_brand_ids()`, 37 de politici în R1; fără INSERT, UPDATE sau DELETE pentru `authenticated`); `topic_mentions` nu poate stoca text (constrângere ca la `competitor_mentions`). `mentions` primește `author_name`, `author_username` și `engagement`: autorul e dată personală (poate fi persoană fizică), vizibilă oricui are acces la brand, inclusiv clientului, prin RLS-ul existent; nu ajunge la competitori sau topicuri. `brand_mentions` întoarce acum autorul (aceleași grant-uri). pgTAP: `38_listening_overview.test.sql` (45 de verificări: acces pe tenant, brand și anon, scriere refuzată clientului, FK compus, zero față de lipsă pe zile, valorile din matrice). `tests/security/helpers.mjs` include cele două tabele în atacurile B1. **Neverificat:** atacurile HTTP din `tests/security` (cer Supabase CLI).
- **Y (23 nov. 2026):** datele competitorilor. `brand_competitor_ads` și `brand_social_competitors` intră în același regim (lista A10); helperul `private.competitor_social` e INVOKER și executabil de `authenticated` (lista funcțiilor private din A10), ca `ai_assistant_scope`. `brand_competition` rămâne INVOKER și primește Social public, Listening și Reclame pentru competitori. Tabele noi, scrise doar de worker: `competitor_trackers`, `competitor_mentions`, `competitor_ads`, `competitor_social_daily` (citire cu acces la brand, SELECT pe `accessible_brand_ids()`, 35 de politici în R1; fără INSERT, UPDATE sau DELETE pentru `authenticated`). Colectorii verifică clientul și brandul pe fiecare rând scris; colectorul Ads Transparency interoghează doar advertiserii clientului curent și scrie pe un brand doar rândurile advertiserilor din setul lui. pgTAP: `34_competitor_listening_ads.test.sql` (80 de verificări). `tests/security/helpers.mjs` include cele patru tabele în atacurile B1.
- **L (11 nov. 2026):** `brand_index_status` intră în același regim (lista A10). Tabele noi: `index_urls` (citire cu acces la brand; scriere doar pentru rolurile agenției cu acces la brand; fără `UPDATE`; `url_md5` calculat de bază) și `index_inspections` (citire cu acces la brand; scrie doar workerul). Conectorul verifică din nou clientul și brandul pe fiecare rând citit cu service role. pgTAP: `27_stage3_indexing.test.sql` (48 de verificări).
- **J (11 nov. 2026):** `brand_ai_referrals`, `brand_tracking_quality` și `brand_paid_budget` intră în același regim (lista A10). Tabelul nou `paid_budgets` are RLS cu politici pe toate cele patru comenzi: citire cu acces la brand, scriere doar pentru rolurile agenției cu acces la brand, fără `UPDATE`. pgTAP: `26_stage3_ai_referrals_tracking_budget.test.sql` (83 de verificări: reguli, stări, roluri, izolare între clienți, audit).
- **H-1, H-2 (10 nov. 2026):** `private.ai_assistant_scope` (INVOKER, `ai_scope` fără Google AI Overviews) intră în lista funcțiilor private executabile de `authenticated`, pentru matricea de Concurență. Tipul de perioadă `yoy` se adaugă în validarea din `brand_metrics`, `brand_paid` și `brand_competition`; refuzurile fără acces rămân identice. Teste: `25_stage2_yoy_ai_overviews.test.sql` (Y1–Y3, O1–O5).
- Garda A10/A11 le listează explicit și verifică faptul că sunt INVOKER. Teste: `15_brand_metrics.test.sql`, `16_brand_listening_insights.test.sql`, `17_brand_traffic_seo.test.sql`, `18_ai_visibility.test.sql` (L1–L4: valori calculate în SQL, clientul vede aceleași cifre ca agenția, refuzuri identice, serii cu null pe zilele fără date).

### E9. Acces la brand evaluat o dată pe interogare (aprobată 12 oct 2026)

Migrația `20261012290000_rls_brand_access_once_per_query.sql`, decizia D-20.

- Cele 21 de politici SELECT ale tabelelor de date (GA4, GSC, Clarity, SEOmonitor, AI, paid, social, mențiuni, competitori) folosesc `brand_id in (select private.accessible_brand_ids())` în loc de `private.has_brand_access(brand_id)`. Regula de acces e aceeași; diferă doar costul: funcția SECURITY DEFINER era evaluată pe fiecare rând (pe Minimartieni, cardurile SEO cereau 5,7 s și prima încărcare depășea limita de timp).
- `private.accessible_brand_ids()`: **SECURITY INVOKER**, executabilă de `authenticated`, nu de `anon`. Citește `brands` prin RLS-ul apelantului, a cărui politică este `has_brand_access(id)`; deci întoarce exact brandurile pe care apelantul le vede oricum. Nu ocolește nimic.
- Politicile cu condiții compuse (analize, recomandări, acțiuni, dovezi, `brands`) rămân pe `has_brand_access`.
- Teste: `19_rls_brand_access_once.test.sql` (R1: toate cele 21 de politici; R2: aceeași mulțime ca `has_brand_access` pentru strategist, client fără acces, alt tenant și admin; R3: INVOKER, fără `anon`), plus izolarea existentă (01–03) și lista A10.

### E10. Identitatea persoanelor și invitarea (23 oct 2026, cererea E-4; în regimul E1)

Migrația `20261023090000_people_identity_invite.sql`, decizia E-4. Emailul și numele trăiesc doar în `auth.users`, inaccesibil clientului. Trei funcții noi în `public`, **SECURITY DEFINER, executabile doar de service_role** (verificat și în corp cu `assert_service_role`), ca la E1:

| Funcție | Returnează | Cine o apelează |
|---|---|---|
| `tenant_people_for(actor)` | email, nume, ultima autentificare pentru membrii tenanților în care **actorul** e `agency_admin` activ (tenant activ); alt rol = zero rânduri | Edge Function `users` (`identities`) |
| `find_user_for_invite(email)` | id-ul contului și dacă e activat | Edge Function `users` (`invite`) |
| `grant_invited_access(actor, tenant, user, role, brands)` | id-ul membership-ului; verifică în corp actorul `agency_admin` pe tenant, brandurile active din același tenant, lipsa unui rând existent; scrie atomic membership, `brand_access` (`granted_by` = actor) și auditul `user_invited` cu actorul real | Edge Function `users` (`invite`) |

- Funcția `users` autentifică sesiunea prin `/auth/v1/user` și trimite actorul **din sesiune**, nu din corpul cererii; verifică explicit `tenant_id` înainte de orice email (rol, brandurile clientului, persoana deja în listă).
- Clientul nu primește nicio funcție nouă: lista A10/A11 de funcții executabile de `anon`/`authenticated` e aceeași. Cele trei sunt adăugate explicit în lista din `04_security_inventory.test.sql`.
- **Risc acceptat:** un `agency_admin` află, la invitație, dacă adresa avea deja un cont activ (răspunsul `access_granted`, fără email). Adresa e una pe care o adaugă chiar în clientul lui, unde persoana devine vizibilă oricum.
- Teste: `21_people_invite.test.sql` (P1–P3), `supabase/functions/users/handler.test.ts`, `tests/security/edge-users.test.mjs` (H1–H2).

**Extindere E-5 (23 oct 2026): contul creat direct, cu parolă temporară.** Migrația `20261023120000_people_create_account.sql` înlocuiește două funcții, cu aceleași nume și același regim (SECURITY DEFINER, doar service_role, `assert_service_role` în corp): `tenant_people_for` întoarce în plus `temporary_password`, iar `grant_invited_access` primește `p_audit_action` (`user_invited` implicit sau `user_created`; orice altă valoare e refuzată). Lista A10/A11 nu se schimbă.

- Contul se creează prin API-ul de administrare GoTrue, cu `app_metadata.must_change_password = true`. GoTrue refuză scrierea `app_metadata` din client (403); marcajul îl șterge doar funcția, cu service role.
- **Fără preluarea unui cont existent:** `create` refuză (409) orice adresă care are deja un cont, din orice client, fără să-i schimbe parola. Altfel, administratorul unui client ar putea prelua contul altcuiva.
- `change_temporary_password` lucrează doar pentru propriul cont și doar cât timp marcajul există (citit din GoTrue, nu din JWT). Parola se schimbă prin `PUT /auth/v1/user` cu sesiunea persoanei, deci cu politica și verificarea „aceeași parolă” din GoTrue; abia apoi se șterge marcajul. Fără marcaj, calea e închisă (409), deci nu ocolește „Am uitat parola”.
- Un cont creat, rămas fără acces (acordarea refuzată), se șterge imediat.
- **Risc acceptat (ca la invitație):** răspunsul 409 de la `create` îi confirmă unui `agency_admin` că adresa are deja un cont, fără alte date despre el.
- **Risc acceptat:** administratorul cunoaște parola temporară până la prima intrare. Ecranul de schimbare e o barieră a aplicației, nu a bazei de date: cu parola temporară, persoana are drepturile RLS ale rolului primit. Parola apare o singură dată în interfață și nu se păstrează nicăieri.
- Teste: `22_people_create_account.test.sql` (C1–C2), `handler.test.ts`, `edge-users.test.mjs` (H3–H4).

## Inventar la 7 oct 2026

| Tip | Ce există | Acoperit de |
|---|---|---|
| Tabele | 10 în `public`, toate cu RLS | A1–A7, B1, B2, 01–03 |
| View-uri / materialized views | niciunul | A8, A9 (gardă pentru viitor) |
| Funcții RPC în `public` | niciuna | A11, B3 |
| SECURITY DEFINER | În `private`: 4 de autorizare (boolean, răspund doar pentru `auth.uid()`), `user_has_brand_role` și `user_can_import` (user_id explicit, neexecutabile de clienți), triggere (`audit_row`, `delete_source_secret`). În `public`: 3 funcții server pentru credențiale, doar `service_role` (vezi excepția E1) | A10, A11, A14, B3, B8, V1–V3 |
| Tabele GA4/GSC (B5) | `web_daily`, `web_key_events`, `web_active_users_interval`, `search_daily`, `search_queries` (citire pe `has_brand_access`), `source_reconciliations` (doar agenția); scriere doar service role; view-uri `security_invoker` | A1–A9 (generice), `07_google_tables.test.sql`, B9 |
| Import CSV (B6) | `paid_daily`, `social_daily`, `social_posts`, `mentions` (citire pe `has_brand_access`), `import_batch_rows` (doar agenția); scriere doar service role; Edge Function `csv-import` cu autorizare prin RLS-ul utilizatorului; view-uri `security_invoker` | A1–A9, `08_csv_import.test.sql`, `supabase/functions/csv-import/handler.test.ts`, E1–E5 |
| Analize și PV (B7) | `insights`, `evidence_links`, `insight_snapshots`, `recommendations`, `actions` (vizibilitate: agenția tot, clientul doar `published` / acțiuni agreate), `insight_transitions`, `action_transitions`, `pv_contacts`, `pv_flags`, `pv_flag_events`, `pv_notifications` (agenție / `agency_admin`); tranziții prin trigger `SECURITY DEFINER`; Edge Function `notify` | A1–A11, `09_insights_pv.test.sql`, `supabase/functions/notify/handler.test.ts`, F1–F4 |
| Status surse și alerte (B8) | view-uri `source_status`, `source_freshness`, `sync_history`, `source_dataset_days` (`security_invoker`); `alert_contacts`, `ops_notifications` (doar `agency_admin`) | A1–A11, `10_refresh_status.test.sql`, G1–G3 |
| Vault | Tokenurile surselor; secret `source_connection:<id>` per conexiune | V1–V9, B8 |
| SEOmonitor (arhivă din 14 dec. 2026, decizia CF: tabelele rămân, nimic nu mai scrie în ele) | 10 tabele de date (RLS pe brand, scriere doar service role), `ai_answer_originals` (doar roluri de agenție), `seomonitor_group_mappings` (citire agenție, insert doar `agency_admin`, versiuni imutabile, auditate), `seomonitor_mapping_queue` (citire agenție), view-urile `seomonitor_metric_observations` și `seomonitor_ai_answer_states` (`security_invoker`) | A1–A8; RLS prin REST în `tests/integration/seomonitor-pipeline.test.ts` |
| Clarity | `clarity_daily` (RLS pe brand, scriere doar service role) și view `clarity_metric_observations` (`security_invoker`) | A1–A8; RLS prin REST în `tests/integration/clarity-pipeline.test.ts` |
| Registrul de metrici | `metric_definitions` (16 definiții, fără `tenant_id`, E2), view `metric_definitions_current` (`security_invoker`), schema `metrics` cu funcții pure (E3) | A1–A8, A15, 06 |
| Bucket-uri storage | niciunul | A12, B6 (gardă) |
| Realtime | nicio publicare | A13 |
| GraphQL | `pg_graphql` nu e instalat local | B7 (tolerant: ori eroare, ori doar date permise) |
| Exporturi, linkuri semnate, cache | nu există încă | **neverificat** (vezi mai jos) |

## A. Gărzi de inventar (pgTAP, `04_security_inventory.test.sql`)

| ID | Verificare |
|---|---|
| A1 | RLS activ pe toate tabelele din `public` |
| A2 | Fiecare tabel are politică explicită pe SELECT, INSERT, UPDATE și DELETE |
| A3 | Nicio politică `true` în `public` sau `storage` |
| A4 | Toate politicile sunt restrânse la `authenticated` |
| A5 | `anon` și `PUBLIC` nu au privilegii pe tabele sau coloane |
| A6 | `authenticated` nu are TRUNCATE (ocolește RLS), REFERENCES sau TRIGGER |
| A7 | `id`, `tenant_id`, `user_id` și coloanele de autor nu sunt actualizabile; `brand_id` doar pe `source_connections` |
| A8 | Orice view din `public` are `security_invoker = true` |
| A9 | Niciun materialized view în schemele expuse (nu respectă RLS) |
| A10 | Nicio funcție SECURITY DEFINER în schemele expuse; toate au `search_path` fixat; niciuna nu returnează date (doar boolean sau trigger); lista exactă a funcțiilor executabile de `authenticated` |
| A11 | Nicio funcție RPC în `public` executabilă de anon sau authenticated, în afara excepției E4 (`create_competitor_set_version`, SECURITY INVOKER). **O funcție nouă trebuie revizuită și adăugată explicit.** |
| A12 | Niciun bucket public |
| A13 | Niciun tabel în `supabase_realtime`, nicio publicație FOR ALL TABLES |
| A14 | Fără oracol: un brand străin existent și unul inexistent dau același răspuns; `user_has_brand_role` și TRUNCATE sunt refuzate ca `authenticated` |
| A15 | Schema `metrics`: doar funcții IMMUTABLE sau STABLE, SECURITY INVOKER, `search_path` gol, fără referințe la tabele sau view-uri, fără relații în schemă, fără EXECUTE pentru `anon` (E3) |

## Scenarii SQL (pgTAP, `01`–`03`)

- **01:** izolare brand și tenant pentru strategist T1, strategist T2 și admin T2; scrieri pe brand străin; FK compuse; timezone invalid.
- **02:** client fără `brand_access` (0 rânduri); client cu acces (fără date de agenție, fără auto-acordare, fără escaladare de rol); account nu scrie direct în `import_batches`; `user_can_import`; anon.
- **03:** revocare `brand_access`, revocare membership, arhivarea tenantului; auditul cu actor; `audit_events` imutabil; RLS peste tot.
- **06 (registrul de metrici):** regulile R1–R13 din ANZ07 (numitor zero, not_connected, zero real, rate din totaluri, interval report, medii ponderate, puncte procentuale, bază zero, perioada de comparație, MTD/YTD, rank absent, cele trei stări AI, eșantion), plus stale, ordinea statusurilor, contractul exact, imutabilitatea registrului și accesul (A1, A2). Datele sunt sintetice, doar în fișierul de test.
- **05 (Vault):**
  - V1: utilizatorii nu citesc `vault.*` și nu execută funcțiile de credențiale.
  - V2: nu pot scrie `vault_secret_id` sau `credential_status`.
  - V3: corpul funcțiilor refuză un apelant care nu e `service_role`, inclusiv un claim falsificat.
  - V4: doar `agency_admin` al tenantului setează sau rotește tokenul.
  - V5: auditul `credential_set` / `credential_rotated` cu actor; tokenul nu apare în afara Vault.
  - V6: adminul vede starea, nu tokenul.
  - V7: validare.
  - V8: secretul trebuie să aparțină conexiunii.
  - V9: ștergerea conexiunii șterge secretul.
  - V10: `provider_api_calls` e append-only, izolat pe brand și scris doar de service role.

## F. Versiune nouă a setului de competitori (pgTAP, `07_competitor_set_version.test.sql`)

| ID | Verificare |
|---|---|
| F1 | Respinși: strategist fără acces la brand, client_viewer (cu și fără acces), account, admin al altui tenant, brand inexistent (același mesaj ca brand străin), anon; nicio versiune creată |
| F2 | 0 și 11 membri, nume gol (al doilea membru, după ce primul fusese inserat), nume lipsă, duplicat (majuscule/spații), culoare și domeniu invalide, membri non-listă: niciun set parțial, niciun membru orfan |
| F3 | `effective_from` în trecut (inclusiv ieri în Europe/Bucharest) și null respins când brandul are deja un set |
| F3b | Prima versiune a unui brand fără set începe acum 60 de zile; înainte de 2020-01-01 e respinsă; a doua versiune nu poate începe ieri, dar poate începe azi |
| F4 | Succes cu data de azi: versiune = max+1, normalizare (nume, domeniu, notă), `created_by`, `tenant_id` din brand, ordinea; versiunea 1 neatinsă |
| F5 | Audit: un eveniment pentru set și unul pe membru, cu actor |
| F6 | `effective_from` duplicat respins; versiunea crește la 3; lock advisory luat pe brand |
| F7 | Numărătoare independentă per brand; agency_admin pe orice brand al tenantului |
| F8 | Update și delete pe `competitor_sets` / `competitor_set_members` rămân interzise |

Concurența reală (două sesiuni) nu poate fi reprodusă într-un test pgTAP, care rulează într-o singură tranzacție. Verificat manual pe 8 oct 2026, local: sesiunea A apelează funcția și ține tranzacția deschisă 4 s; sesiunea B apelează cu altă dată. B așteaptă lock-ul și primește versiunea imediat următoare (A=2, B=3, B întârziat cu 4 s).

## B. Atacuri prin API (`tests/security/api-isolation.test.mjs`)

| ID | Vector | Rezultat așteptat |
|---|---|---|
| B1 | GET pe fiecare tabel cu `tenant_id`/`brand_id` străin; `or=`, `not.`, embedding în ambele direcții; `Prefer: count=exact`; client fără acces; admin T2 pe T1 | `[]`; count = doar rândurile proprii |
| B2 | PATCH pe brand străin; PATCH `tenant_id`; POST brand în T2; DELETE pe brands, tenants, audit; auto-acordare `brand_access`; escaladare de rol; admin T1 → acces în T2; mutarea unui membership; POST pe `sync_runs`, `import_batches`, `audit_events` | 0 rânduri afectate sau 401/403; valorile verificate cu service role |
| B3 | `/rpc/<funcție privată>`; `Accept-Profile` / `Content-Profile` pe `private`, `auth`, `tests`, `storage`, `vault` | 404 / 406 |
| B4 | JWT cu secret greșit, `role: service_role` falsificat, `alg: none`, expirat; claims injectate (`tenant_id`, `brand_ids`, `app_metadata.role`); `sub` inexistent; doar cheia anon | 401, sau 0 rânduri |
| B5 | Revocare `brand_access` (de admin, prin API) și revocare membership, cu **același JWT** | 0 rânduri la următorul request |
| B6 | Listare și creare bucket; GET / sign pe căi ghicite `imports/<tenant>/<brand>/<fișier>` | listă goală sau ≥ 400 |
| B7 | GraphQL `brandsCollection` | doar 1A, sau eroare |
| B8 | RPC pe funcțiile de credențiale cu JWT de admin sau fără sesiune; `select=*` pe `source_connections`; `Accept-Profile: vault`; PATCH `credential_status`; POST cu `vault_secret_id`; contorul de apeluri pentru client și admin T2 | 401/403/406, tokenul nu apare; control pozitiv cu service role |

## C. Funcția server `source-credentials`

Teste unitare (`supabase/functions/source-credentials/handler.test.ts`, `npm run test:connectors`):
- fără JWT, JWT invalid sau cheie service/anon folosită ca Bearer: 401;
- strategist: 403; utilizator fără rol în tenantul conexiunii: 404 (nu confirmă existența);
- răspunsul nu conține niciodată tokenul;
- validarea: un singur apel, contorizat înainte de a fi făcut; 401/403 → `invalid`; 429 și 5xx nu schimbă starea; la 10/10 nu se apelează furnizorul.

Verificat cap-coadă pe Supabase local (7 oct 2026), cu `scripts/set-source-token.ts`, login real și un token Clarity fals:
- strategist și admin din alt tenant refuzați;
- admin: setare, validare (403 de la Clarity → `invalid`), rotire;
- audit `credential_set` / `credential_validated` / `credential_rotated` cu actorul;
- `provider_api_calls` = 1;
- tokenul nu apare în `audit_events` și nici în logurile funcției, Postgres sau PostgREST.

**Rerulare:** `supabase functions serve source-credentials`, apoi pașii din README (secțiunea „Tokenul unei surse").

## D. Atacuri pe Edge Function prin HTTP real (`tests/security/edge-credentials.test.mjs`)

Obiective: tokenul în clar nu poate fi obținut, iar bugetul de apeluri al altui brand nu poate fi consumat. Rulează cu `npm run test:security`.

| ID | Vector | Rezultat așteptat |
|---|---|---|
| D1 | Fără Authorization; cheia anon sau service role ca Bearer; JWT semnat cu alt secret; `alg: none`; JWT expirat (toate cu `sub` = admin T1), pe `set_token` și `validate` | 401; contorul și tokenul 1A neschimbate |
| D2 | JWT valid de **agency_admin din T2** pe conexiunea din T1: `set_token`, `validate`, claims injectate (`tenant_id`, `app_metadata.role`) | 404 (nu confirmă existența); tokenul 1A neschimbat; bugetul 1A neconsumat; tokenul nu apare |
| D3 | strategist, account și client din T1; admin T1 cu membership revocat | 403 (revocat: 403/404); fără efecte |
| D4 | `connection_id` cu filtre PostgREST (`&tenant_id=neq.x`, listă, `not.is.null`, gol); token de 9.000 de caractere; acțiuni inexistente (`get_token`, `read`, `export`, `status`); GET/PUT/DELETE cu `Origin` străin | 400 / 422 (token existent neschimbat) / 400 (nu există cale de citire) / 405 |
| D5 | Validare proprie a adminului T1 | Răspunsul nu conține tokenul; +1 apel pe 1A, 0 pe 2A |
| D5 | Contorul 1A la 10/10 | `budget_exhausted`, niciun apel la Clarity, contorul rămâne 10 |
| D5 | Validare 2A cu 1A la 10/10 | Bugetele sunt independente: 2A reușește |

**CORS.** Local, gateway-ul (Kong) adaugă `Access-Control-Allow-Origin: *` pe toate răspunsurile funcțiilor. Handler-ul nu setează CORS cât timp `ANALYZATOR_APP_ORIGIN` lipsește. Nu e o vulnerabilitate: autentificarea se face cu Bearer (fără cookie-uri), iar `Allow-Credentials` nu e trimis, deci o pagină străină nu poate acționa în numele utilizatorului. Testul D4 verifică faptul că originea străină nu e reflectată și că `Allow-Credentials` lipsește. Pe staging trebuie verificat ce face gateway-ul hosted.

## Scurgerea tokenului pe căi laterale (verificat manual, 7 oct 2026, local)

Am setat un token cu valoare unică prin `rpc/set_source_token` (service role), l-am citit cu `rpc/get_source_token` și am provocat o eroare cu tokenul în parametri (token prea lung, HTTP 400). Tokenul **nu** apare în:
- `extensions.pg_stat_statements` (PostgREST trimite parametri legați; `pg_stat_statements.track = top`);
- `pg_stat_activity`;
- logurile containerelor Postgres, PostgREST și Kong;
- `audit_events` și `source_connections`;
- `vault.secrets.secret` (criptat).

Setări locale relevante: `log_statement = ddl`, `log_min_duration_statement = -1`, `log_parameter_max_length = -1`, `log_parameter_max_length_on_error = 0`. `anon` și `authenticated` au SELECT pe `extensions.pg_stat_statements`, dar schema nu e expusă prin API (`PGRST_DB_SCHEMAS = public,graphql_public`). Vezi S8.

## N. AdSy AI prin HTTP (`tests/security/edge-adsy-ai.test.mjs`)

Funcția `adsy-ai` servită local, fără cheie de model: după porți, răspunsul e `not_configured` și niciun model nu e chemat. Nu a putut fi rulat pe mașina de dezvoltare (fără Supabase CLI); prima rulare e în gate-ul din `supabase-deploy`.

| ID | Încercare | Rezultat așteptat |
|---|---|---|
| N1 | Fără `Authorization`, cheia anon sau service ca Bearer, JWT cu alt secret, `alg: none`, expirat, utilizator inexistent | Refuz la `status`, `chat` și `generate_insight`; nimic scris în `ai_requests` |
| N2 | Client fără acces, adminul altui client, strategist sau client pe alt brand al aceluiași client | 403, cu același corp ca pentru un brand inexistent |
| N3 | Fără politică salvată | `ai_off` pentru oricine; politica o scrie doar `agency_admin`, în nume propriu |
| N3 | Politica pornită, preferința personală, generare fără afișare, clientul cere o ciornă | `not_configured`, `ai_off` (preferință), `ai_off` (politică), 403; politica unui brand nu pornește alt brand |
| N4 | Scriere, rescriere sau ștergere în `ai_requests` din sesiunea unui utilizator | Refuz; răspunsul din cache rămâne cel scris de server |
| N4 | Citirea unei cereri | Doar autorul și `agency_admin` al clientului |
| N4 | Ciornă `adsy_ai` de către client, alt utilizator, altă perioadă, cerere inexistentă; rescrierea etichetei; publicare directă | Refuz; ciorna rămâne `draft`, `adsy_ai`, invizibilă clientului și altui client |
| N4 | `brand_insights` cu afișarea oprită | Analiza generată lipsește; cu afișarea pornită apare echipei, marcată |
| N5 | Document introdus de client sau de alt client; fragment agățat de documentul altui brand | Refuz |
| N5 | Căutare în ciorne, în documente retrase, în alt brand, de către cineva fără acces, cu caractere speciale în întrebare | Nimic sau refuz; întrebarea e tratată ca text |
| N5 | Aprobare sau retragere de către client; rescrierea unui document aprobat, inclusiv cu cheia de service | Fără efect sau refuz; textul aprobat rămâne neschimbat |

## O. Răspunsul clientului și comentariile prin HTTP (`tests/security/client-feedback.test.mjs`)

Nu a putut fi rulat pe mașina de dezvoltare (fără Supabase CLI); prima rulare e în gate-ul din `supabase-deploy`.

| ID | Încercare | Rezultat așteptat |
|---|---|---|
| O1 | Răspuns la o recomandare de către echipă, un client fără acces, alt client sau anon | Refuz; nimic scris |
| O1 | Răspuns pe o ciornă, pe o recomandare inexistentă, cu valoare necunoscută sau ajustare fără motiv | Refuz |
| O1 | Răspuns semnat cu alt utilizator, alt brand, alt client, altă analiză sau altă dată | Refuz (fără drept pe coloană) |
| O1 | Rescrierea sau ștergerea istoricului, de către autor, echipă sau cu cheia de service | Refuz ori zero rânduri atinse |
| O1 | Acceptarea | Nu schimbă analiza și nu creează acțiuni |
| O2 | Comentariu pe o ciornă, de către cineva fără acces, anon, semnat cu alt autor sau cu rolul „agency” | Refuz |
| O2 | Editarea sau ștergerea unui comentariu | Refuz |
| O3 | Citirea răspunsurilor și a comentariilor fără acces la brand | Listă goală |
| O3 | `brand_insights` | Ultimul răspuns și discuția, fără nume sau e-mailuri; `own` doar pentru autor |

## M. Mutații (`scripts/test-guard-mutations.sh`, `npm run test:guards`)

Ultima rulare: 7 oct 2026, 13/13 mutații prinse.

| ID | Mutație | Prinsă de | Teste picate |
|---|---|---|---|
| M1 | Funcție nelistată în `public` (chiar fără EXECUTE pentru clienți) | 04 (A10/A11, lista aprobată) | 2 |
| M2 | EXECUTE pe `get_source_token` pentru `authenticated` | 04 (A10, A11) | 2 |
| M3 | `private.assert_service_role` fără verificare | 05 (V3) | 4 |
| M4 | `private.has_brand_role` întoarce mereu `true` | 01 | 14 |
| M5 | `get_source_token` fără verificarea numelui secretului | 05 (V8) | 1 |
| M6 | RLS dezactivat pe `provider_api_calls` | 04 (A1) | 1 |
| M7 | Politică `using (true)` pe `provider_api_calls` | 04 (A3) | 1 |
| M8 | EXECUTE pentru `anon` pe `record_source_validation` (funcție aprobată) | 04 (A10, A11) | 2 |
| M9 | Funcție în `metrics` care citește `public.brands` | 04 (A15) | 2 |
| M10 | Funcție SECURITY DEFINER în `metrics` | 04 (A15) | 2 |
| M11 | `metrics.ratio` întoarce 0 la numitor zero | 06 (R1, R13) | 6 |
| M12 | Variația relativă pe bază zero devine infinit | 06 (R8) | 3 |
| M13 | Rank absent tratat ca poziția 100 | 06 (R11) | 4 |

## Neverificat (7 oct 2026)

- **Gateway-ul hosted:** CORS și limita de mărime a corpului pentru Edge Functions sunt verificate doar local.
- **Scriptul `set-source-token.ts` cu login real pe staging:** testat doar local (vezi S5).
- **MFA:** obligatoriu pentru toți din 31 dec. 2026 (secțiunea CK); scriptul cere și codul 2FA.

- **Vault și logurile pe staging (hosted):** Drepturile lui `postgres` pe `vault.*` și absența tokenului din logurile Postgres sunt verificate doar local. Pe staging: repetă testul cap-coadă și caută tokenul de test în Logs Explorer.
- **Două validări simultane** pot trece amândouă de verificarea bugetului (fără blocare). Impactul e de cel mult un apel peste buget; acceptat pentru pilot.
- **Apeluri pierdute la contorizare:** dacă worker-ul cade după apelurile la Clarity și înainte de `provider_api_calls`, acele apeluri nu sunt contorizate.

- **Exporturi și linkuri semnate:** nu există încă. La implementare: export generat server-side, cu verificare `has_brand_access` pentru utilizatorul cerut, link cu expirare scurtă, testat cu ID schimbat.
- **Cache:** nu există. Cheia de cache trebuie să includă tenant, brand, rol, filtre și versiunea datasetului (spec cap. 26). Test: doi utilizatori, același URL, branduri diferite.
- **Storage real:** nu există bucket-uri, deci B6 doar confirmă că nu poți crea sau citi nimic. La primul bucket: politici pe `storage.objects` după primul segment de cale (`tenant_id/brand_id/…`), plus teste cu căi ghicite pe un obiect real.
- **GraphQL pe staging:** `pg_graphql` lipsește local, dar e de obicei activ pe proiectele hosted. B7 trebuie rulat și pe un mediu cu `pg_graphql`, sau extensia dezactivată pe staging și production dacă nu e folosită.
- **Login real și sign-out forțat:** JWT-urile sunt semnate în test, nu obținute prin login. Sesiunea nu e invalidată la revocare: datele dispar imediat (RLS), dar tokenul rămâne valid până expiră.
- **Service role în worker:** nu există cod de worker. Verificarea explicită `tenant_id` din worker se testează odată cu conectorii.
- **Configurarea Auth pe staging:** signup dezactivat doar în `config.toml` local; pe staging se aplică prin CI (`supabase config push`).
- **Contextul trimis către AI:** nivel C, nu există.

## Constatări deschise (propuneri, neaplicate)

| # | Severitate | Constatare | Corecție propusă |
|---|---|---|---|
| S1 | Scăzută | `sync_runs.source_connection_id` verifică doar tenantul: un run pe 1A poate referi conexiunea lui 1B. Scrie doar service role, deci e o problemă de integritate, nu de acces. | Trigger: conexiunea are `brand_id` null sau egal cu `brand_id` al run-ului. |
| S2 | Scăzută | Un strategist poate adăuga competitori într-o versiune veche a setului (istoricul nu e înghețat). | Trigger pe `competitor_set_members`: insert permis doar în cea mai recentă versiune, sau coloană `published_at` după care setul e înghețat. |
| S3 | Scăzută | Admin T1 poate insera membership pentru orice UUID; eroarea FK spune dacă UUID-ul există în `auth.users` (oracol de existență, dar UUID-urile nu se pot ghici). Poate adăuga și un utilizator din T2 fără acordul lui (fără acces la datele T2). | Membership-urile se creează doar prin funcția server de invitație (service role); scoatem INSERT pe `memberships` pentru `authenticated`. |
| S4 | Medie (operațională) | Revocarea nu închide sesiunea. | Funcția server de revocare apelează `auth.admin.signOut(user, 'global')` după update; JWT expiry scurt (≤ 1 h). |
| S5 | Medie | `scripts/set-source-token.ts` acceptă orice `SUPABASE_URL`, inclusiv `http://` pe o adresă non-locală. Parola contului și tokenul ar circula necriptate. Verificat: scriptul nu are nicio verificare de schemă. | Refuz dacă URL-ul nu e `https://`, cu excepția `127.0.0.1` / `localhost`. |
| S6 | Scăzută | Ștergerea unei conexiuni șterge în cascadă rândurile ei din `provider_api_calls`. Verificat: contorul trece de la 10 la 0. Un `agency_admin` care șterge și recreează conexiunea în aceeași zi poate trece de 10 validări (Clarity va răspunde 429), iar istoricul apelurilor se pierde. Impact doar în propriul tenant. | FK `on delete restrict` sau `set null` cu păstrarea `external_account_id` pe rândul de contor; bugetul se calculează pe proiect, nu pe ID-ul conexiunii. |
| S7 | Scăzută | Contorul e pe conexiune, nu pe proiectul Clarity. `unique (tenant_id, provider, external_account_id)` împiedică duplicatele doar în același tenant. Verificat: același `external_account_id` e acceptat în doi tenanți, deci două conexiuni cu același token ar avea bugete separate de câte 10. Nu permite accesul la datele altui tenant (fiecare are nevoie de token). | Contorizare pe `(provider, external_account_id)` sau unicitate globală pe `(provider, external_account_id)` pentru furnizorii cu buget per proiect. |
| S8 | Informativă | Local, `log_parameter_max_length = -1` (parametrii se loghează integral **dacă** o instrucțiune e logată), iar `anon` și `authenticated` au SELECT pe `extensions.pg_stat_statements` (neexpus prin API). Azi tokenul nu ajunge în loguri, dar o schimbare de `log_statement` sau `log_min_duration_statement` pe staging l-ar putea scrie. | Pe staging și production: verifică setările de log în dashboard și caută tokenul de test în Logs Explorer după testul cap-coadă; `revoke select on extensions.pg_stat_statements from anon, authenticated` dacă nu e folosit. |

## Constatări rezolvate

| # | Data | Constatare | Rezolvare |
|---|---|---|---|
| R1 | 7 oct 2026 | `[auth.email] enable_signup = false` din `config.toml` (Prompt 1) dezactiva **complet** login-ul cu email, nu doar înregistrarea publică. Descoperit la testul cap-coadă. | `[auth.email] enable_signup = true`; înregistrarea publică rămâne blocată de `[auth] enable_signup = false` (verificat: `signup_disabled`). |
| R2 | 7 oct 2026 | Funcția trigger nouă `private.prevent_update` primea EXECUTE pentru PUBLIC (revocarea din Prompt 1 acoperea doar funcțiile existente). Prinsă de garda A10. | `revoke` explicit în migrație. |


## E. Import CSV prin HTTP real (`tests/security/csv-import.test.mjs`)

| ID | Vector | Rezultat așteptat |
|---|---|---|
| E1 | fără JWT, cheia anon / service role ca Bearer, JWT cu alt secret, `alg: none`, expirat | 401, nimic scris |
| E2 | account fără brand_access; strategist și client_viewer cu acces; client fără acces; admin din alt tenant; revocare de acces între previzualizare și confirmare | 404 / 403; nimic scris în `import_batches` sau `paid_daily` |
| E3 | flux complet cu audit (cine a încărcat, cine a confirmat); fișier identic; `confirm` / `report` pe lotul altui brand sau tenant; RLS pe datele importate și pe loturi; scriere / modificare / ștergere directă în `paid_daily` și `import_batches`; același fișier în T2 | 409 / 404; datele din T1 neschimbate |
| E4 | ID-uri cu filtre PostgREST, acțiuni necunoscute (`get_token`, `drop_tables`), monedă și fus nedeclarate, sursă necunoscută, scurgeri de chei | 400 / 422 |
| E5 | reimport de mențiuni cu sentiment revizuit de un om | sentimentul rămâne; textul se actualizează |

**Neverificat (B6):** fișierele reale ale platformelor (niciun export real; alias-urile sunt neconfirmate); fișiere de zeci de mii de rânduri pe Edge Function în producție (limita de timp / memorie); stocarea fișierului brut; rollback pe lot.


## F. Analize, acțiuni și farmacovigilență prin HTTP real (`tests/security/insights-pv.test.mjs`)

| ID | Vector | Rezultat așteptat |
|---|---|---|
| F1 | statusul / autorul setat la inserare sau modificat direct (autor, admin); draft citit de client / admin T2 / account fără acces; tranziții de client, admin T2, strategist T2, account; corp falsificat (tenant, brand, actor, from_status); publicare fără dovezi; metrică necunoscută; editarea / ștergerea unei analize publicate (inclusiv service role); modificarea unui snapshot | 400 / 403; datele neschimbate; clientul vede doar `published`, dovezile și snapshotul (valoarea = `metrics.compute`), nu jurnalul |
| F2 | responsabil din afara agenției; status direct; tranziție ilegală; tranziții de client / alt tenant; vizibilitatea acțiunilor pentru client | 400 / 403; clientul vede doar acțiunile agreate |
| F3 | marcare PV de client / account fără acces / admin T2; câmpuri falsificate (tenant, autor, status); vizibilitatea marcajelor, jurnalului, cozii și contactelor; modificarea / ștergerea marcajelor; scrierea evenimentelor de sistem de către utilizatori; contacte PV de non-admin sau pe alt tenant; `notify` fără contacte, ca client, fără JWT, cu JWT expirat | 403 / 401; coada rămâne `pending`; nu se trimite nimic |
| F4 | izolare între branduri (account cu acces la 1B pe 1A; strategist 1A pe 1B) | refuzat / gol |

**Neverificat (B7):** trimiterea reală prin Resend (niciun cont, deci doar teste cu `fetch` simulat; documentația nu descrie codurile de eroare); conținutul e-mailului față de procedura reală de farmacovigilență (neprimită); comportamentul cu zeci de mii de marcaje în coadă; expirarea cheii `Idempotency-Key` după 24 h (o retrimitere după 24 h ar putea produce un duplicat); restrângerea `notify` la rate limiting.


## G. Statusul surselor și alertele prin HTTP real (`tests/security/refresh-status.test.mjs`)

| ID | Vector | Rezultat așteptat |
|---|---|---|
| G1 | `source_status`, `sync_history`, `source_freshness`, `source_dataset_days` citite de strategist, account, admin, admin T2, client cu și fără acces; scriere în view-uri | agenția vede doar brandurile ei; clientul (cu sau fără acces) și alt tenant: gol; scrierea refuzată |
| G2 | `source_freshness` pentru agenție (brandul ei), client cu acces, client fără acces, alt tenant; coloanele expuse | agenția: doar `tenant_id, brand_id, source, data_as_of, grace_days, freshness`, fără erori sau conexiuni; clientul și alt tenant: gol (decizia AH) |
| G3 | `alert_contacts` și `ops_notifications` de non-admin, client, admin T2; modificarea cozii de utilizatori | refuzat / gol; coada rămâne `pending` |

**Neverificat (B8):** rularea orchestratorului pe conectorii reali cu surse reale (doar adaptoare cu conexiuni lipsă și runneri simulați); trimiterea reală a alertelor prin Resend; comportamentul cu zeci de branduri (view-ul `source_status` face câte un lateral join pe sursă și brand; neprofilat); ora de vară pentru cron.

## H. Utilizatori prin HTTP real (`tests/security/edge-users.test.mjs`)

Funcția server `users` (excepția E10). Rulează cu `npm run test:security`; conturile create de test se șterg la final.

| ID | Vector | Rezultat așteptat |
|---|---|---|
| H1 | `identities` cerut de admin T1, admin T2, strategist, account, client cu și fără acces; fără sesiune, cheia anon, JWT semnat greșit; `tenant_people_for`, `find_user_for_invite`, `grant_invited_access` apelate direct prin REST de admin T1 | fiecare admin vede doar tenantul lui; ceilalți: listă goală; 401 fără sesiune validă; apelurile directe refuzate și nimic scris |
| H2 | invitație fără sesiune / cu cheia anon; de strategist, client, admin T2 în T1; cu un brand din T2; invitație validă; cont activ existent; același cont a doua oară | 401 / 403 / 404 / 422 fără cont creat; invitația creează contul, rolul, accesul la brand și auditul cu actorul real, vizibile doar în T1; contul activ primește doar accesul; a doua oară 409, rolul neschimbat |
| H3 | `create` fără sesiune / cu cheia anon; de strategist, client, admin T2 în T1; cu un brand din T2; pentru un cont existent din același client și din alt client; parolă scurtă; creare validă; autentificare cu parola temporară; încercarea clientului de a șterge marcajul prin `PUT /auth/v1/user` | 401 / 403 / 404 / 422 fără cont creat; cont existent: 409, parola veche merge, cea din cerere nu; creare validă: cont activ fără email (Mailpit), rol, brand, audit `user_created` fără parolă, `temporary_password` vizibil doar în T1; sesiunea poartă marcajul; `app_metadata` din client: 403, `user_metadata` nu atinge marcajul |
| H4 | `change_temporary_password` pe un cont fără marcaj; fără sesiune; cu aceeași parolă; cu o parolă nouă; a doua oară | 409 `not_temporary`, parola neschimbată; 401; 422 `same_password`, marcajul rămâne; 200: marcajul dispare, sesiunea curentă se reîmprospătează fără marcaj, parola temporară nu mai merge, cea nouă da; a doua oară 409 |

**Neverificat (E-4):** livrarea emailului de invitație în producție (local îl prinde Mailpit); șablonul și limita de emailuri ale serverului SMTP din proiectul Supabase; durata linkului din invitație în producție.

**Neverificat (E-5):** politica de parole a proiectului Supabase din producție (local, minimum 6 caractere; aplicația cere 8). Dacă proiectul cere mai mult, GoTrue refuză cu `weak_password`, iar mesajul din interfață e cel generic. „Secure password change” din producție: dacă e activ, schimbarea parolei temporare merge doar într-o sesiune recentă, ceea ce e cazul la prima intrare.

## I. Airbyte prin HTTP real (`tests/security/edge-airbyte.test.mjs`)

Funcția server `airbyte` (E-6) deschide o conexiune Postgres spre un server ales de client. Obiectivele: connection string-ul nu iese din funcție, doar `agency_admin` al clientului inspectează, iar funcția nu se conectează la adrese interne și nici necriptat. Rulează cu `npm run test:security`.

| ID | Vector | Rezultat așteptat |
|---|---|---|
| I1 | Fără Authorization; cheia anon sau service role ca Bearer; JWT semnat cu alt secret; `alg: none` (toate cu `sub` = admin T1) | 401; nicio inspecție contorizată; parola nu apare |
| I2 | agency_admin din T2 pe conexiunea din T1; strateg din T1; `connection_id` cu filtru PostgREST injectat | 404 fără consum / 403 / 400 |
| I3 | Connection string spre `localhost:54322` (baza Supabase locală), `db` (serviciul din rețeaua Docker), `172.17.0.1`, `169.254.169.254`, `[::1]`, `kong.internal`, `sslmode=disable` | `host_not_allowed` / `invalid_dsn` / `tls_required`; nicio conexiune deschisă, nimic consumat, credențiala `invalid`, parola nu apare |

Teste unitare (`supabase/functions/airbyte/*.test.ts`, `npm run test:connectors`):
- **SSRF:** IPv4 și IPv6 private, loopback, link-local, CGNAT, multicast, documentație, IPv4 mapat și NAT64; forme numerice care ajung la 127.0.0.1 prin `getaddrinfo` (`127.1`, `0x7f.1`, `2130706433`); caractere codate în host; nume care se rezolvă și într-o adresă privată. Conexiunea merge la IP-ul verificat.
- **Sesiunea:** parametrii din connection string în afară de `sslmode` sunt ignorați (`options=-c default_transaction_read_only=off`); se rulează doar SELECT-uri; identificatorii vin din catalog, citați (un tabel numit `x"; drop table t; --` rămâne în ghilimele).
- **Fără scurgeri:** parola nu apare în răspuns, în audit sau în erorile clasificate (mesajul serverului Postgres se aruncă).
- **Erori:** configurarea greșită marchează credențiala `invalid`; penele nu schimbă starea; încercarea pornită se contorizează.

Verificat cap-coadă pe edge runtime-ul local (26 oct. 2026), cu `postgres.js` 3.4.5 și o destinație Airbyte falsă (`tests/fixtures/airbyte/destination.sql`), pe TLS cu un CA propriu:
- detectarea Meta, Google Ads și TikTok, cu numele din cataloage; un tabel fără `GRANT` rămâne invizibil;
- o scriere (`create table`) e refuzată cu 25006 (sesiune read-only);
- clasificarea erorilor: parolă greșită → `auth`; bază inexistentă → `database_not_found`; certificat pentru alt nume, CA lipsă sau server fără TLS → `tls`; port închis → `unreachable`.

**Constatări din același test:** în edge runtime, `rejectUnauthorized: false` e ignorat (certificatul se verifică mereu), iar un certificat pe IP nu trece (`NotValidForName`). Funcția nu poate deci să cripteze fără verificare: serverul trebuie să aibă nume de domeniu și certificat valid (public sau cu CA atașat). E mai strict decât `sslmode=require` din libpq; e documentat în ghid.

**Colectorul (E-8, `connectors/airbyte`, `npm run test:connectors`):** aceleași verificări de adresă (`dsn.ts`) înainte de conexiune: un nume rezolvat într-o adresă privată e refuzat fără conexiune, iar destinația devine `invalid`. Conturile și fereastra merg ca parametri, identificatorii din catalog, doar SELECT-uri. Un cont legat și prin API nu se citește. Verificat cap-coadă pe un Postgres 16 local cu TLS și CA propriu (23 nov. 2026), cu `postgres.js` 3.4.5 în Node: conexiune la IP cu certificatul verificat pe nume; alt nume sau CA lipsă → `tls`; parolă greșită → `auth`; `create table` → 25006 (`not_read_only`); dintre duplicatele „append” ale aceleiași zile rămâne rândul extras ultimul. Constatare: fără `fetch_types`, `postgres.js` nu trimite corect un `text[]` ca parametru (22P02); lista de conturi (doar cifre) merge ca text separat prin virgulă.

**Neverificat (E-6):** egress-ul funcțiilor server din producție spre portul 5432 al serverului Airbyte; rezolvarea DNS în producție (`Deno.resolveDns`, testată local doar pe nume inexistente și interne); un server doar IPv6; comportamentul cu PgBouncer în față (parametrii de pornire ar putea fi ignorați: atunci inspecția se oprește cu `not_read_only`, nu citește); tabelele Airbyte reale ale agenției (testat pe structura documentată a fluxurilor, nu pe baza lor).

## CA. Clientul demonstrativ (`supabase/tests/database/63_demo_tenant.test.sql`, `tests/security/demo-tenant.test.mjs`)

Excepția de la regula 1: un singur client cu date fictive, marcat `tenants.is_demo`. Contract: `docs/contracts/demo-tenant.md`.

| ID | Vector | Rezultat așteptat |
|---|---|---|
| CA1 | Un utilizator (orice rol, inclusiv `agency_admin`) sau `anon` cheamă `demo_setup` / `demo_generate`, prin SQL și prin API | refuzat (`42501`, 401/403) |
| CA2 | Crearea unui client cu `is_demo = true` sau marcarea unui client existent, de către un administrator și cu `service_role`, prin SQL și prin API | refuzat de triggerul `tenants_demo_flag`; niciun client marcat |
| CA3 | Generatorul chemat direct pentru un client real sau pentru un brand care nu e al clientului demonstrativ | `42501` din `private.demo_require` |
| CA4 | Pregătirea și generarea, apoi compararea tuturor rândurilor celorlalți clienți (toate tabelele din `public`) cu amprenta de dinainte | identice: niciun rând al altui client scris, schimbat sau șters |
| CA5 | Utilizatorul unui client real citește clienți, branduri, date și analize; cere metricile brandului demo | nu vede nimic din Demo; metricile refuzate |
| CA6 | Utilizatorul clientului Demo citește brandurile, datele altor clienți, conexiunile; cere metricile unui brand real | vede doar „Cont Demo” și cifrele lui; restul gol sau refuzat |
| CA7 | Aceeași scădere bruscă la un brand real și la brandul demo | alerta apare doar pentru brandul real |
| CD1 | Trecerea pe numele nou (`private.demo_rename_from_aspirina`) chemată de un administrator sau de worker (`supabase/tests/database/65_demo_rename.test.sql`) | refuzat (`42501`): o rulează doar migrarea |
| CD2 | Trecerea, apoi compararea tuturor rândurilor celorlalți clienți cu amprenta de dinainte, inclusiv un client real care conține același cuvânt în date | identice; brandul demo păstrează id-ul, membrii și etichetele puse de oameni |
| CD3 | După trecere și rescriere, căutarea numelui vechi în toate coloanele de text ale clientului demonstrativ | niciun rând (în afara jurnalului de audit, care e istoric) |
| CA8 | Conexiunile demo | fără credențiale și fără secret; colectorii le sar (teste în `connectors/demo`, `connectors/robots`, `connectors/orchestrator`) |

`demo_setup` și `demo_generate` sunt în lista aprobată a funcțiilor din `public` (`04_security_inventory.test.sql`, A10), executabile doar de `service_role`. Funcțiile `private.demo_*` nu sunt executabile de `authenticated` sau `anon`.

**Neverificat:** rularea pe baza din staging (prima umplere, limita de timp a interogărilor); testul prin API nu pregătește clientul demonstrativ, ca să nu schimbe baza comună celorlalte fișiere.

## CF. SEOmonitor oprit, arhiva păstrată (`supabase/tests/database/66_seomonitor_retired.test.sql`)

Decizia CF: istoricul rămâne vizibil fără conexiune, sursele noi sunt `seranking` și `sevisible`, tokenurile vechi se șterg.

| ID | Vector | Rezultat așteptat |
|---|---|---|
| R1 | Versiunile curente din registru pentru poziții și răspunsuri AI | sursa `seranking`, respectiv `sevisible`; nicio definiție curentă cu sursa veche; versiunile vechi rămân |
| A1 | Un brand fără conexiune și fără date cere pozițiile și răspunsurile AI | `{"connected": false}` |
| A2 | Același brand, cu date de arhivă și o rulare veche eșuată a sursei oprite | paginile arată arhiva; indicatorul e `ok` pe săptămâna cu date și fără valoare pe una fără date |
| A3 | Arhiva unui brand nu „conectează” alt brand al aceluiași client | `{"connected": false}` pe celălalt brand |
| A4 | Utilizatorul altui client cere arhiva | `42501` |
| S1–S2 | Starea surselor și „Starea datelor” pentru un brand doar cu arhivă | `not_connected` (`no_connection`), cu data ultimei zile; zero eșecuri numărate; nicio problemă semnalată |
| S3 | `source_freshness.archive_only` | `true` doar unde există date fără conexiune; sursa oprită nu mai apare |
| S4 | După legarea proiectului SE Ranking, apoi a cheii contului | `credential_missing`, apoi conectat; SE Visible rămâne separat |
| D1 | O săptămână cu date urmată de una fără colectare | nicio alertă de scădere |
| C1–C3 | `private.retire_seomonitor_connections()` | arhivează conexiunile SEOmonitor, șterge tokenul din Vault, nu atinge alte conexiuni sau date; a doua rulare nu schimbă nimic; nu poate fi rulată de `authenticated`, `anon`, `service_role` |

Tot aici: `63_demo_tenant.test.sql` (G5: contul demonstrativ poartă sursele noi), `10_refresh_status.test.sql` și `49_brand_data_status.test.sql` (stările pe sursele noi), `supabase/functions/source-credentials/*.test.ts` (SEOmonitor nu mai e un furnizor testabil; propunerile din răspunsurile AI, filtrate pe client și brand), `tests/security/edge-credentials.test.mjs` (câmpul `ai_domains`).

## CF, etapa 3. SE Visible: întrebări și răspunsuri AI (`supabase/tests/database/68_sevisible_prompts.test.sql`, `connectors/sevisible/sevisible.test.ts`)

| ID | Vector | Rezultat așteptat |
|---|---|---|
| D1–D2 | Coloana `keywords.kind` | implicit `search`; altă valoare decât `search` / `ai_prompt` e respinsă |
| H1–H2 | Sursa curentă a cuvintelor după o colectare SE Visible mai nouă | rămâne proiectul de poziții; un brand doar cu întrebări AI nu are sursă de cuvinte |
| K1–K3 | Întrebările AI în lista de cuvinte și la termenii de brand | nu apar; numărul comun cu un cuvânt de căutare nu îi schimbă textul; nu fac un termen „urmărit” |
| A1–A5 | Un răspuns SE Visible în pagină | întrebarea lui (nu cuvântul de căutare cu același număr), subiectul ca grup, citările, competitorul legat pe domeniu, totalul pe platformă; grupul arhivei cu același număr își păstrează numele |
| C1 | Adminul altui client | nu citește întrebarea, întrebările urmărite sau răspunsurile (`42501`) |
| I1 | Ultima zi a arhivei, căutată de colector în răspunsuri, citări și prezențe | fiecare tabelă are index pe (client, brand, zi); pe citări indexul lipsea și întrebarea depășea limita de timp (CF-28) |
| Colector | Doi clienți, fiecare cu cheia lui | fiecare cerere poartă cheia clientului ei; toate rândurile rămân în clientul și brandul lor |
| Colector | Arhiva altui brand sau a altui client | nu mută ziua de început a brandului colectat |
| Colector | Cheia API | doar în antetul `Authorization`; nu apare în URL, în rezultate sau în `sync_runs` |
| Colector | Client demonstrativ, cheie lipsă sau invalidă | `not_connected`, nicio cerere, niciun `sync_run` |
| Colector | `401` față de `403` | doar `401` marchează cheia invalidă |
| Colector | Răspuns cu HTML, `<script>` sau link `javascript:` | textul salvat pentru afișare nu le conține; citările sunt doar adrese `http(s)` |
| Colector | Id de răspuns cu `/` sau alte caractere | respins înainte de a ajunge în adresa cererii |

**Neverificat:** o rulare încheiată pe un cont SE Visible real (prima, pe 30 dec. 2026, s-a oprit la citirea arhivei de citări, înainte de orice scriere: CF-28); migrația pe baza din staging.

## CF, etapa 2. SE Ranking: cuvinte din două surse (`supabase/tests/database/67_seranking_keyword_sources.test.sql`, `connectors/seranking/seranking.test.ts`)

Decizia CF-17: un brand are cuvinte din arhivă și din SE Ranking, iar numerele lor nu au legătură între ele.

| ID | Vector | Rezultat așteptat |
|---|---|---|
| H1 | Sursa curentă a cuvintelor (`private.brand_keyword_source`) | proiectul SE Ranking după prima colectare; arhiva cât timp e singura; nimic pentru un brand cerut sub alt client |
| K1–K4 | Lista de cuvinte pe o perioadă din arhivă, una nouă și una peste schimbare | o singură sursă pe perioadă; același număr din cealaltă sursă nu schimbă textul, poziția sau schimbarea de poziție |
| K5–K7 | Semnul de brand | fără termeni, niciun cuvânt SE Ranking nu e de brand; cu termeni, regula produsului; semnul sursei (arhiva) are întâietate |
| S1–S3 | „Urmărit” și cota de căutare | doar cuvintele sursei curente; la un brand nelegat încă, arhiva |
| A1–A3 | Întrebarea unui răspuns AI din arhivă | textul cuvântului scris de aceeași conexiune, în listă, în răspunsul deschis și în golurile față de competitori |
| C1 | Adminul altui client cere cuvintele, întrebarea și sursa cuvintelor | `42501`, respectiv nimic |
| C2 | `anon` pe cele două ajutoare; `prosecdef` | fără drept de execuție; ambele INVOKER |
| Colector | Doi clienți, fiecare cu cheia lui | fiecare cerere poartă cheia clientului ei; rândurile fiecăruia rămân în clientul și brandul lui |
| Colector | Arhiva altui brand sau a altui client | nu mută ziua de început a brandului colectat |
| Colector | Cheia API | doar în antetul `Authorization`; nu apare în URL, în rezultate sau în `sync_runs` |
| Colector | Client demonstrativ, cheie lipsă sau invalidă | `not_connected`, nicio cerere, niciun `sync_run` |

**Neverificat:** nicio rulare pe un cont SE Ranking real (colector scris din documentație); migrația pe baza din staging.


**Neverificat:** rularea migrației pe baza din staging (numărul real de conexiuni și tokenuri SEOmonitor); suita `tests/security` rulează doar în CI.


## CK. Autentificarea în doi pași și resetările (`tests/security/edge-mfa.test.mjs`, `supabase/tests/database/70_mfa_superadmin.test.sql`)

- **Poarta:** `api_gate.require_mfa`, legată prin `pgrst.db_pre_request`, refuză cu 403 orice cerere REST, RPC sau GraphQL a unei sesiuni fără `aal2`. RLS rămâne neschimbat. Funcțiile server verifică același câmp după ce GoTrue validează tokenul. Storage și Realtime nu trec prin poartă, dar nu au nicio politică; garda A16 pică dacă apare una fără verificarea `aal`.
- **Excepție E10, extinsă:** `is_superadmin` și `authorize_account_reset`, doar service_role. Lista `private.superadmins` nu poate fi citită sau scrisă nici de service_role.

| ID | Vector | Rezultat așteptat |
|---|---|---|
| CK1 | Sesiune `aal1` sau fără `aal`, ca `agency_admin`: toate tabelele, RPC, scriere, GraphQL, funcțiile server | 403, nimic citit sau scris; cu `aal2` merge |
| CK2 | Cod greșit; doar parola la un cont cu 2FA: date, factor nou, ștergerea factorului, schimbarea parolei | refuzate; codul bun dă acces |
| CK3 | Resetări cerute de `agency_admin` fără drept, strateg, admin din alt client, `aal1`; superadmin pe alt client sau pe sine | refuz, contul neatins; resetarea permisă închide sesiunile vechi, păstrează 2FA și lasă audit fără parolă |

**Riscuri acceptate:** la prima configurare, cine are parola configurează aplicația. Un superadmin care resetează și parola, și 2FA poate intra în contul persoanei; ambele resetări rămân în audit. Un token emis înaintea unei resetări rămâne valabil la API-ul de date cel mult o oră.
