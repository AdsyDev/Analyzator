# Runbook operațional

## Refresh săptămânal
_De completat._ Sincronizare marți la 06:00 Europe/Bucharest pentru săptămâna anterioară (luni-duminică); reimport al ultimelor 35 de zile pentru sursele mutabile.

## Colectare zilnică Clarity

- Configurarea: `source_connections` cu `provider = 'clarity'`; tokenul e în Vault. Vezi `docs/contracts/clarity.md`.
- Setare sau rotire token, până există UI-ul:
  `npm run set-source-token -- --connection <uuid> --email <admin> [--validate]`
  Parola și tokenul se dau pe stdin, nu ca argumente. `--validate` consumă 1 din cele 10 apeluri zilnice.
- **Rulare programată:** `.github/workflows/clarity-daily.yml`, zilnic la 22:05 UTC (01:05 vara, 00:05 iarna, ora României). Stochează ziua anterioară în Europe/Bucharest.
  - **Activare:** GitHub → Settings → Secrets and variables → Actions → Variables → `CONNECTOR_CLARITY_ENABLED = true`. Fără ea, cron-ul pornește, dar jobul e sărit.
  - **Secrete** în environment-ul GitHub `staging`: `SUPABASE_URL` și `SUPABASE_SERVICE_ROLE_KEY`. Tokenurile Clarity rămân în Vault.
  - **Rulare manuală:** Actions → clarity-daily → Run workflow (`workflow_dispatch`, activ și când variabila e oprită). **Fiecare rulare consumă 4 din cele 10 apeluri zilnice per proiect.**
- Rulare locală: `npm run collect:clarity` (cu `SUPABASE_URL` și `SUPABASE_SERVICE_ROLE_KEY` în mediu). Nu pornește sub 4 apeluri rămase azi (UTC).
- **Prima rulare reală** (forma e derivată din documentație, neconfirmată):
  1. Rulează manual, pe un singur brand dacă se poate.
  2. În `sync_runs.errors` caută codurile `parser_unconfirmed_field` / `parser_unknown_field`: ele dau numele reale ale câmpurilor pentru Scroll Depth, Rage Click Count etc.
  3. Completează `FIELD_MAP` în `connectors/clarity/parse.ts`, contractul și registrul (versiune nouă a definițiilor, ieșire din `draft`), cu teste pe fixtures reale.
  4. Verifică `PagesPerSessionPercentage` (pagini per sesiune sau procent).
- Diagnostic: `sync_runs` (status, `errors` cu dimensiunile necolectate și notele parserului), `provider_api_calls` (apelurile zilei) și `clarity_daily` (`payload_hash`, `collected_at`).
- `empty_payload`: Clarity a răspuns fără rânduri pentru dimensiunea respectivă; restul s-a scris. Pe o rulare reușită e doar o observație (o defalcare goală, celelalte cu date; decizia BU). Rularea e `partial` când totalurile (`all`) sunt goale sau când toate cele trei defalcări sunt goale (nicio vizită înregistrată: verifică dacă tagul Clarity e pe site). `invalid_payload`: forma răspunsului s-a schimbat; nu s-a scris nimic pentru dimensiunea respectivă, verifică parserul.
- `failed` cu `insufficient_budget`: sub 4 apeluri rămase azi (UTC); nu s-a trimis nicio cerere. Rulează a doua zi.
- 429: limita zilnică Clarity atinsă; nu reîncerca azi.
- Token refuzat (401/403): starea devine `invalid`, iar conexiunea e sărită până la un token nou.
- Recuperare după o zi pierdută: `numOfDays` 2–3 dă un agregat pe 48–72 h (`window_days` 2–3), nu zile separate; nu se folosește ca zi reală. Pentru pilot, ziua pierdută rămâne lipsă (acoperire < 100%).

## Hosting: aplicația web (SPA)

Rutele aplicației sunt în browser (`/brands/:brandId/<modul>`, `/admin/<pagină>`, `/login`). Serverul de producție trebuie să **redirecționeze orice cale către `index.html`** (SPA fallback, cu status 200), altfel o reîncărcare sau un link direct dă 404. Fișierele din `assets/` rămân servite ca atare. Verifică după deploy că `/brands/<id>/overview` se deschide direct din bara de adrese.

**Host: Cloudflare Workers (static assets), `app.analyzator.ro`.**

- Configurația: `wrangler.jsonc` în rădăcină (Worker `analyzator-web`, `not_found_handling: single-page-application`, custom domain `app.analyzator.ro`; DNS-ul se creează la deploy). Headerele de securitate: `apps/web/public/_headers`.
- Fișierele din `/assets/` trec prin `server/web/worker.ts` (decizia CH), care le pune și cache-ul: cele găsite se păstrează un an, cele lipsă dau 404 și nu se păstrează. Verifică după deploy: `curl -I https://app.analyzator.ro/assets/nu-exista.js` dă 404 cu `cache-control: no-store`, iar `/brands/<id>/overview` dă 200.
- Deploy din git cu Workers Builds (Workers & Pages → Worker `analyzator-web` → Settings → Builds), branch `main`:
  - Root directory: `/` (aplicația importă `analytics/` din rădăcină).
  - Build command: `npm ci --prefix apps/web && npm run build` (dependențele din rădăcină se instalează automat; Node din `.nvmrc`).
  - Deploy command: `npx wrangler deploy`.
  - Build variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publice prin design), opțional `VITE_SUPPORT_EMAIL`. Niciodată `SUPABASE_SERVICE_ROLE_KEY` sau `VITE_DESIGN_PREVIEW`.
- Supabase → Authentication → URL Configuration: Site URL `https://app.analyzator.ro`, Redirect URLs `https://app.analyzator.ro/login`. Fără ele, linkurile de invitație și resetare parolă duc în altă parte.
- `APP_BASE_URL=https://app.analyzator.ro`: ca GitHub Variable (citită de `weekly-refresh` și `notifications-dispatch`) și ca secret al funcției `notify` în Supabase (linkurile din notificări).
- Variabilele de build se citesc la build: după o schimbare, rulează din nou deploy-ul (Retry build).
- **Ordinea la un merge cu migrații (de ex. Etapa 2, 10 nov. 2026):** aplicația web și migrațiile se publică separat. Workers Builds publică interfața imediat; `supabase-deploy` rulează întâi gate-ul și abia apoi `db push`. În fereastra dintre ele, interfața nouă merge pe baza veche: sertarul de dovezi arată „Dovezile nu au putut fi încărcate”, iar o acțiune cu efort sau KPI nu se salvează. Restul ecranelor nu depind de migrație. Dacă `supabase-deploy` pică, interfața rămâne în această stare până la reparare; verifică rularea din Actions după fiecare merge care atinge `supabase/`.

Build-ul de staging și cel de producție se fac fără `VITE_DESIGN_PREVIEW`: variabila oprește build-ul în orice mod în afară de `development` și `design-preview` (vezi README, „Previzualizare design"). Nu o seta în mediul CI.

## Site-ul de prezentare: `analyzator.ro` (decizia CI)

Site static în `apps/site/public`, fără build, fără chei și fără Supabase. Worker-ul `analyzator-site` (`server/site`) face redirecționările și ține adresa de probă în afara motoarelor de căutare. Local: `npx wrangler dev --config apps/site/wrangler.jsonc --local-protocol https` (fără https, redirecționarea spre https se repetă la nesfârșit).

**Pasul 1, adresa de probă:** Cloudflare → Workers & Pages → Create → Import a repository → `AdsyDev/Analyzator`. Numele proiectului: exact `analyzator-site`. Ramura: `main`, fără build-uri pentru alte ramuri. Root directory: `/`. Build command: gol. Deploy command: `npx wrangler deploy --config apps/site/wrangler.jsonc`. Build watch paths: `apps/site/*`, `server/site/*`. Nicio variabilă. Site-ul apare pe `analyzator-site.<subdomeniu>.workers.dev`.

**Pasul 2, lansarea pe domeniu:**

1. Notează înregistrările DNS actuale ale `analyzator.ro` și `www` (A, AAAA, CNAME) și ce servesc: sunt drumul de întoarcere. **MX și TXT nu se ating**: de ele depinde emailul.
2. Domeniile stau în `routes`, în `apps/site/wrangler.jsonc`, și se leagă la prima publicare după merge. **Cloudflare nu înlocuiește înregistrările DNS existente**: publicarea pică cu „already has externally managed DNS records” (cod 100117). Șterge de mână doar A-ul pentru `analyzator.ro` și CNAME-ul `www`, apoi apasă imediat Retry build; între timp site-ul e indisponibil cam un minut.
3. Verifică: `https://analyzator.ro` dă 200 fără `X-Robots-Tag`; `https://www.analyzator.ro` dă 301 spre domeniul simplu; `https://analyzator.ro/auth/login` dă 301 spre `https://app.analyzator.ro/login`; emailul funcționează.

Întoarcere: scoate domeniile din Worker (Settings → Domains & Routes), pune la loc înregistrările notate, apoi scoate `routes` din configurare printr-un PR; altfel următoarea publicare le leagă din nou. Serverul vechi rămâne pornit câteva zile după lansare.

## Google Tag Manager și GA4 (decizia CL)

Container `GTM-TMJBTJGW`, cu GA4 `G-ZP7LMTXQGR`, pe `analyzator.ro` (`apps/site/public/consent.js`) și `app.analyzator.ro` (`apps/web/src/lib/usage.ts`). Se încarcă doar după „Accept”.

- **Verificare după publicare:** deschide site-ul într-o fereastră privată, apasă „Accept” și caută vizita în GA4 → Realtime. Fără acord nu apare nimic, deci cifrele din GA4 sunt mai mici decât traficul real; totalul fără cookie-uri e în Cloudflare Web Analytics.
- **Înainte de un tag nou în GTM:** rulează și în aplicație, unde sunt date de client. Vezi CL-5. Pe site, un domeniu nou trebuie adăugat și în CSP (`apps/site/public/_headers`).
- TXT-ul `google-site-verification` din DNS nu se șterge: ține verificarea din Search Console.

## Programatorul colectărilor (decizia BJ)

Rulările programate de GitHub pornesc cu ore întregi întârziere (8 până la 23 de ore, măsurat în noiembrie și decembrie 2026). Colectările rămân în GitHub Actions, dar ora o dă un Worker Cloudflare, `analyzator-scheduler`, care le pornește prin `workflow_dispatch`.

- **Codul:** `server/scheduler` (`worker.ts`, `run.ts`, `schedule.ts`, `github.ts`), cu teste în `npm run test`. Configurarea Worker-ului: `server/scheduler/wrangler.jsonc`.
- **Programul:** `server/scheduler/schedule.json`, în **ora României** (nu se mută la schimbarea orei). Oglinda lui din aplicație e `apps/web/src/lib/schedule.ts`; un test le compară. O oră se schimbă în amândouă, în același pull request.

  | Colectare | Când (ora României) |
  |---|---|
  | `clarity-daily` | zilnic, 00:05 |
  | `demo-refresh-daily` (datele demonstrative, decizia CA) | zilnic, 00:20 |
  | `planable-daily` | zilnic, 05:15 |
  | `google-daily` | zilnic, 06:00 |
  | `seranking-daily` (pozițiile în Google, decizia CF) | zilnic, 06:30 |
  | `sevisible-daily` (răspunsurile asistenților AI, decizia CF) | zilnic, 07:00 |
  | `gsc-index-daily` | zilnic, 07:30 |
  | `airbyte-daily` | zilnic, 08:20 |
  | `google-ads-weekly`, `meta-weekly`, `tiktok-weekly` | marți, 06:00 |
  | `ads-transparency-weekly` | marți, 07:00 |
  | `robots-weekly` | marți, 07:45 |

  De la decizia BK (4 dec. 2026) Google Analytics, Search Console, inspecția de indexare și pozițiile din Google se colectează zilnic; până atunci rulau săptămânal, sub numele `google-weekly`, `gsc-index-weekly` și `seomonitor-weekly` (așa apar în istoricul din Actions). Fluxul `seomonitor-daily` a fost scos pe 14 dec. 2026 (decizia CF); pozițiile și răspunsurile AI au intrat din nou în program odată cu colectorii SE Ranking (`seranking-daily`) și SE Visible (`sevisible-daily`). Reclamele concurenților și accesul roboților AI rămân săptămânale. Răspunsurile AI se colectează zilnic, dar pagina lor și acoperirea canalului se măsoară pe săptămâni: în „Starea datelor” frecvența lor e „Zilnic (măsurare săptămânală)”.

- **Reguli ale programului** (verificate la pornirea Worker-ului și în teste): minutul e multiplu de 5, fiindcă Worker-ul e trezit la 5 minute; ora 3 e interzisă, fiindcă în noaptea schimbării orei 03:00–03:59 lipsește sau apare de două ori.
- **Cum lucrează:** la fiecare tură pornește colectările programate exact atunci, cu `scheduled = true`. La tura următoare verifică în GitHub că rularea a apărut; dacă lipsește, o mai pornește o dată. La fiecare oră fixă verifică tokenul. O problemă face tura să apară ca eșuată în Cloudflare, cu motivul în mesaj. Tokenul nu apare în niciun mesaj.
- **Comutatoarele:** o pornire făcută de programator respectă `CONNECTOR_*_ENABLED`, ca și cron-ul; o sursă dezactivată apare ca rulare sărită. O rulare manuală (Actions → Run workflow, cu „scheduled” nebifat) merge oricând, ca până acum.
- **`SCHEDULER_EXTERNAL`** (GitHub → Settings → Secrets and variables → Actions → Variables): cu `true`, cron-urile din workflow-uri sunt ignorate și pornește doar programatorul. Fără variabilă, cron-urile lucrează ca înainte. Cron-urile rămân în fișiere ca rezervă.
- **Ce nu trece prin programator:** `weekly-refresh` și `notifications-dispatch` rămân pe cron-ul GitHub.

**Punerea în funcțiune (o singură dată).** Numele meniurilor Cloudflare și GitHub pot diferi ușor.

1. Token GitHub „fine-grained”: Resource owner `AdsyDev`, doar repo-ul `Analyzator`, permisiunea Actions: Read and write, expirare la un an. Nu se scrie în repo, în chat sau în documente.
2. Cloudflare → Workers & Pages → Create → Import a repository → `AdsyDev/Analyzator`. Numele proiectului: exact `analyzator-scheduler`. Ramura: `main`. Build command: gol. Deploy command: `npx wrangler deploy --config server/scheduler/wrangler.jsonc`.
3. În Worker: Settings → Variables and Secrets → Add → tipul **Secret**, numele `GITHUB_TOKEN`, valoarea tokenului. Până la acest pas, turele apar ca eșuate cu „Lipsește secretul GITHUB_TOKEN”; e de așteptat.
4. Verificare: în Worker, la Logs (sau Observability), după următoarea oră fixă nu mai apare nicio tură eșuată. O tură eșuată cu „tokenul GitHub e refuzat” sau „nu are permisiunea” înseamnă că tokenul trebuie refăcut.
5. Abia apoi, în GitHub: variabila `SCHEDULER_EXTERNAL` = `true`. Între pașii 3 și 5, o colectare a cărei oră trece rulează de două ori (o dată de la fiecare); scrierea e idempotentă, dar Clarity are doar 10 apeluri pe zi, deci pasul 5 se face înainte de miezul nopții.
6. Prima confirmare reală: în Actions, rularea `clarity-daily` de la 00:05 apare cu evenimentul `workflow_dispatch`, nu `schedule`.

**Când ceva nu merge.**

- Tokenul a expirat sau a fost șters: turele apar eșuate în Cloudflare și nicio colectare nu mai pornește. Pe loc: șterge `SCHEDULER_EXTERNAL` (sau pune `false`) și cron-urile GitHub preiau. Apoi token nou, pus în secretul Worker-ului, și variabila înapoi pe `true`.
- O colectare n-a pornit la oră: caută tura în jurnalul Worker-ului (apare doar dacă a pornit ceva sau a eșuat ceva) și rularea în Actions. O rulare sărită înseamnă `CONNECTOR_*_ENABLED` diferit de `true`.
- GitHub fără mașini libere: rularea stă în coadă câteva minute; ora devine „în câteva minute”, nu „la secundă”.

## Utilizatori și invitații

Administrare → Utilizatori (doar `agency_admin`): numele și emailul fiecărei persoane, „Trimite invitație” și „Retrimite invitația” pentru cine nu a intrat încă. Ambele trec prin funcția server `users` (contract: `docs/contracts/users.md`), publicată automat de `supabase-deploy` împreună cu celelalte funcții.

- **Secrete ale funcțiilor** (Supabase → Edge Functions → Secrets, deja folosite de `oauth` și `notify`): `APP_BASE_URL` = `https://app.analyzator.ro`, ca linkul din email să ducă la `/login`; `ANALYZATOR_APP_ORIGIN` = aceeași adresă.
- **Redirect URLs** (Authentication → URL Configuration): `https://app.analyzator.ro/login` trebuie să fie în listă (vezi „Hosting”). Altfel linkul duce la Site URL.
- **Serverul de email.** Serverul implicit al Supabase trimite foarte puține emailuri pe oră și e gândit pentru teste. Pentru invitații către clienți, configurează un SMTP propriu: Authentication → Emails → SMTP Settings, de exemplu Resend, deja folosit pentru notificări. Altfel invitațiile pot da „S-au trimis prea multe emailuri” (429) sau pot să nu ajungă.
- **Șablonul emailului:** Authentication → Emails → „Invite user”. Implicit e în engleză („You have been invited”); se traduce în română, păstrând `{{ .ConfirmationURL }}`.
- **Durata linkului:** Authentication → Providers → Email → „Email OTP Expiration”. După expirare, persoana apare „Invitație neacceptată”, iar adminul apasă „Retrimite invitația”.
- **Cine poate invita:** doar `agency_admin` activ al clientului. Persoana primește rolul și brandurile alese; un cont deja activ primește doar accesul, fără email. Fiecare invitație lasă în `audit_events` evenimentul `user_invited`, cu cine a invitat.
- Revocarea, rolul și accesul la branduri se schimbă din același tabel, ca până acum.
- **Cont creat direct, cu parolă temporară (E-5).** În „Adaugă o persoană”, varianta „Creează contul cu parolă temporară” creează contul activ, fără email (merge și fără SMTP). Administratorul alege parola sau apasă „Generează”; parola apare o singură dată, în fereastra de confirmare, și se transmite pe un canal sigur. La prima intrare, persoana e oprită pe „Schimbă parola temporară” până alege o parolă nouă, diferită de cea temporară; până atunci, în tabel apare „Parolă temporară”. Doar pentru adrese fără cont: pentru un cont existent se folosește invitația, care acordă doar accesul. Crearea lasă în `audit_events` evenimentul `user_created`, cu cine a creat contul.
- **Parolă uitată sau parolă temporară pierdută:** persoana folosește „Ai uitat parola?” (cere SMTP) sau un superadmin apasă „Resetează parola” în tabel și îi transmite parola temporară.
- **Autentificarea în doi pași (CK).** Obligatorie pentru toți. În Supabase → Authentication → Multi-Factor, TOTP trebuie să fie activat (Enabled) **înainte** de publicare: fără el nimeni nu poate intra. `supabase/config.toml` se aplică doar local.
- **Telefon pierdut:** un superadmin verifică cererea cu persoana, apoi apasă „Resetează 2FA”. Dacă singurul superadmin și-a pierdut telefonul, din SQL Editor: `delete from auth.mfa_factors where user_id = (select id from auth.users where email = '<adresa>');`
- **Superadminii.** Lista se schimbă doar din Supabase → SQL Editor. Persoana trebuie să fie și administrator de agenție la clienții respectivi. Recomandat: cel puțin două persoane.
  - Adăugare: `insert into private.superadmins (user_id) select id from auth.users where email = '<adresa>';`
  - Scoatere: `delete from private.superadmins where user_id = (select id from auth.users where email = '<adresa>');`

## SEOmonitor (oprit) și sursele care îl înlocuiesc

Integrarea cu SEOmonitor a fost scoasă pe 14 dec. 2026 (decizia CF). Pozițiile în Google vor veni din SE Ranking, iar răspunsurile asistenților AI din SE Visible.

- **Ce nu mai există:** colectorul (`npm run collect:seomonitor`), fluxul `seomonitor-daily`, cardul de conectare și maparea grupurilor pe branduri. Variabilele `SEOMONITOR_API_TOKEN` și `CONNECTOR_SEOMONITOR_ENABLED` nu mai sunt citite de nimic și pot fi șterse din GitHub.
- **Ce rămâne:** tot istoricul. Paginile „Căutări și SEO” și „Vizibilitate în AI” arată datele adunate până la oprire; rulările vechi apar în istoricul sincronizărilor ca „SEOmonitor (sursă oprită)”. Tabelele `seomonitor_*` nu se șterg.
- **Tokenurile:** migrația a arhivat conexiunile SEOmonitor ale clienților și a șters tokenurile lor din Vault (`private.retire_seomonitor_connections()`). Tokenul din contul SEOmonitor poate fi revocat la furnizor.
- **Până la legarea surselor noi:** în „Starea datelor”, canalele „Poziții în căutări” și „Răspunsuri AI” apar „neconectate”; fâșia de actualitate a paginilor arată „Istoric” lângă data ultimei zile adunate. Nu e o defecțiune și nu pornește alerte. Pe perioadele fără date, paginile spun „Pentru perioada selectată nu avem date pentru …”.
- **Legarea surselor noi:** cheia contului SE Ranking se salvează o dată pe client (`seranking_account`), apoi fiecare site primește proiectul lui (`seranking`, `sevisible`). Se face din aplicație, în pagina site-ului (cardurile SE Ranking și SE Visible): cheia cu „Testează conexiunea”, apoi proiectul ales din lista văzută de cheie. Pașii: `docs/connectors/seranking.md`. După legare, setează variabilele GitHub `CONNECTOR_SERANKING_ENABLED` și `CONNECTOR_SEVISIBLE_ENABLED` pe `true` sau rulează manual `seranking-daily` și `sevisible-daily`.
- **SE Ranking (pozițiile în Google):** colectorul există din 14 dec. 2026 (`npm run collect:seranking`, fluxul `seranking-daily`, zilnic la 06:30). Pornește singur doar cu variabila GitHub `CONNECTOR_SERANKING_ENABLED = true`; rularea manuală merge oricând. Scrie doar zile de după arhivă, deci nu dublează istoricul. A fost scris din documentație, fără cheie reală: după prima rulare, citește jurnalul ei (motoarele alese și cele sărite apar ca note) și lista „De confirmat la prima rulare reală” din `docs/contracts/seranking.md`. Coduri: `site_not_found` (proiectul nu e în cont), `no_google_engine` (proiectul nu are motor Google), `access_denied` (cheia refuzată; se salvează una nouă).
- **SE Visible (răspunsurile asistenților AI):** colectorul există din 14 dec. 2026 (`npm run collect:sevisible`, fluxul `sevisible-daily`, zilnic la 07:00). Pornește singur doar cu variabila GitHub `CONNECTOR_SEVISIBLE_ENABLED = true`; rularea manuală merge oricând. Folosește cheia contului SE Ranking și scrie doar zile de după arhivă. Colectează cele patru platforme ale produsului; ține un răspuns pe întrebare, platformă și zi. A fost scris din documentație: după prima rulare, citește notele din jurnal (platforme sărite, răspunsuri în plus, branduri fără domeniu) și lista „De confirmat la prima rulare reală” din `docs/contracts/sevisible.md`. Coduri: `project_not_found` (proiectul nu e în cont), `no_supported_engine` (proiectul nu urmărește nicio platformă a produsului), `budget_exhausted` (prea multe răspunsuri pentru o rulare: restul vin la următoarea, fără nicio intervenție), `access_denied` (cheia refuzată sau fără drept pe SE Visible). **Competitorii apar în pagini doar dacă domeniul lor din SE Visible e același cu cel din setul de competitori al brandului.**
- Coduri din rulările vechi (`mapped_group_missing`, `campaign_not_found`, `ai_competition_undated`, `ai_daily_not_refreshed`) rămân explicate în interfață, pentru istoricul sincronizărilor. Ghidul vechi: `docs/connectors/seomonitor.md` (arhivă).

## Incidente
_De completat._ 401 → verifică tokenul; 403 → verifică permisiunile; fără reîncercări agresive.

### „Metricile nu au putut fi calculate. Reîncearcă.” pe toate cardurile unei pagini (decizia BL)

Cardurile unei pagini cer toți indicatorii într-o singură cerere `brand_metrics`; dacă cererea eșuează, pică toate. Colectarea poate fi în regulă: se vede în „Starea datelor”.

1. În browser, Network → cererea `rpc/brand_metrics` → răspunsul. Codul `57014` înseamnă că baza a oprit cererea la limita de timp (8 secunde pentru utilizatorii autentificați); `42501` înseamnă lipsă de acces.
2. La `57014`, caută vederea de observații a metricilor paginii (`private.metric_observations` alege vederea după prefixul cheii). Filtrul cererii e pe `tenant_id`, `brand_id`, `metric_key` și `date`: trebuie să ajungă la tabele. Un CTE folosit de mai multe ramuri sau o subinterogare peste tot istoricul îl oprește. Așa a fost pe 7 dec. 2026 la `ai_metric_observations`.
3. Verificare locală: `scripts/test-db-local.sh`, apoi un volum sintetic în baza de test și `explain (analyze)` pe cererea din `private.metric_observations`, ca utilizator autentificat (`tests.authenticate_as`, într-o tranzacție). Testul `58_ai_metric_observations_pushdown.test.sql` arată cum se verifică planul.
4. Nu se ridică limita de timp și nu se ocolește RLS ca să treacă cererea.

### „Vizibilitate în AI” se încarcă încet sau o rulare veche e „Parțial” cu `ai_daily_not_refreshed` (decizia BM)

Pagina citește totaluri pregătite pe zi (`docs/contracts/ai-daily.md`). Zilele ale căror rânduri s-au schimbat și nu au fost încă pregătite stau în `ai_daily_pending`; pentru ele pagina numără din rândurile brute, deci cifrele rămân corecte, dar cererea durează mai mult.

1. Câte zile sunt nepregătite: `select tenant_id, brand_id, count(*), min(marked_at) from ai_daily_pending group by 1, 2;` (SQL Editor). După o colectare terminată cu bine, lista e goală.
2. Rularea următoare reia singură zilele rămase. Pentru pregătire imediată: `select refresh_ai_daily('<tenant_id>', '<brand_id>', 30);` și se repetă până când `remaining` e 0. La limita de timp, se cere un număr mai mic de zile.
3. Dacă zilele se adună de la o rulare la alta, pregătirea eșuează de fiecare dată: mesajul erorii e în istoricul site-ului („Starea datelor”). Se verifică încărcarea bazei în Supabase.
4. Totalurile nu se editează de mână și nu se șterg marcaje: o zi fără marcaj și cu totaluri vechi ar afișa cifre greșite. Pentru refacerea unei zile se marchează ziua (`insert into ai_daily_pending (tenant_id, brand_id, crawl_at) values (...) on conflict do nothing;`) și se cheamă `refresh_ai_daily`.

### Pagina „Concurență” se încarcă încet (decizia BP)

Partea de AI a paginii citește totalurile zilnice și caută citările competitorilor prin indexul `ai_citations_brand_domain_idx`.

1. Zile nepregătite: vezi secțiunea de mai sus. Cu multe zile în `ai_daily_pending`, pagina numără din rândurile brute și durează mai mult.
2. Un competitor al cărui domeniu conține `%`, `_`, `\` sau e gol e căutat prin toate citările perioadei. Se corectează domeniul în setul de competitori.
3. Verificare locală: volum sintetic și `explain (analyze)` ca utilizator autentificat, ca la pasul 3 din secțiunea despre `57014`. Testul `60_competition_ai_speed.test.sql` arată cum se verifică planul.

### „Cifrele nu s-au schimbat după colectare” (decizia BN)

Aplicația păstrează în memoria paginii rezultatele deja cerute: 5 minute fără nicio cerere, apoi, până la o oră, le arată pe loc și le verifică în fundal.

1. Reîncărcarea paginii (F5) golește memoria și cere totul din nou. Dacă cifrele rămân aceleași, cauza e în date, nu în memorie: vezi „Starea datelor”.
2. Ecranele de administrare și de stare a colectării nu folosesc memoria.
3. Orice salvare făcută din aplicație golește memoria; o schimbare făcută de alt coleg apare cel târziu la prima deschidere a paginii de după 5 minute.

## Backup și restaurare
_De completat._


## GA4 și Search Console

- Configurare și reguli: `docs/contracts/google.md`. Service account-ul (un JSON per tenant) se setează cu `npm run set-source-token -- --connection <uuid-conexiune-google_service_account> --email <admin>`; conexiunile `ga4` și `gsc` (per brand) conțin doar property ID / site_url.
- Rulare: zilnic la 06:00, ora României, prin `.github/workflows/google-daily.yml` (decizia BK; până atunci marțea, `google-daily`; dezactivat până la `CONNECTOR_GOOGLE_ENABLED = true`), sau manual: `npm run collect:google [-- --only ga4|gsc]`.
- Verificare după rulare: `sync_runs` (source `ga4` / `gsc`: `status`, `errors`, `coverage`), `source_reconciliations` (`mismatch` = diferență peste toleranță; `incomparable` = interval, fus sau proprietate diferite).
- `not_connected` în log = lipsește credentialul Google al tenantului, sau a fost marcat invalid. Nu e o eroare a rulării.
- `access_denied` pe un brand = service account-ul nu are acces la proprietatea respectivă (adaugă-l în GA4 / Search Console).
- **AdSy AI (M):** pornirea are patru pași, în această ordine. (1) Secretul funcției, în Supabase → Edge Functions → Secrets: `GEMINI_API_KEY` (cheia Gemini API, pe un cont de billing separat). Fără el, AdSy AI arată „neconfigurat”. Modelul implicit e `gemini-3.5-flash-lite` (decizia O-9); secretul opțional `ADSY_AI_MODEL` îl înlocuiește fără o nouă publicare. Cheia nu se scrie în repo, în documente sau în chat; dacă a fost trimisă pe un canal nesigur, se regenerează în Google AI Studio și se pune cea nouă. (2) Validarea termenilor de procesare ai furnizorului pentru datele care pleacă (numele brandului, indicatori agregați, analize publicate, întrebarea). (3) Opțional, documentele aprobate ale brandului, din aceeași pagină: se lipesc ca text, fără date personale, și se aprobă de strategist sau administrator. (4) Politica brandului, din pagina AdSy AI a brandului, ca `agency_admin`: chat, generare, afișare și plafonul lunar de tokeni. Verificare: tabelul `ai_requests` (status, tokeni, `rejection_reason`). Oprire imediată: politica brandului, sau ștergerea secretului `GEMINI_API_KEY`. Verificare pe live, cap la cap: workflow-ul `adsy-ai-live-check` (manual; creează un cont temporar, pornește politica brandului pe durata verificării și curăță tot la final; deciziile T). Dacă o rulare e întreruptă, se rulează din nou cu „cleanup_only”. Înainte de a schimba modelul sau promptul: `GEMINI_API_KEY=… npm run eval:ai -- --model <id>` trebuie să iasă cu zero cazuri nesigure și cel puțin 85 % reușite (deciziile Q).
- **Indexare (L):** rulează zilnic la 07:30, ora României (decizia BK). Manual: Actions → `gsc-index-daily` → Run workflow (opțional `brand` = ID-ul site-ului). Inspectează URL-urile prioritare ale brandului și paginile lui cu cele mai multe clickuri, cel mult 200. Verificare: `sync_runs` cu `source = gsc_index` și tabelul `index_inspections`. `access_denied` = service account-ul nu are acces la proprietate; `rate_limited` = cota zilnică de inspecții; `url_outside_property` = un URL prioritar nu ține de proprietatea site-ului (se scoate din listă, din ecranul Indexare).
- **Rulări verzi cu colectări eșuate (corectat pe 4 dec. 2026):** workflow-urile de colectare trimit ieșirea colectorului prin `tee`, iar fără `pipefail` jobul lua codul de ieșire al lui `tee`, deci apărea verde și când un brand eșua. Așa a rămas nevăzut în Actions, din 24 nov. 2026, `workspace_not_found` la Planable pentru două branduri. Acum jobul e roșu dacă măcar un brand a eșuat; detaliile sunt în rezumatul rulării și în `sync_runs.errors`. `workspace_not_found` la Planable = tokenul salvat pentru client nu vede workspace-ul acelui brand: tokenul se creează în Planable de un Owner sau Administrator, cu acces la **toate** workspace-urile brandurilor clientului, și se salvează din pagina site-ului, cardul Planable, pasul 1.
- **Platforme AI (BH):** ChatGPT și Perplexity se activează în setările campaniei, la furnizorul de răspunsuri AI; până la decizia CF aplicația le colecta la următoarea rulare `seomonitor-daily`; de acum platformele se aleg în proiectul SE Visible. `ai_engine_unsupported` în `sync_runs.errors` = la furnizor e activată o platformă pe care aplicația nu o cunoaște încă (numele ei e în `dimension`); restul colectării nu e afectat. Anunță echipa tehnică, cu acel nume.
- **Accesul roboților AI (BG):** Actions → `robots-weekly` → Run workflow (opțional `brand` = ID-ul site-ului). Citește `/robots.txt` de pe domeniul fiecărui brand activ; nu are nevoie de niciun token de furnizor. Rularea programată (marți 05:45 UTC) pornește după ce pui variabila `CONNECTOR_ROBOTS_ENABLED = "true"`. Verificare: `sync_runs` cu `source = robots_txt` și tabelul `ai_crawler_access`. „nerulat (brandul nu are domeniu configurat)” = completează domeniul în Administrare → Clienți și site-uri. `http_error` cu 403 sau 429 = site-ul refuză cererea venită de pe serverele GitHub (de discutat cu echipa site-ului); `not_text` = în locul fișierului a venit o pagină HTML; `unreachable` = domeniul nu răspunde. La orice eroare nu se scrie nimic, iar pagina păstrează ultima citire reușită. Un robot nou se adaugă în `connectors/robots/crawlers.json`. Contract: `docs/contracts/robots.md`.
- **Istoric GA4 pentru perioade lungi și comparația pe an (H-3):** Actions → `google-daily` → Run workflow cu `only = ga4`, `brand` = ID-ul site-ului și `from` = prima zi (cel mult 16 luni în urmă). Rulează ferestre de 35 de zile, de la cea mai veche. Înainte, verifică spațiul din bază: un rând pe zi, canal, sursă și landing page. Se face pe fiecare site, o dată.
- `ga4_incompatible_*` = combinație de dimensiuni și metrici respinsă de `checkCompatibility`; metrica rămâne NULL, nu 0.
- Un singur site: `--brand <uuid>` (sau `brand` în `google-daily` → Run workflow). Reimportul istoricului Search Console: `--only gsc --brand <uuid> --from YYYY-MM-DD` (mai jos).
- Traficul pe dispozitive (decizia BD) se colectează de la prima rulare de după migrația `20261204130000`, pe ultimele 35 de zile. Blocurile „Dispozitive” și „De la vizită la acțiune” apar doar pe perioadele acoperite complet. Pentru perioade mai vechi: `npm run collect:google -- --only ga4 --brand <uuid> --from YYYY-MM-DD`, pe fiecare brand (cel mult 16 luni; reimportă și restul traficului pe aceleași zile, idempotent).

### Search Console: trecerea pe Domain property și reimportul istoricului (D-27)

Când: site-ul e legat de o proprietate URL prefix (`https://exemplu.ro/`), iar clientul a dat acces service account-ului și la Domain property (`sc-domain:exemplu.ro`). Domain property include `www`, `http` și subdomeniile, deci cifrele pot crește puțin. Prima dată: Urinal (STADA), 4 nov. 2026.

**Domain property are date doar de când a fost creată.** La STADA, pe 4 nov. 2026: Urinal, Modafen și Proenzi abia de pe 11 oct. 2026, Minimartieni de pe 19 iul. 2026, Hepathrombin de pe 7 aug. 2025; ferestrele mai vechi ale reimportului au venit goale (`empty_report`). Zilele dinainte se iau din proprietatea URL prefix arhivată (pasul 4 de mai jos), deci clientul **nu scoate accesul pe URL prefix** până la acel import.

Datele nu se dublează nici înainte, nici după: site-ul are o singură proprietate activă, iar rândurile au cheia (site, zi, device[, query, pagină]), fără proprietate. Fără reimport, însă, seria ar amesteca proprietățile: colectarea obișnuită rescrie doar ultimele 35 de zile.

**Cu workflow-ul `gsc-properties` (toate site-urile odată):**

1. GitHub → Actions → `gsc-properties` → Run workflow, `mode` = `check`. Doar citire. Log-ul arată, pe fiecare site, proprietatea folosită, proprietățile văzute de cheia clientului și acțiunea: `switch` (URL prefix → Domain property), `connect` (fără conexiune), `keep` (deja pe Domain property) sau ceva de lămurit (`no_domain_access`, `mismatch`, `multiple`, `no_domain`, `no_credential`, `list_failed`). Mai arată estimarea reimportului pe 16 luni și dimensiunea bazei, dacă environment-ul are tokenul de deploy Supabase.
2. `mode` = `apply`, `brands` = ID-urile site-urilor (din `/admin/clients/<id>`), `from` = data de azi minus 16 luni. Toate site-urile se verifică înainte de prima scriere: unul nepregătit oprește tot. Pe fiecare site, conexiunea veche se arhivează, Domain property se adaugă (sau se reactivează), apoi urmează reimportul, fereastră cu fereastră. Dacă adăugarea eșuează, conexiunea veche revine. Log-ul se termină cu starea de după.
3. Verifică: `mode` = `check` din nou. Site-urile trecute sunt `keep`. „zile cu date” arată zilele fiecărei proprietăți: dacă Domain property are tot istoricul, proprietatea arhivată nu mai are zile („rânduri rămase de la ele: nu”). Dacă Domain property începe mai târziu, zilele arhivate se termină în ziua dinaintea ei: e istoricul vechi, nu amestec. Amestec ar fi doar „zile amestecate: DA”.
4. **Istoricul vechi din URL prefix** (când Domain property începe mai târziu decât cele 16 luni): `mode` = `history`, `brands` = aceleași ID-uri, `from` gol (cea mai veche zi permisă). Pe fiecare site, zilele de la `from` până în ziua dinaintea primei zile a Domain property se aduc din proprietatea URL prefix arhivată, în ferestre de 35 de zile; rândurile și rulările sunt ale conexiunii arhivate, iar niciun rând din afara ferestrelor nu se scrie, deci zilele Domain property rămân neatinse. Apoi rulează fereastra obișnuită pe Domain property, ca starea sursei să rămână cea de zi cu zi. Refuză, fără nicio scriere, un site care nu e încă pe Domain property, a cărui Domain property nu are date, fără exact o proprietate URL prefix arhivată a domeniului, sau a cărui cheie nu mai vede acea proprietate. Reluarea e sigură. Verifică apoi cu `check`: zilele arhivate încep la `from` și se termină în ziua dinaintea Domain property, iar „zile amestecate” e `nu`. Ziua de trecere a fiecărui site se notează în `docs/decisions.md` (D-27): acolo cifrele pot sări puțin (Domain property include și `www`, `http`, subdomeniile).

`no_domain_access` înseamnă că service account-ul nu e adăugat pe Domain property: clientul îl adaugă (Search Console → Settings → Users and permissions), apoi reia pasul 1.

**Manual, pentru un singur site (SQL Editor + `google-daily`):**

1. **ID-ul site-ului:** pagina site-ului (Administrare → Clienți și site-uri → „Editează și surse”) are adresa `/admin/clients/<id>`.
2. **Schimbă proprietatea** (Supabase → SQL Editor, proiectul în care rulează colectarea). O singură instrucțiune, deci atomică: arhivează conexiunea veche (istoricul ei rămâne) și adaugă conexiunea nouă, cu același fus. Înlocuiește ID-ul site-ului, adresa veche (exact, cu `/` la final) și domeniul:

   ```sql
   with old as (
     update public.source_connections
     set status = 'archived'
     where provider = 'gsc' and status = 'active'
       and brand_id = '<id-site>'
       and external_account_id = 'https://urinal.ro/'
     returning tenant_id, brand_id, timezone
   )
   insert into public.source_connections (tenant_id, brand_id, provider, external_account_id, display_name, timezone, status)
   select tenant_id, brand_id, 'gsc', 'sc-domain:urinal.ro', 'sc-domain:urinal.ro', timezone, 'active'
   from old
   returning id, tenant_id, brand_id, external_account_id;
   ```

   Trebuie să întoarcă **un rând**. Zero rânduri = nimic schimbat (ID-ul site-ului sau adresa veche nu se potrivesc). Eroarea `23505` = proprietatea nouă există deja pe client, arhivată (de ex. după o revenire), iar instrucțiunea nu a schimbat nimic: folosește instrucțiunea de la pasul 5 cu adresele inversate, care o reactivează.
3. **Reimportă istoricul:** GitHub → Actions → `google-daily` → Run workflow: `only` = `gsc`, `brand` = ID-ul site-ului, `from` = data de azi minus 16 luni (Search Console nu are mai mult; o dată prea veche e refuzată, iar mesajul spune ziua permisă). Log-ul are câte un rând pe fereastră de 35 de zile, de la cea mai veche; ultima e fereastra obișnuită. Câteva minute. Reluarea e sigură (upsert pe aceleași chei).
4. **Verifică:** cardul Search Console din pagina site-ului arată `sc-domain:…` și „Acces confirmat”; în istoric, câte o rulare „Search Console” pe fereastră. Rânduri rămase de la proprietatea veche (trebuie 0):

   ```sql
   select 'search_daily' as tabel, count(*) from public.search_daily d
     join public.source_connections c on c.tenant_id = d.tenant_id and c.id = d.source_id
     where d.brand_id = '<id-site>' and c.provider = 'gsc' and c.status = 'archived'
   union all
   select 'search_queries', count(*) from public.search_queries q
     join public.source_connections c on c.tenant_id = q.tenant_id and c.id = q.source_id
     where q.brand_id = '<id-site>' and c.provider = 'gsc' and c.status = 'archived';
   ```

   Peste 0: zile (sau combinații query × pagină) pe care proprietatea nouă nu le-a rescris: reimportul s-a oprit înainte de capăt (reia pasul 3) sau Domain property nu are acele zile (e creată mai recent; zilele vechi rămân de la URL prefix, vezi pasul 4 al procedurii cu workflow-ul). Rândurile nu se șterg fără o decizie (regula 8).
5. **Revenire** (de ex. `access_denied` la prima fereastră: clientul nu a dat încă acces la Domain property). Rularea refuzată nu scrie nimic, deci datele vechi sunt neatinse; arhivează proprietatea nouă și reactivează-o pe cea veche (trebuie să întoarcă un rând):

   ```sql
   with new as (
     update public.source_connections
     set status = 'archived'
     where provider = 'gsc' and status = 'active'
       and brand_id = '<id-site>'
       and external_account_id = 'sc-domain:urinal.ro'
     returning tenant_id, brand_id
   )
   update public.source_connections c
   set status = 'active'
   from new
   where c.tenant_id = new.tenant_id and c.brand_id = new.brand_id
     and c.provider = 'gsc' and c.external_account_id = 'https://urinal.ro/'
   returning c.id, c.external_account_id;
   ```

**Spațiu:** 16 luni de detalii query × pagină sunt de ~14 ori volumul unei rulări obișnuite (la Urinal, ~17.700 de rânduri pe 35 de zile, deci ~250.000 de rânduri, ordinul a 150 MB cu indecși; estimare). Pe planul Free Supabase (500 MB), verifică spațiul înainte.


## Import CSV (paid, social, listening)

- Contracte și șabloane: `docs/contracts/csv-*.md` și `docs/templates/csv/*.csv` (generate cu `npm run docs:csv`).
- Flux (Edge Function `csv-import`): `preview` (validare; nimic nu intră în tabelul țintă) → agenția verifică raportul → `confirm`. Doar `agency_admin` și `account` cu `brand_access` pot importa.
- La încărcare se declară moneda (paid), fusul orar și, opțional, `attribution_config` și `click_type`.
- Un fișier respins: `import_batches.detected.errors` (antet / format) și `import_batch_rows` (`status = rejected`, `reason`).
- Fișier identic după import → 409. Un reimport al aceleiași perioade, dintr-un fișier diferit, înlocuiește rândurile cu aceeași cheie.
- Lot rămas în `validating` (proces întrerupt): se reia cu `confirm`; dacă a rămas blocat, `update import_batches set status = 'validated' where id = …` (service role), apoi reconfirmă.
- Cost / CPC / CPA au `unit = currency` din versiunea 2 a contractului `MetricResponse`; moneda vine din lotul de import (vezi `docs/decisions.md`, C-2 … C-5).


## Analize și farmacovigilență

- Contract și reguli: `docs/contracts/insights.md`. Tranzițiile de status se fac prin `INSERT` în `insight_transitions`, `action_transitions` și `pv_flag_events` (nu prin `UPDATE`).
- **Publicarea unei analize** îngheață metricile citate. Dacă eșuează, citește mesajul: metrică necunoscută, sursă fără observații pentru analize, metrică de poziții fără `device`. Nu rămân snapshoturi parțiale.
- **Corecția unei analize publicate:** `INSERT` în `insights` cu `supersedes_id` = analiza publicată; apoi review și publicare. Versiunea veche devine `superseded` (istoric păstrat).
- **Farmacovigilență:** configurează contactele (`pv_contacts`, `agency_admin`) înainte de a activa Listening. Fiecare marcaj creează o notificare `pending`.
  - Trimitere: `npm run send:notifications` (service role) sau workflow `notifications-dispatch.yml` (activ când `NOTIFICATIONS_ENABLED = true`). Secrete: `RESEND_API_KEY`, `PV_FROM_EMAIL`.
  - Verificare: `pv_notifications` (`pending` = în așteptare sau fără secret / contacte; `failed` = definitiv, vezi `last_error`), `pv_flag_events` (jurnalul).
  - Reluare după `failed`: `update pv_notifications set status = 'pending', attempts = 0 where id = …` (service role), apoi rulează trimiterea.
  - Termenul de transmitere (de regulă o zi lucrătoare) se urmărește în `pv_flags.status` (`open`/`notified` → `transmitted` → `closed`).


## Refresh săptămânal

Marți dimineața (cron 04:00 UTC = 06:00 vara / 05:00 iarna, ora României), workflow-ul `weekly-refresh.yml`, activ când `REFRESH_ENABLED = true` (Variables). Contract: `docs/contracts/refresh.md`.

**Procedura de marți**
1. GitHub → Actions → `weekly-refresh` → ultima rulare. Rezumatul arată, per sursă: rulări reușite / parțiale / eșuate / neconectate și alertele puse în coadă. Roșu = o sursă a eșuat (celelalte au rulat).
2. Starea pe brand: view-ul `source_status` (`state`, `reason`, `data_as_of`, `coverage`, ultima rulare). Istoricul: `sync_history`.
3. Verifică `sync_runs` pentru rularea în cauză: `status`, `errors` (coduri), `coverage`. O rulare **parțială** nu e `succeeded`: citește `errors` (de ex. `gsc_truncated`, `reconciliation_mismatch`, `ga4_incompatible_metrics`).
4. Alertele (eșecuri **și** rulări parțiale): `ops_notifications` (`kind` = `refresh_failed` / `refresh_partial`; `pending` = netrimisă; `failed` = definitiv). Fără contacte active în `alert_contacts` sau fără `RESEND_API_KEY` / `OPS_FROM_EMAIL`, alertele rămân `pending`; vezi-le acolo.

**O rulare parțială** (alertă `Refresh parțial`): sursa a adus doar o parte din date. Citește `sync_runs.errors` (`gsc_truncated`, `reconciliation_mismatch`, `ga4_incompatible_metrics`, `ga4_data_loss_other_row`…) și `source_status` (`state = partial`, `coverage`). Datele existente rămân; zilele lipsă sunt neconfirmate, nu zero. Dacă e o limită a sursei (plafon de pagini, thresholding), nu e nimic de reluat; dacă a fost o eroare tranzitorie, reia sursa (`only = <sursă>`). Alerta se șterge de la sine din atenție la următoarea rulare reușită (`state` revine la `ok`).

**O sursă a eșuat**
- `access_denied` / `credential_invalid`: tokenul sau service account-ul a fost refuzat. Setează unul nou (`npm run set-source-token`), apoi „Testează conexiunea”; refresh-ul nu reîncearcă singur un credential invalid (`source_status.reason = credential_invalid`).
- `orchestrator_exception`: a aruncat conectorul înainte să scrie `sync_runs` (de ex. baza sau API-ul furnizorului indisponibil). Reia doar acea sursă: Actions → `weekly-refresh` → Run workflow, `only = <sursă>` (sau `weekly-refresh` local: `npm run refresh:weekly -- --only gsc`).
- `insufficient_budget` (Clarity): bugetul zilei s-a consumat; reia a doua zi (limita se resetează la 00:00 UTC, presupus).
- `not_connected` nu e eroare: lipsește credentialul sau maparea; completează-le în pagina site-ului (Administrare → Clienți și site-uri → „Editează și surse”).
- Reluare individuală: `npm run collect:google -- --only ga4`, `npm run collect:clarity`, sau workflow-urile per sursă.
- Alertă netrimisă după ce ai rezolvat secretele/contactele: `npm run send:ops-notifications`.
- Un lot `failed` rămâne în istoric; nu se șterge. Sursa se consideră rezolvată când `source_status.state` revine la `ok` după o rulare reușită.

**Activare** (prima dată): Variables `REFRESH_ENABLED`, `CONNECTOR_GOOGLE_ENABLED`; secrete `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, opțional `RESEND_API_KEY`, `OPS_FROM_EMAIL`; contacte în `alert_contacts` (agency_admin). Cron-ul GitHub nu urmează ora de vară: la trecerea la EET (25 oct) rularea se mută la 05:00 ora României; ajustează cron-ul dacă ora fixă contează.


## Colectare zilnică Planable

- Configurare și reguli: `docs/contracts/planable.md`; pași pentru agenție: `docs/connectors/planable.md`.
- Conexiuni: `planable_account` per client (tokenul, din pagina oricărui site al clientului → cardul Planable → pasul 1, cu test) și `planable` per brand (workspace-ul).
- Rulare: `.github/workflows/planable-daily.yml`, în fiecare zi la 05:15 ora României prin programatorul extern (decizia BJ); cron-ul de rezervă e 03:17 UTC (decizia BI). Activ când `CONNECTOR_PLANABLE_ENABLED = true`; manual: Actions → planable-daily → Run workflow, sau local `npm run collect:planable`.
- Verificare: `sync_runs` (`source` = `planable_analytics` / `planable_listening` / `planable_listening_competitors` / `planable_listening_topics` / `planable_competitors`: `status`, `errors`, `coverage`), `provider_api_calls` (apelul `/workspaces` e pe conexiunea clientului, restul pe conexiunea brandului).
- Mesaje: `access_denied` la `/workspaces` = token refuzat (marcat `invalid`; token nou din Planable). `workspace_not_found` = ID greșit sau token fără acces la workspace. `parser_note` = câmp invalid sau postare fără metrici; nu schimbă statusul. La Listening, „N mențiuni sărite din <rețea>: <motiv>” (`dimension = mentions_skipped`) spune câte mențiuni nu au putut fi scrise și de ce, iar „câmpurile lor (<rețea>): …” arată ce câmpuri aveau (doar numele); apar în jurnalul rulării, sub rândul brandului.
- Planable nu e în orchestratorul `weekly-refresh`: rulează zilnic, pe workflow propriu. Fiecare rulare reimportă ultimele 35 de zile, deci o zi ratată se recuperează singură la rularea următoare.
- Un token care nu vede workspace-ul unui brand dă `workspace_not_found` la toate sursele Planable ale brandului, în fiecare zi, până când tokenul clientului e înlocuit cu unul care vede toate workspace-urile lui (pagina site-ului → cardul Planable → pasul 1). Clientul are un singur token; salvarea unuia nou îl înlocuiește pe cel vechi pentru toate brandurile.
- Competitorii (Y): cuvintele de tip „competitor” din Planable Listening → `competitor_mentions` și `competitor_trackers` (`source = planable_listening`); atribuirea pe competitor se face în SQL, după `competitor_set_members.listening_keywords` (lista goală = numele competitorului). Un competitor N/A la „Mențiuni” = niciun cuvânt urmărit nu corespunde.
- Topicurile (AI): cuvintele de tip „topic” → `topic_mentions` și `listening_trackers` (`kind = topic`), rularea `planable_listening_topics`. Cuvintele „brand” își scriu zilele citite tot în `listening_trackers` (`kind = brand`): fără ele, graficul „Mențiuni pe zi” arată goluri, nu zerouri. „Voci principale” și interacțiunile apar pe mențiunile colectate după 25 nov. 2026 (o rulare rescrie ultimele 35 de zile).
- Revizuirea sentimentului (BE): etichetele se pun din Social listening (strategist și administratorul agenției) și intră în jurnalul `mention_reviews`, care nu se modifică și nu se șterge; o etichetă greșită se corectează punând alta. Colectorul nu rescrie sentimentul mențiunilor revizuite. `mentions.first_seen_at` există doar pentru mențiunile intrate după migrația din 4 dec. 2026; pentru cele mai vechi „Timp până la revizuire” nu se poate măsura și nu se completează de mână.
- Planable Competitors (Y-13): profilurile urmărite pe paginile brandului → `competitor_social_daily` și `competitor_trackers` (`source = planable_competitors`), rularea `planable_competitors`; atribuirea după `competitor_set_members.social_handles` (lista goală = numele competitorului). `access_denied` = add-on-ul Analytics inactiv.

## Seturile de competitori din date (Y-17)

- Actions → **competitor-sets** → Run workflow. `discover` (doar citire): pe fiecare brand, cuvintele Planable de tip „competitor” cu mențiunile din 35 de zile, profilurile Planable Competitors și domeniile din răspunsurile AI colectate; rezultatul e în rezumatul rulării.
- `create` cu `sets` = JSON `{ "<slug brand>": { "effective_from": "YYYY-MM-DD", "note": "...", "members": [ { "name", "domain", "listening_keywords", "social_handles", "ads_advertiser_ids" } ] } }`. Fără `apply` doar arată; cu `apply` scrie, cu regulile funcției `create_competitor_set_version`. Local: `npm run competitor-sets -- discover`.
- Modificările ulterioare se fac din aplicație: Administrare → Configurare → Competitori → „Versiune nouă”.

## Colectare săptămânală Google Ads Transparency (Y)

- Configurare și reguli: `docs/contracts/ads-transparency.md`; pași pentru agenție: `docs/connectors/ads-transparency.md`.
- Ce colectează: advertiserii din `competitor_set_members.ads_advertiser_ids` (versiunea în vigoare și cele viitoare), o interogare BigQuery per client, plătită de proiectul service account-ului `google_service_account` (rolul BigQuery Job User, API-ul BigQuery activ).
- Rulare: `.github/workflows/ads-transparency-weekly.yml`, marți 05:00 UTC, activ când `CONNECTOR_ADS_TRANSPARENCY_ENABLED = true`; manual: Actions → ads-transparency-weekly → Run workflow, sau local `npm run collect:ads-transparency`. Opțional: `ADS_TRANSPARENCY_MAX_GB` (plafonul de bytes facturați, implicit 100), `ADS_TRANSPARENCY_BILLING_PROJECT`.
- Verificare: `sync_runs` (`source = ads_transparency`; nota `bytes_billed` = GB facturați), `competitor_ads`, `competitor_trackers` (`source = google_ads_transparency`).
- Mesaje: `bytesBilledLimitExceeded` = interogarea ar trece de plafon (nimic facturat); `accessDenied` = rolul sau API-ul lipsesc; `schema_changed` = un câmp obligatoriu lipsește din `creative_stats` (mesajul listează câmpurile găsite); nota `schema` = câmpuri opționale absente, lăsate NULL; `truncated` = peste 50.000 de rânduri, rulare parțială.

## Colectare săptămânală Meta Ads

- Configurare și reguli: `docs/contracts/meta-ads.md`; pași pentru agenție: `docs/connectors/meta-ads.md`.
- Conexiuni: `meta_account` per client (tokenul system user, din cardul Meta Ads al oricărui site al clientului → pasul 1, cu test) și `meta_ads` per brand (`act_…`).
- Rulare: `.github/workflows/meta-weekly.yml`, marți 04:00 UTC, activ când `CONNECTOR_META_ENABLED = true`; manual din Actions sau `npm run collect:meta`.
- Verificare: `sync_runs` (`source = meta_ads`), `paid_daily` (`collection_method = api`), `provider_api_calls`.
- Mesaje: `access_denied` = token refuzat (marcat `invalid`, celelalte conturi ale clientului sărite); `permission_denied` = contul nu e atribuit system user-ului; `rate_limited` = limita de utilizare Meta (retry automat 10 s / 60 s / 5 min).
- Meta nu e încă în orchestratorul `weekly-refresh` (workflow propriu, la aceeași oră).

## Google Ads și TikTok Ads (OAuth)

- Conectare: `docs/contracts/oauth.md`; pași: `docs/connectors/google-ads.md`, `docs/connectors/tiktok-ads.md`.
- Secrete Supabase (funcția `oauth`): `APP_BASE_URL`, `ANALYZATOR_APP_ORIGIN`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `TIKTOK_APP_ID`, `TIKTOK_APP_SECRET`. Funcția se publică cu `verify_jwt = false` (din `supabase/config.toml`).
- Secrete GitHub (`staging`): aceleași ID și secrete OAuth, plus `GOOGLE_ADS_DEVELOPER_TOKEN`.
- Rulare: `google-ads-weekly.yml` (`CONNECTOR_GOOGLE_ADS_ENABLED`), `tiktok-weekly.yml` (`CONNECTOR_TIKTOK_ENABLED`); local `npm run collect:google-ads`, `npm run collect:tiktok`.
- Diagnostic: întoarcerea OAuth are `reason` în adresă (`state_invalid`, `exchange_failed`, `no_refresh_token`…); `oauth_states` (service role) arată pornirile și `used_at`. Reînnoirile TikTok apar în `audit_events` ca `credential_refreshed` (`actor_type = worker`).
- `not_connected` cu „Reconectează” = refresh token refuzat; conectarea se face din nou din aplicație.

## Airbyte (destinația Postgres, E-6)

- Reguli: `docs/contracts/airbyte.md`; pași pentru agenție, inclusiv utilizatorul read-only și TLS: `docs/connectors/airbyte.md`.
- Conexiuni: `airbyte_postgres` per client (connection string în Vault, din cardul Airbyte al oricărui site → pasul 1) și `airbyte` per brand (`<platformă>:<ID cont>`, mai multe pe site).
- Funcția server `airbyte` (`inspect`): fără secrete proprii; folosește `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` și `ANALYZATOR_APP_ORIGIN`. Se publică odată cu celelalte (`supabase functions deploy`); la primul apel descarcă `postgres.js` din npm.
- Verificare: `audit_events` (`action = airbyte_inspected`, cu rezultatul), `provider_api_calls` (`purpose = discover`, 30/zi per conexiune), `source_connections.credential_status` și `last_validation_error` (codul rezultatului).
- Diagnostic: rezultatele și remedierile sunt în tabelul din ghid. `tls_failed` înseamnă aproape mereu certificat fără numele serverului sau TLS oprit; `unreachable` înseamnă firewall sau `listen_addresses`.
- **Colectarea (E-8):** `.github/workflows/airbyte-daily.yml`, zilnic la 05:20 UTC, activ când `CONNECTOR_AIRBYTE_ENABLED = true` (Variables); manual din Actions sau `npm run collect:airbyte`. Secrete: doar `SUPABASE_URL` și `SUPABASE_SERVICE_ROLE_KEY`; connection string-ul e în Vault. Runner-ul GitHub trebuie să ajungă la portul Postgres al serverului Airbyte (TLS cu nume, ca la inspecție).
- Verificare: `sync_runs` cu `source` = `meta_ads` / `google_ads` / `tiktok_ads` și `source_connection_id` = conexiunea `airbyte`; `paid_daily` cu `schema_version` care începe cu `airbyte-postgres-v1`. Codurile de eroare sunt în contract (tabelul de la „Colectarea”).
- Un cont legat și la conectorul API al platformei e sărit (`not_connected`), ca să nu se dubleze costul.
- **Maparea fără ecran:** Actions → `airbyte-map` (întâi fără `apply`, apoi cu); local `npm run map:airbyte [-- --apply]`.
- **Istoric:** Actions → `airbyte-daily` → Run workflow cu `from` (YYYY-MM-DD, cel mult 730 de zile) și opțional `brand`; local `npm run collect:airbyte -- --from … [--brand …]`.
- `airbyte_stale` în rulare = Airbyte nu mai are date noi pentru cont (mesajul dă ultima zi). Verifică întâi conexiunea în Airbyte (sincronizări eșuate, token Meta/Google/TikTok expirat), nu Analyzator.

## Alerta la scăderi bruște (decizia BZ)

Fluxul `drop-alerts-daily.yml` rulează zilnic la 06:30 UTC (08:30 iarna, 09:30 vara, ora României). Caută indicatorii principali care au scăzut cu cel puțin 30 % în ultima săptămână încheiată față de cea de dinainte, pune câte o alertă în `ops_notifications` (`kind = metric_drop`) și trimite coada către `alert_contacts`. Contract: `docs/contracts/drop-alerts.md`.

- **Pragul:** Settings → Secrets and variables → Actions → Variables → `DROP_ALERT_THRESHOLD_PERCENT` (un număr între 1 și 100). Fără variabilă, 30.
- **Oprire:** variabila `DROP_ALERTS_ENABLED = false`. Rularea manuală (Actions → `drop-alerts-daily` → Run workflow) merge oricând.
- **Nu a venit niciun e-mail:** citește jurnalul rulării (pasul „Caută scăderile și trimite alertele”). `candidates: 0` = nicio scădere peste prag pe date complete. `secret_missing` / `sender_missing` = lipsesc `RESEND_API_KEY` sau expeditorul (`OPS_FROM_EMAIL`, altfel `PV_FROM_EMAIL`) din environment-ul `staging`. `waiting_for_contacts` = nu există contacte active în `alert_contacts`. În toate cazurile alertele rămân `pending` și pleacă la rularea următoare.
- **O săptămână nu a dat alertă deși scăderea se vede pe ecran:** una dintre cele două săptămâni nu are date complete (o zi lipsă, comparație parțială) sau săptămâna de referință are sub 100 de sesiuni ori clickuri. Regula nu alertează pe date incomplete.
- **Alerta a venit la câteva zile după încheierea săptămânii:** sursa a adus ultimele zile cu întârziere; alerta se dă în ziua în care săptămâna devine completă.
- Rularea trimite tot ce e `pending` în coadă, deci și alertele de refresh rămase netrimise.
- Local: `npm run send:drop-alerts` (cu `.env.local`).

## Clientul demonstrativ „Demo” (decizia CA)

Clientul „Demo”, cu brandul „Cont Demo” (până la decizia CD: aspirina.ro), are date fictive la toate capitolele, pentru prezentări. Fiecare pagină a lui spune „Date demonstrative”. Contract: `docs/contracts/demo-tenant.md`.

- **Cum apare:** fluxul `demo-refresh-daily.yml` (zilnic la 00:20, ora României, pornit de programatorul colectărilor; cron-urile GitHub rămân ca rezervă) îl creează la prima rulare și scrie 460 de zile de istoric (câteva minute); apoi scrie zilnic zilele noi. Pornire manuală: Actions → `demo-refresh-daily` → Run workflow. Local: `npm run demo:refresh` (cu `.env.local`).
- **Cine îl vede:** administratorii de agenție activi din momentul creării devin administratori ai clientului Demo și găsesc „Cont Demo” în lista de branduri. Un administrator venit ulterior se adaugă din Administrare → Utilizatori, pe clientul „Demo”.
- **Contul de client pentru prezentare:** Administrare → Utilizatori → „Adaugă o persoană” → Client „Demo”, rolul „Client (doar citire)”, brandul „Cont Demo”, varianta „Creează contul cu parolă temporară”, pe o adresă de e-mail a agenției care nu are deja cont. Intră o dată cu contul nou și schimbă parola temporară înainte de prezentare. Jobul nu creează conturi și nu ține parole.
- **Jurnalul rulării** arată `status`, intervalul scris, numărul de apeluri și rândurile pe capitol. `has_author: false` = clientul Demo nu are niciun administrator sau strategist activ, deci analizele lipsesc; adaugă unul și rulează din nou. `archived` = site-ul aspirina.ro e arhivat.
- **Oprire:** variabila `DEMO_REFRESH_ENABLED = false` oprește scrierea zilnică, inclusiv pornirile programatorului (datele rămân, dar perioada implicită se golește în timp). Ca brandul să dispară din liste: Administrare → Clienți și site-uri → arhivează site-ul aspirina.ro; reactivarea lui reia scrierea. Clientul nu se șterge (jurnalul `audit_events`).
- **„Starea datelor” arată surse neconectate la „Cont Demo”:** e așteptat; conexiunile demo nu au credențiale și nu se colectează nimic pentru ele.
- **Nu marca manual un client drept demonstrativ** și nu scoate marcajul: baza refuză (`42501`). Datele fictive nu se scriu niciodată într-un client real.

## Verificările de la fiecare PR (decizia BZ)

Fluxul `ci.yml` rulează la orice pull request: `npm run typecheck`, `npm run test`, `npm run build` și `npm run test:security` pe un Supabase local din runner. Nu are `environment`, nu citește secrete și nu publică nimic. Un PR se unește doar cu verificarea `ci / checks` verde; `supabase-deploy` rulează în continuare gate-ul înainte de a aplica migrațiile.

- Roșu la „Supabase local” sau la descărcarea imaginilor: problemă de infrastructură a runnerului; se reia jobul (Re-run failed jobs), nu se împinge un commit gol.
- Roșu la un test: se repară cauza. Un test nu se sare și nu se dezactivează ca să treacă verificarea.

## Teste de bază de date fără Supabase CLI (decizia AL)

`npm run test:db:local` aplică toate migrațiile și rulează testele pgTAP din `supabase/tests/database` pe un Postgres local simplu, fără Docker. E pentru mediile în care Supabase CLI nu poate porni. **Nu înlocuiește `npm run test:security`**, care resetează un Supabase real și atacă prin API și prin Edge Functions.

- Cerințe: Postgres 15 sau mai nou, extensia `pgtap` (Debian și Ubuntu: `postgresql-16-pgtap`) și un rol cu drept de superuser. Conexiunea vine din `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`.
- Scriptul șterge și recreează baza `analyzator_test_local` la fiecare rulare. Refuză un `PGHOST` care nu e local și un nume de bază fără «test».
- `scripts/db-local/supabase-shim.sql` ține locul părților de platformă: rolurile `anon`, `authenticated`, `service_role`, schema `auth` cu `auth.uid()` și `auth.jwt()`, un Vault care criptează cu `pgcrypto`, `storage.buckets` și `storage.objects`. Nu e Supabase: PostgREST, GoTrue și Edge Functions nu rulează.
- Un singur fișier: `scripts/test-db-local.sh supabase/tests/database/39_registry_channel_names.test.sql`.
- Ordinea textelor (4 dec. 2026): baza locală sortează pe octeți, cea din `npm run test:security` după limbă. Un test care ordonează după un text fără `collate "C"` trece local și pică în gate; așa a fost oprită publicarea după merge-urile 53 și 54 (`52_action_board_annotations.test.sql`, testul 10). Înainte de un pull request cu teste noi de bază de date: `DB_LOCAL_ICU_LOCALE=en-US scripts/test-db-local.sh`, pe lângă rularea obișnuită.

## Rapoartele Disease intelligence (decizia CJ)

1. Fișierul raportului stă în `connectors/disease-reports/reports/<spațiu>-<început>_<sfârșit>.json`. Forma: `docs/contracts/disease-report.md`.
2. Actions → **disease-report** → Run workflow, cu `report` (numele fișierului, fără `.json`) și `client` (slug-ul clientului). Fără `apply` arată doar ce ar scrie; dacă slug-ul nu există, eroarea listează clienții activi.
3. Aceeași rulare cu `apply`. Spațiul se creează la prima încărcare; reluarea înlocuiește raportul aceleiași perioade.
4. Utilizatorii care nu sunt administratori primesc acces la spațiu din Administrare → Utilizatori.

Local: `npm run disease-report -- --report <fișier> --client <slug>` (cu `--apply` ca să scrie).
