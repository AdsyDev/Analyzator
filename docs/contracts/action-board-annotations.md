# Tabla de acțiuni și adnotările de pe grafice

Contractul pentru coloana `actions.priority`, tabela `public.annotations` și funcțiile `public.brand_action_board` și `public.brand_annotations` (decizia BB, migrația `20261204110000_action_board_annotations.sql`). Hrănesc, în „Analize și acțiuni”, secțiunile „Tabla de acțiuni” și „Adnotări pe grafice”, iar pe paginile cu grafice de evoluție, liniile verticale ale evenimentelor notate.

Nu adaugă surse sau conectori și nu schimbă nicio permisiune existentă. Gruparea, ordinea, „Întârziată” și numărătorile sunt în SQL; interfața doar le desenează.

## Prioritatea unei acțiuni

`actions.priority smallint`, `null` sau între 1 și 3: 1 = mare, 2 = medie, 3 = mică (aceeași scară ca la recomandări). `null` înseamnă „nestabilită”; nu se presupune una și nu se afișează. Se scrie la inserare și la actualizare de aceleași roluri ca restul acțiunii (RLS neschimbat). Interfața o trimite doar când a fost aleasă.

## `brand_action_board(p_brand_id uuid, p_window_days integer default 90) → jsonb`

Regimul E8: `security invoker`, `stable`, `search_path = ''`, `has_brand_access` verificat în corp (`42501`, „Nu ai acces la acest spațiu de brand”), filtru explicit pe `tenant_id` și `brand_id`. `p_window_days` între 1 și 366, altfel `22023`. Execuție: `authenticated` și `service_role`; `anon` nu.

Cititorul primește doar acțiunile pe care i le dă RLS: echipa agenției pe toate, clientul pe cele agreate sau mai departe ale analizelor publicate.

```json
{
  "as_of": "2026-12-03",
  "window": { "days": 90, "from": "2026-09-05", "to": "2026-12-03" },
  "can_edit": true,
  "limit": 100,
  "counts": { "open": 2, "in_progress": 1, "closed": 4, "cancelled": 0 },
  "actions": [
    {
      "id": "…", "title": "…",
      "state": "open", "stage": "agreed",
      "owner": { "id": "…", "name": "Utilizator 30000000", "role": "Echipa agenției" },
      "due": "2026-12-10", "overdue": false,
      "priority": 2, "effort": "2 zile",
      "tracked_metric": { "metric_key": "ai_mention_rate", "label": "Rata de mențiune în AI" },
      "result_note": null, "implemented_at": null,
      "insight": { "id": "…", "title": "…", "status": "published" }
    }
  ]
}
```

| Câmp | Regulă |
|---|---|
| `state` | `metrics.action_state(status)`: `proposed` și `agreed` → `open`; `in_progress` → `in_progress`; `done` și `measured` → `closed`; `cancelled` → `cancelled` |
| `stage` | statusul exact din `actions.status` |
| ce intră | `open` și `in_progress`: toate, starea de acum. `closed`: cele cu `implemented_at` în fereastră. `cancelled`: cele anulate în fereastră (ziua din România a ultimei modificări) |
| `counts` | câte acțiuni are fiecare stare, cu regulile de mai sus. Pentru `open`, `in_progress` și `closed` sunt egale cu `actions` din `brand_insights_summary` (testat) |
| ordinea | `open`, `in_progress`, `closed`, `cancelled`. În primele două, după termen, cele fără termen la urmă; în `closed`, cele mai recent încheiate întâi; în `cancelled`, cele mai recent anulate întâi |
| `limit` | cel mult 100 de acțiuni pe stare în `actions`; `counts` rămâne numărul real |
| `overdue` | `true` doar pentru `open` și `in_progress` cu `due` înainte de `as_of` |
| `priority` | `null` = nestabilită |
| `tracked_metric.label` | numele din registru; fără definiție curentă, cheia |
| `owner` | „Utilizator” plus primele opt caractere din id și rolul generic „Echipa agenției” (E10: numele nu se expun din SQL) |
| `can_edit` | cititorul are rol de agenție pe brand (`agency_admin`, `strategist`, `account`) |

Tabla nu depinde de perioada aleasă în pagină. Mutarea unei acțiuni dintr-o coloană în alta rămâne o tranziție în `action_transitions`, cu regulile din `docs/contracts/insights.md` (anularea cere motiv, măsurarea cere rezultatul).

Interfața respinge întreg un răspuns în afara contractului (`parseActionBoard`): stare care nu e a stadiului, „întârziată” fără termen trecut, acțiune încheiată fără `implemented_at`, acțiune măsurată fără `result_note`, mai multe sau mai puține acțiuni decât `min(counts, limit)`.

## Tabela `annotations`

| Coloană | Tip | Observații |
|---|---|---|
| `id` | `uuid` | cheie primară |
| `tenant_id`, `brand_id` | `uuid` | obligatorii; FK compus spre `brands (tenant_id, id)` |
| `occurred_on` | `date` | ziua evenimentului, în calendarul României; între 2000 și 2100 |
| `label` | `text` | 1 până la 30 de caractere, fără spații la capete și fără caractere de control |
| `modules` | `text[]` | paginile pe ale căror grafice apare: `overview`, `ai`, `seo`, `traffic`, `ux`, `social`, `listening`, `paid`, `competition`. Lista goală = toate graficele de evoluție |
| `created_by` | `uuid` | utilizatorul care a notat evenimentul |
| `created_at` | `timestamptz` | |

Unic pe `(tenant_id, brand_id, occurred_on, lower(label))`: aceeași etichetă în aceeași zi o singură dată, oricum ar fi scrisă cu litere mari sau mici (`23505`). La inserare, un trigger strânge spațiile repetate din etichetă și scoate dublurile din `modules`, în ordine alfabetică; clientul trimite textul cum a fost scris.

RLS, cu politici explicite pe cele patru comenzi:

| Comandă | Cine |
|---|---|
| `select` | oricine are acces la brand (`accessible_brand_ids()`), deci și clientul: adnotările sunt pe graficele pe care le vede |
| `insert` | `agency_admin`, `strategist` și `account` cu acces la brand, cu `created_by` = utilizatorul curent |
| `update` | nimeni; o adnotare se șterge și se adaugă alta |
| `delete` | `agency_admin`, `strategist` și `account` cu acces la brand |

`anon` nu are niciun drept. `authenticated` poate insera doar coloanele `tenant_id`, `brand_id`, `occurred_on`, `label`, `modules`, `created_by`. O ștergere fără drept nu atinge niciun rând (RLS), fără eroare.

## `brand_annotations(p_brand_id uuid) → jsonb`

Același regim E8. Citește doar ce îi dă RLS cititorului.

```json
{
  "can_edit": true,
  "limit": 300,
  "total": 2,
  "annotations": [
    { "id": "…", "kind": "note", "date": "2026-11-25", "label": "Pagină nouă de produs", "modules": ["seo", "traffic"],
      "author": { "id": "…", "name": "Utilizator 30000000", "role": "Echipa agenției" } },
    { "id": "set-3", "kind": "competitor_set", "date": "2026-10-27", "label": "Set de competitori v3", "modules": ["competition", "overview"], "author": null }
  ]
}
```

| Câmp | Regulă |
|---|---|
| `kind = "note"` | un rând din `annotations`; are autor; se poate șterge |
| `kind = "competitor_set"` | o versiune a setului de competitori, din `competitor_sets`, în ziua `effective_from`. Prima versiune (cea mai veche) nu apare: nu e o schimbare. Nu e un rând din `annotations`, nu are autor și nu se șterge. Apare pe „Competiție” și „Imagine de ansamblu” |
| ordinea | cele mai recente întâi |
| `total` | câte adnotări scrise are brandul |
| `limit` | cel mult 300 de adnotări scrise în listă, cele mai recente |
| `modules` | lista goală = toate graficele de evoluție |

## Cum ajung pe grafice

- Layoutul citește `brand_annotations` o dată pe brand și pe modul, doar pe modulele din lista de mai sus. O adnotare adăugată în „Analize și acțiuni” apare la următoarea deschidere a unui modul.
- Un grafic desenează un eveniment doar dacă își cunoaște zilele punctelor și ziua evenimentului cade în intervalul lor. Pe un grafic săptămânal, un eveniment de la mijlocul săptămânii cade între două puncte, proporțional cu zilele; ultimul punct ține toată săptămâna lui.
- Evenimentul apare ca linie verticală punctată cu eticheta lui, în tooltipul punctului cel mai apropiat și într-o listă „Evenimente notate” (pentru cititoarele de ecran și în vederea tabel).
- Adnotările sunt un strat peste grafice: dacă lista nu se poate citi, graficele rămân fără linii, fără niciun mesaj de eroare în locul lor. În secțiunea „Adnotări pe grafice”, eroarea de citire se vede, cu „Reîncearcă”.

## Mesajele interfeței la scriere

| Cod | Mesaj |
|---|---|
| `23505` | „Există deja o adnotare cu această etichetă în aceeași zi.” |
| `23514`, `23502` | „Adnotarea are nevoie de o dată și de o etichetă de cel mult 30 de caractere.” |
| `42501` la inserare | „Doar echipa agenției poate nota evenimente pe grafice.” |
| `42501` la ștergere | „Doar echipa agenției poate șterge adnotări.” |

## Publicare

Întâi migrația, apoi interfața. Fără migrație, „Tabla de acțiuni” și „Adnotări pe grafice” arată eroarea de citire, iar graficele rămân fără linii; restul paginilor nu se schimbă. O acțiune nouă fără prioritate aleasă se salvează și înainte de migrație (coloana nu se trimite).

## Teste

`supabase/tests/database/52_action_board_annotations.test.sql` (B0–B4, N1–N3), inventarul din `04_security_inventory.test.sql`, numărătoarea din `19_rls_brand_access_once.test.sql` (40 de politici de citire). În interfață: `parsePortfolio.test.ts`, `listeningProvider.test.ts`, `portfolio.test.ts` (previzualizarea respectă același contract), `ActionBoard.test.tsx`, `Annotations.test.tsx`, `TrendChart.test.tsx`, `chartEvents.test.ts`, `ChartEventsHost.test.tsx`.
