# Starea datelor: canalele unui brand, prospețimea și acoperirea lor

Contractul funcției `public.brand_data_status(p_brand_id uuid) returns jsonb` (decizia AY, migrația `20261203190000_brand_data_status.sql`). Hrănește ecranul „Starea datelor” (`/brands/{id}/sources`): cele patru carduri, tabelul „Canalele brandului” și lista „Ce lipsește acum”. Registrul de indicatori din același ecran vine din `metric_definitions_current`, cu aceleași texte ca tooltipurile cardurilor.

Nu adaugă tabele, surse sau conectori și nu schimbă nicio permisiune existentă. Toate regulile de mai jos sunt în SQL; interfața doar le dă nume (`apps/web/src/lib/dataStatus.ts`).

## Acces

- `SECURITY INVOKER`, `STABLE`, `search_path = ''`. Executabilă de `authenticated` și `service_role`; `public` și `anon` nu au drept de execuție.
- Fără sesiune sau fără acces la brand: eroare `42501`, „Nu ai acces la acest spațiu de brand”, același mesaj pentru brand străin și brand inexistent.
- **Doar echipa agenției** (`agency_admin`, `strategist`, `account` cu acces la brand). Pentru `client_viewer`: eroare `42501`, „Starea datelor este disponibilă doar echipei agenției”. Informațiile despre sincronizare nu ajung la client (deciziile AH și AV); refuzul e explicit, deși view-urile de dedesubt (`source_status`, `sync_runs`, `import_batches`) oricum nu îi întorc nimic.
- Toate citirile filtrează explicit `tenant_id` și `brand_id`, pe lângă RLS.
- Din erorile unei colectări ies doar `code` și `dimension` (cel mult 20). Mesajele furnizorilor nu părăsesc baza de date.

## Canalele

Zece rânduri, mereu în ordinea aceasta. „Publicitate” are câte un rând pe platformă.

| `key` | Canal | `source` | Unitatea acoperirii | Ziua cu date se citește din |
|---|---|---|---|---|
| `ai` | Răspunsuri AI | `seomonitor` | `week` | `ai_answers.crawl_at`, fără răspunsurile cu `status = 'technical_error'` |
| `rank` | Poziții în căutări | `seomonitor` | `day` | `source_dataset_days` |
| `gsc` | Căutări Google | `gsc` | `day` | `source_dataset_days` |
| `ga4` | Trafic pe site | `ga4` | `day` | `source_dataset_days` |
| `clarity` | Comportament pe site | `clarity` | `day` | `source_dataset_days` |
| `social` | Social media | `planable_analytics` | `day` | `source_dataset_days` |
| `mentions` | Mențiuni | `planable_listening` | fără (`null`) | ultima zi cu o mențiune publicată |
| `google_ads`, `meta_ads`, `tiktok_ads` | Publicitate | la fel ca `key` | `day` | `source_dataset_days` |

Zilele sunt zile calendaristice în Europe/Bucharest.

## Starea unui canal (`state`), în ordinea în care se judecă

| Condiție | `state` |
|---|---|
| `source_status` spune că sursa nu e conectată (cu excepția de mai jos) | `not_connected`, cu motivul în `reason` |
| cheia de acces a fost refuzată (`reason = 'credential_invalid'`) sau ultimele două colectări încheiate au eșuat | `failing` |
| mențiuni: niciun import; ultimul import mai vechi decât `azi − 1 − grace_days`; altfel | `no_data`; `delayed`; `current` |
| nicio zi cu date | `no_data` |
| ultima zi cu date mai veche decât `azi − 1 − grace_days` | `delayed` |
| altfel | `current` |

- `grace_days` e toleranța din registru (`metric_definitions.freshness_grace_days`, cea mai mare pe sursă), aceeași cu care `source_status` hotărăște `stale`. Starea „Întârziată” și mesajele de prospețime din restul aplicației nu se pot contrazice.
- Un singur eșec nu schimbă starea: apare ca problemă deschisă (`last_run_failed`). O colectare reușită sau parțială readuce numărătoarea eșecurilor la zero. Se numără doar ultimele zece colectări încheiate.
- Excepția de la primul rând: o sursă fără niciun import (`reason = 'no_import'`), dar cu două eșecuri la rând, e `failing`, nu `not_connected`: cineva a încercat și nu merge.
- Mențiunile se judecă după ultimul import, nu după ultima zi cu date: o zi fără mențiuni e legitimă.
- `null`, `0` și eroare rămân trei lucruri: un canal conectat fără nicio zi are `data_as_of: null` și `covered: 0`; unul neconectat are toată acoperirea `null`.

## Acoperirea

Fereastra e fixă: ultimele 28 de zile încheiate ieri (`window.from = azi − 28`, `window.to = azi − 1`). Ecranul nu are perioadă aleasă de utilizator.

- `coverage_unit = 'day'`: `covered` = zile distincte cu date în fereastră, `expected` = 28.
- `coverage_unit = 'week'` (răspunsurile AI, măsurate săptămânal): `covered` = săptămâni din fereastră cu cel puțin o măsurare validă, `expected` = 4.
- `coverage = round(covered / expected, 4)`.
- `coverage_unit`, `covered`, `expected` și `coverage` sunt toate `null` când canalul nu e conectat sau nu are unitate (mențiuni). Interfața respinge un răspuns în care vin doar unele.

## Răspunsul

```json
{
  "as_of": "2026-12-03",
  "window": { "from": "2026-11-05", "to": "2026-12-02", "days": 28 },
  "summary": {
    "tracked": 8, "current": 5, "coverage_mean": 0.5102,
    "last_import_at": "2026-12-02T10:00:00+00:00",
    "definitions_total": 42, "definitions_draft": 12
  },
  "channels": [ { "key": "ga4", "source": "ga4", "state": "current", "reason": null, "data_as_of": "2026-12-02", "grace_days": 8,
                  "coverage_unit": "day", "covered": 21, "expected": 28, "coverage": 0.75,
                  "last_import_at": "…", "last_import_method": "api",
                  "last_run_at": "…", "last_run_status": "failed", "last_run_errors": [ { "code": "access_denied", "dimension": null } ],
                  "last_run_coverage": null, "consecutive_failures": 1 } ],
  "issues": [ { "code": "delayed", "key": "gsc", "data_as_of": "2026-11-18", "grace_days": 10, "last_import_at": "…" } ]
}
```

Valorile din exemplu sunt sintetice.

- `summary.tracked`: canalele cu altă stare decât `not_connected`. `summary.current`: cele `current`. Ambele se regăsesc în rânduri; interfața respinge un răspuns în care nu se regăsesc.
- `summary.coverage_mean`: media `coverage` pe canalele urmărite care au acoperire; `null` dacă niciunul nu are.
- `summary.last_import_at`: cel mai recent import pe orice canal; `null` dacă nu există niciunul.
- `summary.definitions_total` și `definitions_draft`: numărate din `metric_definitions_current`.
- `last_import_at` și `last_import_method` pe canal: cea mai recentă dintre ultima colectare reușită sau parțială (`'api'`) și ultimul fișier încărcat și confirmat (`'csv'`).

## Problemele deschise (`issues`), în ordinea gravității

| `code` | Când apare | Câmpuri |
|---|---|---|
| `failing` | canal în starea `failing` | `key`, `cause` (`credential_invalid` sau `runs_failed`), `failures`, `data_as_of` |
| `delayed` | canal în starea `delayed` | `key`, `data_as_of`, `grace_days`, `last_import_at` |
| `last_run_failed` | ultima colectare a eșuat, dar canalul nu e `failing` | `key`, `data_as_of` |
| `last_run_partial` | ultima colectare a adus date parțiale, iar canalul nu e `failing` | `key`, `data_as_of` |
| `no_data` | canal conectat, fără nicio zi cu date | `key` |
| `ai_engines_missing` | între una și trei dintre platformele AI cunoscute schemei (`openai`, `gemini`, `perplexity`, `google_ai_overview`) nu au niciun răspuns valid în fereastră, iar canalul `ai` e urmărit | `key: "ai"`, `engines` |
| `not_connected` | cel puțin un canal neconectat; o singură problemă pentru toate | `items: [{ key, reason }]` |

În cadrul aceluiași cod, ordinea e cea a canalelor. Fără nicio problemă, lista e goală, iar ecranul spune „Nicio problemă deschisă”.

## Ce nu face

- Nu spune ce e de configurat de către echipă (set de competitori, cuvinte și profiluri nelegate, evenimente cheie). Asta e lista „De configurat” din același ecran, cu funcția și contractul ei: `docs/contracts/setup-gaps.md` (decizia BV).
- Nu repornește o colectare. Aplicația nu are încă un mecanism prin care interfața să ceară o rulare (colectările pornesc din GitHub Actions); butonul „Reîncearcă importul” din machetă așteaptă o hotărâre (AY-4).
- Nu compară cu o perioadă anterioară: nu există istoric al acoperirii, deci cardul „Acoperire medie” nu are variație.
- Nu știe de Copilot și AI Mode: intră în regula platformelor AI odată cu etapa 6.

## Teste

`supabase/tests/database/49_brand_data_status.test.sql` (stări, acoperire, numărătoarea eșecurilor, ordinea problemelor, acces pe roluri și pe tenant), `04_security_inventory.test.sql` (inventarul funcțiilor), `apps/web/src/data/supabase/parseDataStatus.test.ts` (contractul în interfață), `apps/web/src/screens/sources/DataStatusPage.test.tsx` (ecranul).
