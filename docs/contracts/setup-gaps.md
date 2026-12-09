# De configurat: ce se colectează, dar nu ajunge în rapoarte

Contractul funcției `public.brand_setup_gaps(p_brand_id uuid) returns jsonb` (decizia BV, migrația `20261209090000_brand_setup_gaps.sql`; competitorii fără domeniu: decizia BW, migrația `20261209150000_setup_gaps_competitor_domain.sql`). Hrănește secțiunea „De configurat” din ecranul „Starea datelor” (`/brands/{id}/sources`), sub tabelul „Canalele brandului”.

Lista spune ce lipsește din configurarea făcută de echipă, nu din colectare: date care se citesc zilnic și rămân în afara rapoartelor fiindcă nimeni nu le-a legat de ceva. Până la BV, aceste goluri se vedeau doar în jurnalele colectărilor (notele de atribuire din `sync_runs.errors`).

Nu adaugă tabele, surse sau conectori și nu schimbă nicio permisiune existentă. Toate regulile de mai jos sunt în SQL; interfața doar le dă nume (`apps/web/src/lib/setupGaps.ts`).

## Acces

Același regim ca `brand_data_status` (`docs/contracts/data-status.md`).

- `SECURITY INVOKER`, `STABLE`, `search_path = ''`. Executabilă de `authenticated` și `service_role`; `public` și `anon` nu au drept de execuție.
- Fără sesiune sau fără acces la brand: eroare `42501`, „Nu ai acces la acest spațiu de brand”, același mesaj pentru brand străin și brand inexistent.
- **Doar echipa agenției** (`agency_admin`, `strategist`, `account` cu acces la brand). Pentru `client_viewer`: eroare `42501`, „Lista „De configurat” este disponibilă doar echipei agenției”. Numele cuvintelor și profilurilor urmărite sunt detalii de lucru ale agenției.
- Toate citirile filtrează explicit `tenant_id` și `brand_id`, pe lângă RLS.

## Termeni

- **Fereastra:** ultimele 28 de zile încheiate ieri, în Europe/Bucharest, aceeași ca în „Starea datelor”.
- **Setul în vigoare:** versiunea din `competitor_sets` cu cel mai recent `effective_from` care nu e în viitor, aleasă ca în `brand_competition`.
- **Urmărit acum:** un rând din `competitor_trackers` citit de colectare în ultimele 7 zile (`covered_to >= azi − 7`). Un cuvânt sau un profil scos din Planable dispare din listă după o săptămână.
- **Dimensiunea** (`dimension`): `listening` (cuvintele urmărite în mențiuni, sursa `planable_listening`) sau `social` (profilurile sociale urmărite, sursa `planable_competitors`).
- **Potrivirea** unui rând urmărit cu un competitor din set e cea din pagina Competiție, scrisă la fel aici:
  - `listening`: eticheta cuvântului, fără spații la capete și fără diferență de majuscule, e unul dintre `listening_keywords` ale competitorului; dacă acesta nu are cuvinte declarate, se compară cu numele lui.
  - `social`: eticheta profilului, cu litere mici, e unul dintre `social_handles` ale competitorului; dacă acesta nu are profiluri declarate, numele lui se compară cu numele afișat sau cu eticheta profilului, fără diacritice și păstrând doar literele și cifrele.

## Răspunsul

```json
{
  "as_of": "2026-12-09",
  "window": { "from": "2026-11-11", "to": "2026-12-08", "days": 28 },
  "competitor_set": { "version": 2, "effective_from": "2026-11-01", "members": 3 },
  "items": [
    { "code": "tracker_unmatched", "dimension": "listening", "label": "alt brand", "display_name": null, "platform": null },
    { "code": "competitor_untracked", "dimension": "social", "member": { "label": "C3", "name": "Competitor 3" }, "looked_for": ["Competitor 3"] },
    { "code": "no_key_events", "sessions_days": 27 }
  ]
}
```

`competitor_set` e `null` când brandul nu are niciun set în vigoare. `members` e numărul de competitori din set.

## Elementele (`items`), în ordinea în care apar

| `code` | Când apare | Câmpuri |
|---|---|---|
| `no_competitor_set` | brandul nu are set în vigoare. Singurul element despre competitori în acest caz | `tracked_keywords`, `tracked_profiles`: câte cuvinte și profiluri sunt urmărite acum (pot fi 0) |
| `competitor_tracking_missing` | setul există, dar pentru o dimensiune nu s-a citit niciodată nimic | `dimension` |
| `tracker_unmatched` | un cuvânt sau un profil urmărit acum nu se potrivește cu niciun competitor din set: datele lui se colectează și nu apar nicăieri | `dimension`, `label`, `display_name` și `platform` (ambele `null` la `listening`; la `social`, `platform` vine din cel mai recent rând zilnic al profilului și e `null` dacă nu are niciunul) |
| `competitor_untracked` | un competitor din set nu are niciun cuvânt, respectiv niciun profil urmărit: celula lui din Competiție e „N/A” | `dimension`, `member: { label, name }` (`label` = `C1`, `C2`… ca în Competiție), `looked_for`: ce a căutat potrivirea (cuvintele sau profilurile declarate, altfel numele) |
| `competitor_no_domain` | un competitor din set nu are domeniu: `brand_competition` îl caută în răspunsurile AI după domeniu, deci mention rate-ul și citările lui sunt „N/A”, iar poziția competitivă a brandului se calculează fără el | `member: { label, name }` |
| `no_key_events` | în fereastră există zile cu sesiuni în `web_daily` și nicio zi cu rânduri în `web_key_events`: conversiile și ratele lor rămân fără date | `sessions_days`: zilele cu sesiuni |

Ordinea în cadrul aceluiași cod:

- `competitor_tracking_missing`: `listening`, apoi `social`.
- `tracker_unmatched`: cuvintele, alfabetic, apoi profilurile, după numele afișat.
- `competitor_untracked`: în ordinea competitorilor din set; pentru același competitor, `listening` înainte de `social`. Apare pentru o dimensiune doar dacă pe ea se urmărește ceva (altfel există deja `competitor_tracking_missing`). Se judecă pe toate cuvintele și profilurile citite vreodată, nu doar pe cele din ultimele 7 zile, ca să spună același lucru ca pagina Competiție.

- `competitor_no_domain`: în ordinea competitorilor din set, după toate elementele `competitor_untracked`.

Fără niciun element, lista e goală, iar ecranul spune „Nimic de configurat: tot ce se colectează are unde să apară.”

Lipsa evenimentelor cheie nu înseamnă zero conversii, ci lipsă de măsurare (regula 8): GA4 nu a trimis niciun eveniment cheie pentru site.

## În interfață

Fiecare element are o zonă („Competitori” sau „Trafic pe site”), un titlu și o explicație cu ce e de făcut. Când cel puțin un element ține de competitori, sub listă apare legătura „Deschide setul de competitori”, spre `/brands/{id}/config#competitors`, împreună cu versiunea setului în vigoare. O eroare a listei rămâne în secțiunea ei și nu ascunde cardurile și canalele. Textele numesc instrumentul în care se face legătura (Planable Listening, Planable Competitors, GA4): lista e doar pentru agenție (BV-10).

## Ce nu face

- Nu repetă „Ce lipsește acum”. Canalele neconectate, colectările eșuate sau parțiale (inclusiv Clarity fără nicio vizită) și platformele AI lipsă rămân acolo.
- Nu acoperă reclamele competitorilor: dimensiunea de publicitate din Competiție se leagă altfel (pagini și domenii declarate în set) și nu are încă o colectare pornită.
- Nu modifică nimic. Setul se editează în „Configurare”, cuvintele și profilurile urmărite în Planable, evenimentele cheie în GA4.
- Nu judecă sentimentul mențiunilor și nu spune câte mențiuni vin fără text.

## Teste

`supabase/tests/database/61_brand_setup_gaps.test.sql` (fiecare cod, ordinea, concordanța cu celulele „unavailable” din `brand_competition` pe aceleași date, inclusiv motivul „fără domeniu” al celulei de mention rate, versiune nouă de set, acces pe roluri și pe tenant), `04_security_inventory.test.sql` (inventarul funcțiilor), `apps/web/src/data/supabase/parseSetupGaps.test.ts` (contractul în interfață), `apps/web/src/lib/setupGaps.test.ts` (textele), `apps/web/src/screens/sources/DataStatusPage.test.tsx` (secțiunea).
