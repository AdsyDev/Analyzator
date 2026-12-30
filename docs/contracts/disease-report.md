# Rapoartele Disease intelligence

Decizia CJ (migrația `20261230100000_disease_intelligence.sql`). Un spațiu Disease intelligence (primul: Lecigon, la STADA) nu urmărește un brand pe surse colectate zilnic, ci arată un raport de cercetare despre o boală: ce caută, ce întreabă și ce află pacienții și familiile lor.

## Tipul spațiului

`brands.intelligence_type text not null default 'brand'`, cu valorile `brand` și `disease`. Aplicația alege după el meniul și paginile (`DISEASE_NAV`, `DISEASE_MODULES`). Până apare coloana în bază (cod `42703`), aplicația citește lista fără ea și tratează toate spațiile ca `brand`.

Un spațiu `disease` nu apare în Portofoliu, nu are „Starea datelor” și nu primește eșecurile conexiunilor de la nivelul clientului.

## Tabelul `disease_reports`

| Coloană | Rol |
|---|---|
| `tenant_id`, `brand_id` | clientul și spațiul, cu FK compusă |
| `period_start`, `period_end` | perioada analizată |
| `report_date` | data raportului |
| `title`, `subtitle` | titlul raportului; `subtitle` poate fi `null` |
| `content` | `{ "sections": { "<secțiune>": [blocuri] } }` |

Cheia naturală este `(tenant_id, brand_id, period_start, period_end)`. Citesc doar utilizatorii cu acces la spațiu (RLS); scrie doar `service_role`. Aplicația arată raportul cu cel mai recent `period_end`.

## Conținutul

Forma exactă și validarea stau într-un singur fișier, `apps/web/src/contracts/disease.ts`, folosit și de aplicație, și de worker. Orice abatere, inclusiv un câmp necunoscut, e o eroare cu locul ei.

- **Secțiuni:** `overview`, `searches`, `ai-answers`, `conversations`, `journey`, `language`, `press`, `proposal`. Nu există secțiune „Surse”; trimiterile stau ca legături în text. O secțiune lipsă se spune pe pagină (decizia AG).
- **Blocuri** (`kind`): `statement`, `stats`, `bars`, `table`, `trend`, `cards`, `split`, `journey`, `language`, `flow`, `summary`.
- **Texte:** doar `**accent**` și `[text](https://…)`. HTML nu se interpretează.
- **`null` într-o bară sau într-un punct de grafic** înseamnă „fără date”, nu zero.
- `half: true` pune două blocuri `bars` vecine pe același rând.

## Încărcarea

`connectors/disease-reports` (`npm run disease-report`, fluxul manual `disease-report`). Fișierele stau în `connectors/disease-reports/reports`, nu în aplicație: conținutul unui client nu ajunge în pachetul public.

- Clientul se dă prin slug și trebuie să fie activ și nedemonstrativ. Fără client găsit, eroarea listează clienții activi.
- Spațiul se creează dacă lipsește. Unul arhivat sau de tip `brand` oprește rularea.
- Fără `--apply` nu se scrie nimic. Reluarea înlocuiește raportul aceleiași perioade.
- Încărcarea nu trece prin `sync_runs`, care e jurnalul colectărilor pe surse. Schimbările rămân în jurnalul de audit.

Teste: `connectors/disease-reports/core.test.ts`, `supabase/tests/database/69_disease_intelligence.test.sql`, `apps/web/src/screens/disease/DiseasePage.test.tsx`, `apps/web/src/data/supabase/diseaseProvider.test.ts`.
