# Surse citate în răspunsurile AI și tipul fiecărui domeniu

Contractul pentru tabela `public.domain_types` și funcțiile `public.brand_ai_cited_sources` și `public.brand_ai_domain_types` (decizia AZ, migrația `20261204090000_domain_types.sql`). Hrănesc, în „Vizibilitate în AI”, blocul „Cine este citat în răspunsuri” și tabelul „Surse citate”, iar în „Administrare”, ecranul „Domenii citate” (`/brands/{id}/domains`).

Nu adaugă surse sau conectori: domeniile vin din `ai_citations`, colectate deja. Toate regulile de mai jos sunt în SQL; interfața doar le dă nume (`apps/web/src/lib/domainTypes.ts`).

## Tipul unui domeniu

Șase tipuri: `own` (site propriu), `competitor`, `retailer`, `publication`, `forum`, `other`. Un domeniu fără tip are `type = null` și apare ca „Neclasificat”; nu se trece la „Altele” (regula 8: lipsa nu e o valoare).

Regula e funcția pură `metrics.domain_type(p_owned, p_manual, p_competitor)`, cu ordinea:

| Ordine | Condiție | `type` | `origin` |
|---|---|---|---|
| 1 | Sursa marchează citarea ca site al brandului (`ai_citations.is_own_domain`) | `own` | `source` |
| 2 | Echipa agenției a clasificat domeniul (`domain_types`) | tipul ales | `manual` |
| 3 | Domeniul este al unui competitor din setul în vigoare, sau un subdomeniu al lui (`metrics.domain_within`) | `competitor` | `competitor_set` |
| 4 | Altfel | `null` | `null` |

Site-ul propriu nu se poate reclasifica. Clasificarea agenției are întâietate față de setul de competitori (un domeniu al unui competitor poate fi, de exemplu, și retailer).

Domeniul unei citări este gazda adresei, cu litere mici și fără `www.` (`metrics.citation_domain`). O adresă fără gazdă nu intră în numărători.

## Tabela `domain_types`

| Coloană | Tip | Observații |
|---|---|---|
| `id` | `uuid` | cheie primară |
| `tenant_id`, `brand_id` | `uuid` | obligatorii; FK compus spre `brands (tenant_id, id)` |
| `domain` | `text` | cu litere mici, fără `www.`, fără spații, cale sau `@`; cel mult 253 de caractere |
| `type` | `text` | unul dintre cele șase tipuri |
| `created_by`, `updated_by` | `uuid` | utilizatorul care a scris rândul; `updated_by` e pus de trigger |
| `created_at`, `updated_at` | `timestamptz` | `updated_at` e pus de trigger |

Unic pe `(tenant_id, brand_id, domain)`: clasificarea este a brandului.

RLS, cu politici explicite pe toate cele patru comenzi:

- **Citire:** oricine are acces la brand (`private.accessible_brand_ids()`), inclusiv clientul.
- **Inserare, modificare, ștergere:** `agency_admin` și `strategist` cu acces la brand. La inserare, `created_by` trebuie să fie utilizatorul curent.
- Se poate modifica doar coloana `type`. Domeniul, brandul și tenantul unui rând nu se schimbă.
- `anon` nu are niciun drept.

Interfața scrie direct prin RLS: inserare, iar la conflict pe cheia unică, modificarea tipului; ștergerea rândului scoate clasificarea agenției (domeniul revine la tipul automat sau la „Neclasificat”).

## `brand_ai_cited_sources`

`public.brand_ai_cited_sources(p_brand_id uuid, p_start date, p_end date, p_engine text default null, p_group text default null, p_kind text default 'custom') returns jsonb`

Regimul E8: `SECURITY INVOKER`, `STABLE`, `search_path = ''`; fără sesiune sau fără acces la brand, eroare `42501`, „Nu ai acces la acest spațiu de brand”. Disponibilă tuturor rolurilor cu acces la brand. `p_kind` este felul comparației, ca la celelalte funcții de ecran.

```json
{
  "connected": true,
  "valid_answers": 9,
  "comparison": { "start": "2026-10-01", "end": "2026-10-31", "valid_answers": 5 },
  "domains_total": 7,
  "citations_total": 10,
  "sources": [
    { "domain": "emag.test", "type": "retailer", "type_origin": "manual", "kind": "third_party", "brand_id": null, "count": 3, "share": 33.33, "delta_pp": -6.67 }
  ],
  "types": [
    { "type": "retailer", "domains": 1, "citations": 3, "share": 30 }
  ]
}
```

| Câmp | Regulă |
|---|---|
| `connected` | `false` când brandul nu are colectare de răspunsuri AI; atunci restul câmpurilor lipsesc |
| `valid_answers` | răspunsurile perioadei, fără cele cu `status = 'technical_error'`, în filtrele `p_engine` și `p_group` |
| `comparison` | perioada de comparație și răspunsurile ei valide; `start` și `end` sunt `null` când nu se compară |
| `domains_total`, `citations_total` | toate domeniile și toate citările perioadei, nu doar cele din `sources` |
| `sources` | primele 200 de domenii după numărul de răspunsuri, apoi alfabetic |
| `sources[].count` | răspunsurile valide care citează domeniul cel puțin o dată |
| `sources[].share` | `count` / `valid_answers`, în procente, două zecimale (`metrics.ratio`); `null` fără răspunsuri valide |
| `sources[].delta_pp` | diferența de pondere față de perioada de comparație, în puncte procentuale (`metrics.change`). Domeniu absent în comparație, dar cu răspunsuri valide acolo: pondere anterioară `0`, măsurată. Fără răspunsuri valide în comparație sau fără comparație: `null` |
| `sources[].kind`, `sources[].brand_id` | păstrate pentru versiunea anterioară a interfeței; interfața nouă nu le citește |
| `types` | mereu șapte rânduri, în ordinea `retailer`, `publication`, `forum`, `competitor`, `own`, `other`, `unclassified` |
| `types[].share` | citările tipului / `citations_total`, în procente; `null` când perioada nu are nicio citare |

Cele două ponderi au numitori diferiți, spuși pe ecran: tabelul numără răspunsuri, graficul numără citări. Setul de competitori folosit este cel în vigoare la `p_end`.

## `brand_ai_domain_types`

`public.brand_ai_domain_types(p_brand_id uuid) returns jsonb`

Același regim E8 și, în plus, **doar echipa agenției** (`agency_admin`, `strategist`, `account`). Pentru `client_viewer`: `42501`, „Clasificarea domeniilor este disponibilă doar echipei agenției”.

```json
{
  "connected": true,
  "can_edit": true,
  "domains_total": 7,
  "domains_unclassified": 3,
  "citations_total": 10,
  "citations_unclassified": 4,
  "domains": [
    { "domain": "necunoscut.test", "type": null, "type_origin": null, "manual_type": null, "citations": 2, "answers": 2, "last_cited_on": "2026-11-20" }
  ]
}
```

- Citește toate citările colectate ale brandului, fără perioadă și fără răspunsurile cu eroare tehnică.
- `can_edit` este `true` pentru `agency_admin` și `strategist`; interfața îl folosește doar ca să arate sau nu lista de tipuri. Autoritatea rămâne RLS.
- `manual_type` este tipul din `domain_types`, chiar dacă `type` vine din altă regulă (de exemplu la site-ul propriu).
- `domains`: cele neclasificate întâi, apoi după numărul de citări; cel mult 500. `domains_total` spune câte sunt în total.
- `last_cited_on` este ziua colectării celui mai recent răspuns care citează domeniul (`ai_answers.crawl_at`, dată calendaristică).

## Ce verifică testele

- `supabase/tests/database/50_domain_types.test.sql`: regulile pure (R1–R3), scrierile prin RLS pe roluri, branduri și tenanți (W1–W8), sursele citate cu ponderi, variație și filtre (S1–S9), lista de clasificat și accesul la ea (D1–D7), atributele funcțiilor (A1–A3).
- `04_security_inventory.test.sql`: cele două funcții în regimul E8, `private.ai_cited_domains` în lista funcțiilor private executabile.
- `apps/web/src/data/supabase/aiProvider.test.ts`: validarea strictă a celor două răspunsuri și scrierile cu `tenant_id`, `brand_id` și autor.
- `apps/web/src/screens/ai/AiPage.test.tsx`, `apps/web/src/screens/domains/DomainTypesPage.test.tsx`: ecranele.
