# Termenii de brand, cota de căutare și căutările de brand

Contractul pentru tabela `public.brand_terms` și funcțiile `public.brand_share_of_search`, `public.brand_search_split` și `public.brand_terms_status` (decizia BA, migrația `20261204100000_brand_terms.sql`). Hrănesc, în „Căutări și SEO”, blocurile „Cota de căutare” și „Căutări de brand și căutări generice” și coloana „Tip” din „Ce caută oamenii”; în „Competiție”, rândul „Căutări”; în Administrare → Configurare, secțiunea „Termeni de brand”.

Nu adaugă surse sau conectori: volumele vin din cuvintele urmărite (`keywords`), iar clickurile din interogările și totalurile zilnice din căutări (`search_queries_daily`, `search_daily`), colectate deja. Toate regulile de mai jos sunt în SQL; interfața doar le dă nume.

## Forma comparabilă a unui text

`metrics.search_text(text)`: litere mici, fără diacriticele românești (ă, â, î, ș, ț, în ambele scrieri), cu orice șir de spații și semne de punctuație înlocuit de un singur spațiu, fără spații la capete. Un text care rămâne gol devine `null`.

`metrics.query_has_term(p_query, p_terms text[])`: `true` dacă forma comparabilă a interogării conține un termen **la început de cuvânt** („urinal” prinde „urinal akut” și „urinalul”, dar nu „antiurinal”). `null` dacă nu există termeni sau interogarea rămâne goală; `null` nu înseamnă „generic”.

Ambele sunt funcții pure, în schema `metrics`.

## Tabela `brand_terms`

| Coloană | Tip | Observații |
|---|---|---|
| `id` | `uuid` | cheie primară |
| `tenant_id`, `brand_id` | `uuid` | obligatorii; FK compus spre `brands (tenant_id, id)` |
| `competitor` | `text` | `null` = termen al brandului; altfel numele competitorului din set, cu litere mici și fără spații la capete, 1 până la 200 de caractere |
| `term` | `text` | în forma comparabilă, 2 până la 80 de caractere |
| `created_by` | `uuid` | utilizatorul care a adăugat termenul |
| `created_at` | `timestamptz` | |

Unic pe `(tenant_id, brand_id, competitor, term)`, cu `null` socotit o singură valoare. La inserare, un trigger aduce `term` și `competitor` la forma de mai sus, deci clientul trimite textul cum a fost scris.

Competitorul se referă **după nume**, pentru că numele e singurul câmp pe care îl are orice membru al setului (domeniul e opțional), iar o versiune nouă a setului păstrează astfel termenii. Termenii unui competitor care nu mai e în setul în vigoare rămân în tabelă, nu intră în niciun calcul și se pot doar șterge.

RLS, cu politici explicite pe cele patru comenzi:

| Comandă | Cine |
|---|---|
| `select` | oricine are acces la brand (`accessible_brand_ids()`) |
| `insert` | `agency_admin` și `strategist` cu acces la brand, cu `created_by` = utilizatorul curent |
| `update` | nimeni; un termen se șterge și se adaugă altul |
| `delete` | `agency_admin` și `strategist` cu acces la brand |

`anon` nu are niciun drept. `authenticated` poate insera doar coloanele `tenant_id`, `brand_id`, `competitor`, `term`, `created_by`.

## Volumul de căutare al unei entități

Un termen are volum doar dacă există un **cuvânt urmărit activ** al aceluiași brand cu aceeași formă comparabilă. Volumul termenului este `search_volume` al cuvântului; dacă același cuvânt e urmărit de mai multe ori, se ia maximul (e același cuvânt, nu căutări în plus). Volumul unei entități este suma volumelor termenilor ei care au volum.

- Un termen care nu e urmărit sau al cărui cuvânt nu are încă volum **nu contează drept zero**.
- O entitate fără niciun termen cu volum are volum `null`.
- Volumele sunt valorile lunare curente ale furnizorului. Nu au perioadă și nu au perioadă de comparație.

## `brand_share_of_search(p_brand_id uuid, p_on date)`

`SECURITY INVOKER`, `STABLE`, `search_path = ''`; executabilă de `authenticated` și `service_role`. Fără acces la brand: eroare `42501`. `p_on` nul: `22023`. `p_on` alege setul de competitori în vigoare la acea zi (interfața trimite sfârșitul perioadei).

```json
{ "connected": false }
{ "connected": true, "has_set": false }
{
  "connected": true, "has_set": true, "set_version": 3,
  "entities": [{ "id": "…", "name": "…", "kind": "brand" }, { "id": "…", "name": "…", "kind": "competitor" }],
  "channel": {
    "key": "search", "status": "ok | partial | unavailable", "reason": null,
    "data_as_of": "2026-11-21", "total": 3500, "min_sample": null,
    "cells": { "<id>": { "value": 1500, "share_pct": 42.86, "included": true, "reason": null } },
    "rank": { "position": 2, "of": 2 }
  }
}
```

`connected` = brandul are o conexiune activă pentru pozițiile în căutări. Brandul e mereu prima entitate. `channel` are forma unui canal din `docs/contracts/competition-channels.md` și este **același obiect** pe care îl întoarce `brand_competition_channels` pentru canalul `search` la aceeași zi (testul `51_brand_terms.test.sql`, S3).

| Câmp | Regulă |
|---|---|
| `cells[id].value` | volumul lunar al entității; `null` dacă nu are volum |
| `cells[id].share_pct` | `value` din `total`, în procente; doar pentru entitățile cu `included: true` |
| `total` | suma volumelor entităților cu volum |
| `rank` | locul brandului: 1 + numărul entităților cu volum strict mai mare; `of` = câte entități au volum |
| `data_as_of` | cea mai recentă zi (Europe/Bucharest) în care a fost colectat un cuvânt cu volum folosit în calcul |

Stări:

| `status` | Când | `reason` |
|---|---|---|
| `unavailable` | brandul nu are termeni | „Brandul nu are încă termeni de brand configurați.” |
| `unavailable` | termenii brandului nu au volum | „Termenii de brand nu au volum de căutare: trebuie să fie printre cuvintele urmărite în căutări.” |
| `unavailable` | niciun competitor nu are volum | „Niciun competitor din set nu are termeni de brand cu volum de căutare.” |
| `unavailable` | totalul e zero | „Termenii de brand urmăriți au volum de căutare zero.” |
| `partial` | cel puțin un competitor fără volum | „Fără volum de căutare pentru X, Y. Cota e calculată între brandurile cu volum.” |
| `ok` | toate entitățile au volum | `null` |

Cu `unavailable`, toate celulele au `value` și `share_pct` `null`, iar `total` și `rank` sunt `null`. O cotă de 100 % dintr-un singur brand nu se întoarce niciodată. Un competitor lăsat pe dinafară are `included: false`, fără cotă zero, cu motivul în celulă („Competitorul nu are termeni de brand configurați.” sau „Termenii de brand ai competitorului nu au volum de căutare.”).

Cota de căutare **nu este un rând în registrul de indicatori**: e un instantaneu între entitățile unui set, fără perioadă și fără comparație, ca celelalte cote pe canal din „Competiție” (decizia AS). Regula ei este acest contract.

## `brand_search_split(p_brand_id uuid, p_start date, p_end date)`

Aceleași atribute și aceleași erori de acces.

```json
{ "connected": false }
{ "connected": true, "configured": false }
{
  "connected": true, "configured": true, "terms": 3, "total_clicks": 40,
  "brand": { "clicks": 26, "queries": 3, "share": 65 },
  "generic": { "clicks": 7, "queries": 3, "share": 17.5 },
  "unspecified": { "clicks": 7, "share": 17.5 }
}
```

`connected` = brandul are o conexiune activă pentru datele din căutări. `configured` = brandul are cel puțin un termen propriu; termenii competitorilor nu contează aici.

| Câmp | Regulă |
|---|---|
| `brand` | interogările din perioadă pentru care `metrics.query_has_term` e `true`: clickurile lor și câte interogări distincte sunt |
| `generic` | restul interogărilor raportate |
| `total_clicks` | clickurile din căutări ale perioadei, din totalurile zilnice; `null` dacă perioada nu are totaluri |
| `unspecified.clicks` | `max(total_clicks − brand − generic, 0)`: clickurile pe care sursa nu le raportează pe interogare. `null` dacă `total_clicks` e `null`. Nu se redistribuie între celelalte două părți |
| `share` | partea din bază, în procente, cu două zecimale. Baza este `max(total_clicks, brand + generic)`; fără total, `brand + generic`. `null` dacă baza e zero |

Fără nicio interogare în perioadă, `brand.clicks` și `generic.clicks` sunt `null` (nu zero), iar interfața tratează blocul ca lipsă de date.

## `brand_search_queries`: câmpuri noi

Funcția existentă (decizia AM-8) primește, fără să piardă nimic: `terms_configured` (boolean) la nivelul răspunsului și `is_brand` pe fiecare interogare (`true`, `false`, sau `null` când brandul nu are termeni). Interfața arată coloana „Tip” doar când `terms_configured` e `true`.

## `brand_terms_status(p_brand_id uuid)`

Lista pentru ecranul de întreținere. Doar echipa agenției cu acces la brand; un client primește `42501` („Termenii de brand sunt disponibili doar echipei agenției”). Clientul vede rezultatul termenilor (cota, împărțirea), nu lista.

```json
{
  "can_edit": true, "tracking_connected": true, "has_set": true,
  "entities": [
    { "key": null, "name": "Brand", "kind": "brand", "in_set": true,
      "terms": [{ "id": "…", "term": "urinal", "tracked": true, "volume": 1000 }] },
    { "key": "competitor 1", "name": "Competitor 1", "kind": "competitor", "in_set": true, "terms": [] }
  ]
}
```

`can_edit` = utilizatorul e `agency_admin` sau `strategist` la acest brand. Brandul e prima entitate, apoi competitorii setului în vigoare azi, în ordinea din set, apoi competitorii care au termeni dar nu mai sunt în set (`in_set: false`, numele = cheia). `tracked` = există un cuvânt urmărit activ cu aceeași formă; `volume` e `null` când cuvântul lipsește sau nu are volum.

## Interfața

- `apps/web/src/data/supabase/trafficSearchProvider.ts` validează strict cele două răspunsuri (`parseShareOfSearch`, `parseSearchSplit`); un răspuns în afara contractului e eroare, nu se completează.
- Când cota nu se poate calcula ori brandul nu are termeni, blocul nu se desenează, iar pagina îl numește printre datele lipsă, cu motivul în tooltip (regula 1, decizia AG).
- Motivul pentru care un competitor lipsește din cotă se arată doar echipei agenției; clientul vede „Fără date”.
- În previzualizare, datele vin din `tests/fixtures/ui/brand-terms.json` și sunt fictive; `apps/web/src/data/fixtures/brandTerms.ts` repetă regulile de mai sus doar pentru previzualizare, iar testul lui verifică aceleași cazuri ca pgTAP.
