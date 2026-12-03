# Registrul de metrici: nivel B (import CSV)

Continuarea lui `docs/metrics/registry.md` pentru metricile cu sursă CSV (paid per platformă, mențiuni). Valorile se schimbă **doar prin migrație**, ca versiune nouă
(`supabase/migrations/20261008160000_csv_import.sql`). Orice schimbare actualizează în același commit acest document și testele. Testul
`analytics/contracts/registry-docs.test.ts` verifică faptul că cheile și versiunile din ambele fișiere sunt cele inserate în migrații.

## Metrici de nivel B (import CSV)

Surse: import CSV asistat (paid, social, listening), cu aceleași tabele și contracte ca viitorii conectori direcți (`docs/contracts/csv-*.md`). Registrul păstrează o cheie per platformă: conversiile și costurile platformelor nu se însumează într-un total (spec 2.6). `CPC` și `CPA` sunt rate recalculate din totaluri (cost / clicks, cost / conversii).

| metric_key | Versiune | Nume | Sursă | Unitate | Agregare | Pondere | Toleranță stale (zile) | Stare |
|---|---|---|---|---|---|---|---|---|
| `google_ads_spend` | 1 | Cost Google Ads | Google Ads | count | sum | — | 14 | draft (înlocuită de v2) |
| `google_ads_impressions` | 1 | Impressions Google Ads | Google Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `google_ads_clicks` | 1 | Clicks Google Ads | Google Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `google_ads_conversions` | 1 | Conversii Google Ads | Google Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `google_ads_cpc` | 1 | CPC Google Ads | Google Ads | count | ratio | — | 14 | draft (înlocuită de v2) |
| `google_ads_cpa` | 1 | CPA Google Ads | Google Ads | count | ratio | — | 14 | draft (înlocuită de v2) |
| `meta_ads_spend` | 1 | Cost Meta Ads | Meta Ads | count | sum | — | 14 | draft (înlocuită de v2) |
| `meta_ads_impressions` | 1 | Impressions Meta Ads | Meta Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `meta_ads_clicks` | 1 | Clicks Meta Ads | Meta Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `meta_ads_conversions` | 1 | Conversii Meta Ads | Meta Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `meta_ads_cpc` | 1 | CPC Meta Ads | Meta Ads | count | ratio | — | 14 | draft (înlocuită de v2) |
| `meta_ads_cpa` | 1 | CPA Meta Ads | Meta Ads | count | ratio | — | 14 | draft (înlocuită de v2) |
| `tiktok_ads_spend` | 1 | Cost TikTok Ads | TikTok Ads | count | sum | — | 14 | draft (înlocuită de v2) |
| `tiktok_ads_impressions` | 1 | Impressions TikTok Ads | TikTok Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `tiktok_ads_clicks` | 1 | Clicks TikTok Ads | TikTok Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `tiktok_ads_conversions` | 1 | Conversii TikTok Ads | TikTok Ads | count | sum | — | 14 | active (înlocuită de v2) |
| `tiktok_ads_cpc` | 1 | CPC TikTok Ads | TikTok Ads | count | ratio | — | 14 | draft (înlocuită de v2) |
| `tiktok_ads_cpa` | 1 | CPA TikTok Ads | TikTok Ads | count | ratio | — | 14 | draft (înlocuită de v2) |
| `mentions_count` | 1 | Mențiuni (Planable Listening) | Planable Listening | count | sum | — | 14 | active (înlocuită de v2) |
| `mentions_count` | 2 | Mențiuni (Planable Listening) | Planable Listening | count | sum | — | 14 | active (înlocuită de v3) |
| `google_ads_spend` | 2 | Cost Google Ads | Google Ads | currency | sum | — | 14 | active (înlocuită de v3) |
| `google_ads_cpc` | 2 | CPC Google Ads | Google Ads | currency | ratio | — | 14 | active (înlocuită de v3) |
| `google_ads_cpa` | 2 | CPA Google Ads | Google Ads | currency | ratio | — | 14 | active (înlocuită de v3) |
| `meta_ads_spend` | 2 | Cost Meta Ads | Meta Ads | currency | sum | — | 14 | active (înlocuită de v3) |
| `meta_ads_cpc` | 2 | CPC Meta Ads | Meta Ads | currency | ratio | — | 14 | active (înlocuită de v3) |
| `meta_ads_cpa` | 2 | CPA Meta Ads | Meta Ads | currency | ratio | — | 14 | active (înlocuită de v3) |
| `tiktok_ads_spend` | 2 | Cost TikTok Ads | TikTok Ads | currency | sum | — | 14 | active (înlocuită de v3) |
| `tiktok_ads_cpc` | 2 | CPC TikTok Ads | TikTok Ads | currency | ratio | — | 14 | active (înlocuită de v3) |
| `tiktok_ads_cpa` | 2 | CPA TikTok Ads | TikTok Ads | currency | ratio | — | 14 | active (înlocuită de v3) |
| `google_ads_impressions` | 2 | Afișări Google Ads | Google Ads | count | sum | — | 14 | active |
| `google_ads_clicks` | 2 | Clickuri Google Ads | Google Ads | count | sum | — | 14 | active |
| `google_ads_conversions` | 2 | Conversii Google Ads | Google Ads | count | sum | — | 14 | active |
| `meta_ads_impressions` | 2 | Afișări Meta Ads | Meta Ads | count | sum | — | 14 | active |
| `meta_ads_clicks` | 2 | Clickuri Meta Ads | Meta Ads | count | sum | — | 14 | active |
| `meta_ads_conversions` | 2 | Conversii Meta Ads | Meta Ads | count | sum | — | 14 | active |
| `tiktok_ads_impressions` | 2 | Afișări TikTok Ads | TikTok Ads | count | sum | — | 14 | active |
| `tiktok_ads_clicks` | 2 | Clickuri TikTok Ads | TikTok Ads | count | sum | — | 14 | active |
| `tiktok_ads_conversions` | 2 | Conversii TikTok Ads | TikTok Ads | count | sum | — | 14 | active |
| `mentions_count` | 3 | Mențiuni | Planable Listening | count | sum | — | 14 | active |
| `google_ads_spend` | 3 | Cost Google Ads | Google Ads | currency | sum | — | 14 | active |
| `google_ads_cpc` | 3 | Cost pe click Google Ads | Google Ads | currency | ratio | — | 14 | active |
| `google_ads_cpa` | 3 | Cost pe conversie Google Ads | Google Ads | currency | ratio | — | 14 | active |
| `meta_ads_spend` | 3 | Cost Meta Ads | Meta Ads | currency | sum | — | 14 | active |
| `meta_ads_cpc` | 3 | Cost pe click Meta Ads | Meta Ads | currency | ratio | — | 14 | active |
| `meta_ads_cpa` | 3 | Cost pe conversie Meta Ads | Meta Ads | currency | ratio | — | 14 | active |
| `tiktok_ads_spend` | 3 | Cost TikTok Ads | TikTok Ads | currency | sum | — | 14 | active |
| `tiktok_ads_cpc` | 3 | Cost pe click TikTok Ads | TikTok Ads | currency | ratio | — | 14 | active |
| `tiktok_ads_cpa` | 3 | Cost pe conversie TikTok Ads | TikTok Ads | currency | ratio | — | 14 | active |

Versiunile 1 au `valid_from = 2026-10-01` și `min_sample = null`. **Versiunea 2** (cost, CPC, CPA; `valid_from = 2026-10-08`) trece pe `unit = currency`, `active`, odată cu versiunea 2 a contractului `MetricResponse`: răspunsul poartă câmpul `currency` (moneda lotului de import, ISO 4217). Versiunile 1 rămân (imutabile) ca istoric; `metric_definitions_current` o alege pe cea mai mare. Monede diferite în aceeași perioadă nu se însumează: metrica devine `unavailable` (`mixed_currency`); comparația în altă monedă se ignoră (`comparison_currency_mismatch`).

Observațiile paid se grupează pe zi, monedă, configurație de atribuire și tip de click: dacă pentru aceeași zi există mai multe grupuri (monede sau atribuiri diferite), metrica devine indisponibilă (`duplicate_observations`), nu o sumă de lucruri incomparabile. Rândurile cu defalcare (`breakdown_signature <> 'none'`) nu intră în totaluri.

**Versiunile din 3 dec. 2026 (migrația `20261203090000_registry_channel_names.sql`, decizia AL, `valid_from = 2026-12-03`).** Fiecare definiție curentă a primit o versiune nouă care schimbă doar textele văzute de utilizator: numele e în română și nu mai conține sursa, formula păstrează regula de calcul fără numele instrumentului, iar două coloane noi poartă eticheta tehnică în engleză (`tech_label`) și explicația pe scurt (`help_ro`). Unitatea, sursa, agregarea, direcția, pragul și toleranța sunt cele din versiunea anterioară (garda din migrație și testul pgTAP `39_registry_channel_names`). Coloana „Sursă” din tabelul de mai sus rămâne pentru dezvoltatori: în interfață sursa nu se afișează (decizia AJ-2). Secțiunile de detalii de mai jos descriu regula de calcul și rămân valabile pentru versiunea nouă.

| metric_key | Versiune nouă | Nume | Etichetă tehnică | Explicație pe scurt (`help_ro`) |
|---|---|---|---|---|
| google_ads_impressions | v2 | Afișări Google Ads | Impressions | De câte ori au fost afișate reclamele. |
| google_ads_clicks | v2 | Clickuri Google Ads | Clicks | Toate clickurile pe reclame. |
| google_ads_conversions | v2 | Conversii Google Ads | Conversions | Acțiunile raportate de platforma de publicitate. |
| meta_ads_impressions | v2 | Afișări Meta Ads | Impressions | De câte ori au fost afișate reclamele. |
| meta_ads_clicks | v2 | Clickuri Meta Ads | Clicks | Toate clickurile pe reclame. |
| meta_ads_conversions | v2 | Conversii Meta Ads | Conversions | Acțiunile raportate de platforma de publicitate. |
| tiktok_ads_impressions | v2 | Afișări TikTok Ads | Impressions | De câte ori au fost afișate reclamele. |
| tiktok_ads_clicks | v2 | Clickuri TikTok Ads | Clicks | Toate clickurile pe reclame. |
| tiktok_ads_conversions | v2 | Conversii TikTok Ads | Conversions | Acțiunile raportate de platforma de publicitate. |
| mentions_count | v3 | Mențiuni | fără | Mențiunile publice despre brand, publicate în perioada aleasă. |
| google_ads_spend | v3 | Cost Google Ads | Spend | Suma cheltuită în perioadă. |
| google_ads_cpc | v3 | Cost pe click Google Ads | CPC | Cât costă, în medie, un click. |
| google_ads_cpa | v3 | Cost pe conversie Google Ads | CPA | Cât costă, în medie, o conversie raportată de platformă. |
| meta_ads_spend | v3 | Cost Meta Ads | Spend | Suma cheltuită în perioadă. |
| meta_ads_cpc | v3 | Cost pe click Meta Ads | CPC | Cât costă, în medie, un click. |
| meta_ads_cpa | v3 | Cost pe conversie Meta Ads | CPA | Cât costă, în medie, o conversie raportată de platformă. |
| tiktok_ads_spend | v3 | Cost TikTok Ads | Spend | Suma cheltuită în perioadă. |
| tiktok_ads_cpc | v3 | Cost pe click TikTok Ads | CPC | Cât costă, în medie, un click. |
| tiktok_ads_cpa | v3 | Cost pe conversie TikTok Ads | CPA | Cât costă, în medie, o conversie raportată de platformă. |

## Detalii

### google_ads_spend
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Costul Google Ads în perioadă, în moneda declarată la import; suma zilelor. Nu se însumează între monede.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### google_ads_impressions
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Afișările Google Ads în perioadă; suma zilelor.

### google_ads_clicks
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Clicks Google Ads în perioadă; suma zilelor. Tipul de click (click_type) trebuie să fie același în ambele perioade comparate.

### google_ads_conversions
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Conversiile raportate de Google Ads, pentru aceeași configurație de atribuire; suma zilelor. Se afișează separat de key events GA4 și nu se însumează între platforme.

### google_ads_cpc
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Cost / clicks pe totalurile perioadei (Google Ads), în moneda declarată; nu media ratelor zilnice.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### google_ads_cpa
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Cost / conversii pe totalurile perioadei (Google Ads), pentru aceeași acțiune și configurație de atribuire; în moneda declarată.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### meta_ads_spend
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Costul Meta Ads în perioadă, în moneda declarată la import; suma zilelor. Nu se însumează între monede.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### meta_ads_impressions
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Afișările Meta Ads în perioadă; suma zilelor.

### meta_ads_clicks
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Clicks Meta Ads în perioadă; suma zilelor. Tipul de click (click_type) trebuie să fie același în ambele perioade comparate.

### meta_ads_conversions
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Conversiile raportate de Meta Ads, pentru aceeași configurație de atribuire; suma zilelor. Se afișează separat de key events GA4 și nu se însumează între platforme.

### meta_ads_cpc
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Cost / clicks pe totalurile perioadei (Meta Ads), în moneda declarată; nu media ratelor zilnice.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### meta_ads_cpa
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Cost / conversii pe totalurile perioadei (Meta Ads), pentru aceeași acțiune și configurație de atribuire; în moneda declarată.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### tiktok_ads_spend
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Costul TikTok Ads în perioadă, în moneda declarată la import; suma zilelor. Nu se însumează între monede.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### tiktok_ads_impressions
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Afișările TikTok Ads în perioadă; suma zilelor.

### tiktok_ads_clicks
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Clicks TikTok Ads în perioadă; suma zilelor. Tipul de click (click_type) trebuie să fie același în ambele perioade comparate.

### tiktok_ads_conversions
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Conversiile raportate de TikTok Ads, pentru aceeași configurație de atribuire; suma zilelor. Se afișează separat de key events GA4 și nu se însumează între platforme.

### tiktok_ads_cpc
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Cost / clicks pe totalurile perioadei (TikTok Ads), în moneda declarată; nu media ratelor zilnice.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### tiktok_ads_cpa
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Cost / conversii pe totalurile perioadei (TikTok Ads), pentru aceeași acțiune și configurație de atribuire; în moneda declarată.

**Versiunea 2 (8 oct 2026):** `unit = currency`; moneda vine din lotul de import și apare în `currency` (ISO 4217) în răspuns. Versiunea 1 (`unit = count`, draft) rămâne ca istoric.

### mentions_count
_Observații: view-urile `paid_metric_observations` / `mentions_metric_observations`; vezi `docs/contracts/csv-*.md`._

Numărul de mențiuni distincte publicate în interval; importul nu schimbă data publicării.

**Versiunea 2 (24 nov. 2026, deciziile AE, migrația `20261124150000_mentions_count_romanian.sql`, `valid_from = 2026-11-24`).** Nu mai numără mențiunile clar în altă limbă decât româna, cu aceeași regulă ca feed-ul din Listening (`metrics.mention_other_language`: limba declarată de sursă, altfel `metrics.text_language_v1` pe text). Mențiunile cu limba nedeterminată (text prea scurt) și cele fără text (web, din Planable) rămân numărate: limba lor nu se poate stabili, iar regula 8 nu permite să le presupunem străine. Unitatea, agregarea, direcția și toleranța nu se schimbă. Calculul se aplică pe toate perioadele (ca la H-2), deci comparația cu o perioadă anterioară e pe aceeași bază; analizele publicate își păstrează instantaneul cu versiunea 1. **În matricea de Competiție**, din 24 nov. 2026 (deciziile AF), brandul are aceeași valoare ca aici, iar competitorii sunt numărați după aceeași regulă de limbă (`competitor_mentions.language_detected`). Între AE și AF, celula brandului număra toate limbile.

**Acoperire (11 nov. 2026, deciziile R).** De la prima colectare după această dată, numără și mențiunile pe care Planable le trimite fără link (cele de pe web), scrise cu o cheie construită. Formula nu s-a schimbat; valoarea crește mult la brandurile cu mențiuni web, iar comparația cu o perioadă dinainte reflectă și schimbarea de acoperire.

