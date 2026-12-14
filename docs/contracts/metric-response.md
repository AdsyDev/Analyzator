# Contract: răspunsul unei metrici

**Versiunea 2** (8 oct 2026). Adaugă unitatea `currency` și câmpul `currency`. Istoric: v1 (7 oct 2026) avea unitățile `count`, `percent`, `seconds`, `position`, `score` și nu avea câmpul `currency`. Vezi „Istoricul versiunilor”.

Acces din aplicație: RPC `public.brand_metrics(p_brand_id, p_metric_keys, p_start, p_end, p_kind, p_device)` întoarce exact acest răspuns; `public.brand_metric_trends(…)` întoarce seriile zilnice `[{ metric_key, label, unit, status, points: [{ date, value }] }]` (decizia D-11, excepția E8).

Sursa de adevăr: `docs/product/spec.md` cap. 26, cu deciziile din 7 oct 2026 (B2). Implementare: `metrics.compute` și `metrics.build_response` (migrația `20261007140000_metric_registry.sql`). Tipul TypeScript: `analytics/contracts/metric-response.ts`. Un test compară lista de câmpuri de mai jos cu tipul TS, iar testul pgTAP `06_metric_registry` o compară cu ieșirea SQL.

Un răspuns are forma `{ data, meta }`. `data` e o listă de metrici; fiecare are `metric_key` plus câmpurile de mai jos.

## Câmpurile metricii

| Câmp | Tip | Semnificație |
|---|---|---|
| `value` | număr sau null | Valoarea pe perioadă. Null când nu se poate afișa o valoare: fără conexiune, eroare, numitor zero, zero neconfirmat. Null nu înseamnă 0. |
| `unit` | `count`, `percent`, `seconds`, `position`, `score`, `currency` | Unitatea din registru. Procentele sunt deja ×100 (2 = 2%). `currency` = sumă de bani; moneda e în câmpul `currency`. |
| `currency` | cod ISO 4217 sau null | Moneda lotului de import (de exemplu `RON`). **Obligatoriu (non-null) când `unit = currency` și `value` nu e null**; null pentru orice altă unitate. Dacă moneda nu se poate stabili (observații fără monedă) sau perioada are monede diferite, metrica e `unavailable`, cu `value` null. |
| `numerator` | număr sau null | Pentru rate și medii ponderate: numărătorul agregat (de exemplu, clicks). |
| `denominator` | număr sau null | Numitorul agregat (de exemplu, impressions sau sesiuni). |
| `comparison_value` | număr sau null | Aceeași metrică pe perioada de comparație efectivă (`evidence_query.comparison_period`; vezi „Zile lipsă la sfârșitul perioadei”). |
| `absolute_change` | număr sau null | `value − comparison_value`. Pentru `unit = percent` e în **puncte procentuale**. |
| `relative_change` | număr sau null | `100 × (value − comparison_value) / |comparison_value|`, în procente. Null pe bază zero. |
| `status` | vezi „Statusuri" | Cea mai gravă condiție aplicabilă. Celelalte condiții apar în `meta.warnings`. |
| `data_as_of` | dată ISO sau null | Ultima zi cu date pentru metrica asta (sursele diferă între ele). |
| `coverage` | 0–1 sau null | Zile confirmate / zile din perioadă; 1 sau 0 pentru ultima observație și raportul pe interval. |
| `evidence_query` | obiect | Referință stabilă: `metric_key`, `version`, `brand_id`, `period`, `comparison_period`. `comparison_period` e intervalul folosit efectiv pentru `comparison_value` (poate fi mai scurt decât `meta.comparison_period`, AB). EvidenceDrawer o rezolvă ulterior. |

**Diferență față de spec cap. 26 (decizie 7 oct 2026):** spec-ul pune `data_as_of` și `coverage` doar în `meta`. Brief cap. 4 le pune pe metrică. Le păstrăm în ambele locuri: în `meta` ca rezumat (cea mai veche dată, cea mai mică acoperire) și pe fiecare metrică, pentru că pe Overview sursele au date diferite.

## Statusuri

Ordinea = gravitatea; se alege prima condiție îndeplinită.

| Ordine | Status | Condiție | Text UI |
|---|---|---|---|
| 1 | `not_connected` | Fără conexiune sau fără acces | „Sursă neconectată" |
| 2 | `unavailable` | Interogare eșuată, fără zile confirmate, lipsește raportul pe interval, lipsește observația, observații duplicate | „Indisponibil" |
| 3 | `cannot_compute` | Numitor sau suma ponderilor zero | „Nu se poate calcula" |
| 4 | `insufficient_sample` | `n < min_sample` (numitorul, la rate) | „Eșantion insuficient" |
| 5 | `stale` | `data_as_of` < min(sfârșitul perioadei, ieri) − `freshness_grace_days` | „Date neactualizate" |
| 6 | `partial` | Acoperire < 100%, rânduri excluse sau zero neconfirmat | „Date parțiale" |
| 7 | `base_zero` | Valoare validă, comparație cu bază 0 | „Bază zero" |
| 8 | `ok` | Nicio condiție de mai sus | — |

## Meta

| Câmp | Semnificație |
|---|---|
| `tenant_id` | Rezolvat pe server (RPC), niciodată primit de la client |
| `brand_id`, `period`, `comparison_period`, `cohort_version` | Din contextul cererii |
| `data_as_of` | Cea mai veche `data_as_of` dintre metrici |
| `generated_at` | Momentul generării |
| `sources` | Sursele principale ale metricilor |
| `coverage` | Cea mai mică acoperire dintre metrici |
| `metric_definition_version` | `{ metric_key: versiune }` |
| `warnings` | Listă de `{ metric_key, code, severity, detail }` |

## Coduri în `meta.warnings`

| `code` | `severity` | Când |
|---|---|---|
| `unavailable`, `cannot_compute`, `insufficient_sample`, `stale`, `partial`, `base_zero` | warning | Condiții secundare (statusul principal e altul) |
| `query_failed` | warning | Interogarea sursei a eșuat |
| `mixed_currency`, `currency_missing` | warning | (v2) Motivul unei valori null la `unit = currency`: monede diferite în perioadă, respectiv observații fără monedă |
| `comparison_currency_mismatch` | warning | (v2) Perioada de comparație are altă monedă (sau mai multe): comparația se ignoră |
| `no_confirmed_data`, `interval_report_missing`, `no_observation`, `duplicate_observations`, `zero_denominator`, `zero_not_confirmed` | warning | Motivul unei valori null |
| `excluded_rows` | warning | `detail = { reason, count }`, de exemplu `missing_weight`, `outside_period`, `interval_mismatch` |
| `comparison_unavailable`, `comparison_partial` | warning | Comparația nu e calculabilă sau e parțială |
| `comparison_matched` | info | (AB) Perioada curentă nu are date până la final, deci comparația ia aceeași porțiune din perioada de referință; `detail = { days, comparison_period }` |
| `incomplete_period` | info | MTD, YTD sau perioadă care include ziua curentă; `detail = "perioadă incompletă"` |
| `aggregation_label` | info | Eticheta agregării din registru (de exemplu „medie în perioadă") |
| `definition_draft` | info | Definiție neconfirmată pe date reale; `detail` = motivul |

## Istoricul versiunilor

| Versiune | Data | Schimbare |
|---|---|---|
| 1 | 7 oct 2026 | Câmpurile din spec cap. 26 (plus `data_as_of` și `coverage` pe metrică), 8 statusuri, unitățile `count`, `percent`, `seconds`, `position`, `score` |
| 2 | 8 oct 2026 | Unitatea `currency` și câmpul `currency` (ISO 4217; null pentru unitățile nemonetare; obligatoriu pentru `unit = currency` cu `value` non-null). Costul, CPC și CPA (Google Ads, Meta Ads, TikTok Ads) trec de pe `count` provizoriu pe `currency` (versiunea 2 a definițiilor). `metrics.compute` emite mereu câmpul `currency`. |

**În `analytics/contracts/metric-response.ts`** versiunea 2 este aditivă: `METRIC_FIELDS`, `MetricUnit` și `MetricResponse` rămân cele ale versiunii 1, iar versiunea 2 are `METRIC_FIELDS_V2`, `METRIC_UNITS_V2`, `MetricUnitV2`, `MetricResponseV2` și `metricInvariantViolations`. Motiv: `apps/web` verifică la compilare lista de câmpuri și caracterul exhaustiv al unităților; până când sesiunea UI trece pe v2 (și mută numele canonice pe v2), schimbarea numelor existente ar rupe compilarea lui `apps/web`. SQL-ul emite deja forma v2 (câmpul `currency` în plus nu deranjează consumatorii v1).

## Textele definițiilor (`metric_definitions_current`)

Răspunsul metricii nu poartă nume și explicații: interfața le citește din `public.metric_definitions_current`, după `metric_key`. Din 3 dec. 2026 (decizia AL, migrația `20261203090000_registry_channel_names.sql`):

| Coloană | Ce conține | Reguli |
|---|---|---|
| `name_ro` | Numele indicatorului, în română | Fără numele instrumentului de colectare: „Clickuri”, nu „Clicks (Search Console)”. Rămân numele platformelor măsurate (Google Ads, Meta Ads, TikTok Ads, AI Overviews). |
| `tech_label` | Termenul de marketing uzual, în engleză („Clicks”, „CTR”) | Poate fi `null`; atunci sub nume nu apare nimic. Fără numele sursei. |
| `help_ro` | Explicația pe scurt, pentru tooltip | Poate fi `null` la versiunile vechi; atunci tooltipul arată formula. |
| `formula_ro` | Regula de calcul, în cuvinte | Apare în tooltip, sub explicație, și în sertarul de dovezi. Fără numele sursei. |
| `lifecycle_note` | Ce rămâne de confirmat la o definiție `draft` | Fără numele sursei. |

`primary_source` din registru și câmpul `source` din răspuns rămân identificatori interni (`gsc`, `ga4`, `seranking`, `sevisible`; `seomonitor` doar în versiunile vechi din registru și în analizele înghețate înainte de decizia CF): interfața nu îi afișează ca nume în modulele de brand, ci îi traduce în canal („Căutări Google”, „Trafic pe site”) cu `channelName` din `apps/web/src/lib/sources.ts`. Numele instrumentului apare doar în paginile de administrare și în fâșia de actualitate, pentru rolurile de agenție. Un test (`supabase/tests/database/39_registry_channel_names.test.sql`) pică dacă o definiție curentă numește un instrument.

## Tipul de perioadă (`p_kind`)

| `p_kind` | Perioada de comparație | Note |
|---|---|---|
| `custom` | perioada anterioară de aceeași lungime | implicit |
| `mtd` | aceeași porțiune din luna anterioară | perioada e marcată „incompletă” |
| `yoy` | același interval, cu un an înainte (29 feb. → 28 feb.) | din 10 nov. 2026 (H-1); perioada rămâne una obișnuită, nu „incompletă” |

### Zile lipsă la sfârșitul perioadei (AB, 24 nov 2026)

Când perioada curentă are date doar până la o zi `data_as_of` dinaintea sfârșitului ei (sursa n-a adus încă ultimele zile), comparația se oprește la aceeași poziție în perioada de referință: de la începutul ei, `data_as_of − start + 1` zile. E aceeași regulă ca la MTD (spec 2.3, „aceeași porțiune din perioada de referință”), aplicată pe zilele cu date. Exemplu: perioada 26 oct – 22 nov 2026 cu date până pe 14 nov (20 de zile) se compară cu 28 sept – 17 oct, nu cu 28 sept – 25 oct.

- Se aplică doar agregărilor pe zile (`sum`, `ratio`, `weighted_mean`) și doar când zilele confirmate sunt mai puține decât zilele perioadei. `last_observation` și `interval_report_only` nu se scurtează; nici o perioadă cu goluri doar la mijloc (rămâne `partial`).
- Perioada afișată, `value`, `coverage` și `status` nu se schimbă: valoarea curentă rămâne `partial`.
- Intervalul efectiv apare în `evidence_query.comparison_period` și în avertismentul `comparison_matched`; `meta.comparison_period` rămâne cel din contextul cererii.
- Regula: `metrics.matched_comparison_period(start, end, kind, aggregation, confirmed_days, data_as_of)`. Cine apelează `metrics.compute` citește observațiile comparației pe intervalul întors și îl declară în `comparison.period`; altfel `metrics.compute` refuză cu `22023` (zilele confirmate ale comparației trebuie numărate pe același interval).

`metrics.comparison_period` mai are `ytd` (folosit la îngheț, nu de ecrane). Un tip necunoscut e refuzat cu `22023`. Forma răspunsului
nu se schimbă: `comparison_period` din `meta` spune intervalul folosit, iar unde sursa nu are date atât de vechi, `comparison_value`,
`absolute_change` și `relative_change` rămân `null` (nu zero) și apare avertismentul de comparație lipsă.
