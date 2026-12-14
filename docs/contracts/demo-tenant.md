# Clientul demonstrativ

Decizia CA (migrația `20261211090000_demo_tenant.sql`). Un singur client, „Demo”, cu brandul **Cont Demo** (domeniul fictiv `cont-demo.example`; până la decizia CD s-a numit aspirina.ro), are date fictive la toate capitolele, pentru prezentări. E singura excepție de la regula 1 („fără date demo”) și e scrisă ca excepție în `CLAUDE.md`.

Părți: marcajul `tenants.is_demo`, funcțiile SQL `public.demo_setup` și `public.demo_generate`, workerul `connectors/demo/refresh.ts`, scriptul `scripts/demo-refresh.ts` (`npm run demo:refresh`) și fluxul `.github/workflows/demo-refresh-daily.yml`.

## Marcajul

`tenants.is_demo boolean not null default false`. Se pune doar din `demo_setup`. Triggerul `tenants_demo_flag` refuză cu `42501` orice creare a unui client marcat și orice schimbare a marcajului venită din altă parte, inclusiv cu `service_role`. Un client real nu poate deveni demonstrativ, iar clientul demonstrativ nu poate deveni „real”.

Interfața citește marcajul odată cu numele clientului (`Brand.is_demo`) și scrie pe fiecare pagină a brandului, și la tipărire: „Date demonstrative. Brandul, competitorii și toate cifrele de pe această pagină sunt fictive și servesc doar la prezentarea aplicației.”

## Pregătirea

`public.demo_setup() returns jsonb`

- Creează, dacă lipsesc, clientul (`slug = demo`, nume „Demo”) și brandul (`slug = cont-demo`, nume „Cont Demo”, domeniu `cont-demo.example`), apoi configurarea: conexiuni, grupuri și cuvinte cheie, setul de competitori.
- **La creare** îi face membri `agency_admin` ai clientului Demo pe administratorii de agenție activi ai clienților reali activi, ca să-l poată prezenta și administra. Nu creează niciun cont și niciun rol de client. La rulările următoare nu mai adaugă pe nimeni.
- Dacă brandul sau clientul e arhivat, nu scrie nimic.

Răspuns: `{ status: 'ok', created, tenant_id, brand_id, admins, data_from, data_through }` sau `{ status: 'archived', tenant_id }`. `data_from` și `data_through` sunt prima și ultima zi de trafic scrisă (`null` înainte de prima generare).

## Generarea

`public.demo_generate(p_from date default null, p_to date default null) returns jsonb`

- Implicit ultimele 7 zile, până ieri (Europe/Bucharest). Cel mult 62 de zile pe apel; un capăt din viitor e adus la ieri. Interval întors sau prea lung: `22023`.
- Fără client demonstrativ activ: `{ status: 'not_set_up' }`, fără nicio scriere.
- Scrie în aceleași tabele și cu aceleași chei naturale ca importurile și conectorii (upsert): trafic (`web_daily`, `web_key_events`, `web_device_daily`, `web_active_users_interval`, `source_reconciliations`), căutare (`search_daily`, `search_queries`, `index_inspections`, `sitemap_checks`), experiență (`clarity_daily`), poziționări (`rank_observations`), AI (`ai_answers`, `ai_citations`, `ai_brand_observations`, `ai_crawler_access`, totalurile zilnice prin `refresh_ai_daily`), paid (`paid_daily`, `paid_budgets`), social (`social_daily`, `social_posts`, `competitor_social_daily`), mențiuni (`mentions`, `topic_mentions`, `competitor_mentions`), reclamele competitorilor (`competitor_ads`), câte o rulare reușită pe sursă în `sync_runs`.
- La rularea „la zi” (`p_to` = ieri) scrie și câte o analiză publicată pentru fiecare dintre ultimele trei luni încheiate care au date, cu recomandări și acțiuni. Autorul e primul `agency_admin` sau `strategist` al clientului Demo; fără un asemenea membru, analizele lipsesc (`has_author: false`).
- **Valorile sunt o funcție de dată**, nu de hazard: aceeași zi dă aceleași cifre la orice rulare. Seriile au creștere lentă, sezon rece, zile de săptămână și un zgomot mic reproductibil.

Răspuns: `{ status: 'ok', tenant_id, brand_id, from, to, has_author, rows: { ga4, gsc, clarity, seranking, sevisible, paid, planable_analytics, planable_listening, insights? } }`.

### Ce e inventat

- Competitorii: Febrosan, Dolvex, Algonis, Racilin, cu domenii `.example` (rezervate, nu pot exista pe internet). Niciun brand real.
- Sursele citate în răspunsurile AI: doar domenii `.example`, inclusiv cel al brandului.
- Răspunsurile AI se încheie cu „(Răspuns demonstrativ, scris pentru prezentare.)”. Mențiunile negative vorbesc doar despre preț, stoc, site și livrare, niciodată despre efecte ale unui produs.
- Reclamele competitorilor nu au link (`source_url` e `null`).

## Garanții

- **Doar în clientul demonstrativ.** Fiecare funcție a generatorului începe cu `private.demo_require(tenant, brand)`: `42501` dacă clientul nu e marcat `is_demo` sau brandul nu e al lui. Fiecare rând poartă explicit `tenant_id` și `brand_id` (regula 3). Testul `63_demo_tenant.test.sql` compară amprenta tuturor rândurilor celorlalți clienți înainte și după.
- **Doar workerul.** `demo_setup` și `demo_generate` sunt `SECURITY INVOKER`, executabile doar de `service_role`; funcțiile `private.demo_*` la fel. `authenticated` și `anon` primesc `42501`.
- **Izolare.** Clientul Demo e un client ca oricare: RLS îl ascunde de utilizatorii celorlalți clienți, iar utilizatorul clientului Demo nu vede nimic din ceilalți.
- **Fără colectare.** Conexiunile demo nu au credențiale (`credential_status = 'missing'`), iar colectorii sar explicit peste clienții demonstrativi (`connectors/shared/demo.ts`): nicio cerere către un furnizor, nicio rulare eșuată, niciun buget consumat.
- **Fără alerte și fără e-mailuri.** `metric_drop_candidates` sare peste clienții demonstrativi; generatorul nu scrie în `ops_notifications` și `pv_notifications`.

## Rularea zilnică

`connectors/demo/refresh.ts` cheamă `demo_setup`, apoi `demo_generate` pe ferestre de 5 zile, de la vechi spre nou: prima dată 460 de zile de istoric (ca să existe și comparația cu anul trecut), apoi de la ultima zi scrisă, cu 3 zile de suprapunere. Dacă baza taie o fereastră la timp (`57014`), fereastra se înjumătățește și se reia. Răspunsul fiecărei ferestre e verificat: alt client, alt brand sau alt interval decât cele cerute oprește rularea.

Fluxul `demo-refresh-daily` rulează zilnic la 00:20, ora României, pornit de programatorul colectărilor (`server/scheduler/schedule.json`, decizia BJ): perioada implicită a paginilor se termină ieri, iar cron-ul GitHub întârzie cu ore. Cron-urile din fișier (22:20 și 03:40 UTC) rămân ca rezervă. Fluxul e pornit implicit și se oprește cu variabila `DEMO_REFRESH_ENABLED = false`.

## Limite cunoscute

- Ecranul agenției „Starea datelor” arată GA4, Search Console, Clarity, poziționările și AI ca „neconectate” pentru brandul demo: conexiunile nu au credențiale, iar ecranul spune adevărul. Paginile brandului au toate cifrele. Clientul nu vede acest ecran.
- Indicatorii care nu au date la niciun brand (de exemplu „AI Recommendation Rate”, reach-ul din Social) rămân fără valoare și la Demo.
- Redenumirea din decizia CD (migrația `20261212090000_demo_rename.sql`): brandul și-a păstrat id-ul; rândurile cu numele vechi au fost șterse doar din clientul demonstrativ, iar istoricul a fost rescris de `demo-refresh-daily`. Textul unei mențiuni demo se rescrie la fiecare rulare; eticheta de sentiment odată pusă rămâne. Jurnalul de audit păstrează numele vechi în rândurile de la creare.
- Clientul Demo nu se poate șterge (jurnalul `audit_events` îl ține); se oprește arhivând site-ul „Cont Demo”.
