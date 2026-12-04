# AI referrals, calitatea trackingului, buget și pacing

Trei RPC-uri din Etapa 3 (deciziile J din `docs/decisions.md`), migrația `20261111090000_stage3_ai_referrals_tracking_budget.sql`. Toate urmează regimul E8 din `docs/security-tests.md`: `SECURITY INVOKER`, verifică `private.has_brand_access` în corp, citesc prin RLS. Fără autentificare sau fără acces la brand: eroare `42501`.

## `brand_ai_referrals(p_brand_id, p_start, p_end)`

Sesiunile GA4 venite din asistenți AI, pe domeniu, din `web_daily`.

```json
{
  "connected": true,
  "sources": [{ "domain": "chatgpt.com", "sessions": 13, "key_events": 3, "conversion_rate": null }],
  "rules_version": "v1",
  "rules_effective_from": "2026-11-11",
  "data_as_of": "2026-10-05"
}
```

- `connected: false` când GA4 nu e conectat pe brand; atunci celelalte chei lipsesc.
- **Regulile de clasificare** stau în `metrics.ai_referral_rule_list()` (funcție pură, fără tabel) și se aplică prin `metrics.ai_referral_domain(source_medium)`. Sursa sesiunii e partea dinaintea „ / ” din `sessionSourceMedium`, cu litere mici. O regulă `domain` se potrivește cu domeniul exact sau cu un subdomeniu al lui; o regulă `source` cu textul exact (`utm_source` fără domeniu).
- **Versiunea 1** (în vigoare din 11 nov. 2026): `chatgpt.com` (și `chat.openai.com`), `perplexity.ai`, `gemini.google.com` (și `bard.google.com`), `copilot.microsoft.com`, `claude.ai`, `chat.deepseek.com`, `meta.ai`, `grok.com`, `chat.mistral.ai`, `you.com`, `poe.com`; surse fără domeniu: `chatgpt`, `perplexity`, `gemini`, `copilot`, `claude`.
- O schimbare a listei înseamnă o versiune nouă, cu altă dată de intrare în vigoare; cifrele perioadelor trecute se recalculează cu regulile curente.
- **Limite:** traficul din Google AI Overviews și AI Mode vine ca `google / organic` și nu poate fi deosebit. Traficul fără referrer intră la Direct. Se arată doar partea identificabilă.
- `key_events` e `null` când raportul de evenimente cheie (`web_key_events`) nu are date în perioadă, ca la canale (regula 8).
- `conversion_rate` e mereu `null`: „rata sesiunilor cu key event” nu are definiție în registru (G-1), iar evenimente / sesiuni nu e acea rată. Interfața ascunde coloana cât timp e goală.

## `brand_ai_referral_weeks(p_brand_id, p_start, p_end, p_top default 4)`

Aceleași sesiuni, pe săptămâni și pe sursă, pentru graficul „Vizite din asistenții AI” (decizia AN, migrația `20261203110000_traffic_engagement_rate_ai_weeks.sql`). Același regim E8.

```json
{
  "connected": true,
  "rules_version": "v1",
  "weeks": [{ "week_start": "2026-10-05", "week_end": "2026-10-11", "collected_days": 7 }],
  "series": [{ "domain": "chatgpt.com", "sessions": 13, "values": [13] }],
  "other": { "domains": 2, "sessions": 3, "values": [3] }
}
```

- Săptămâna începe luni; prima și ultima sunt tăiate la capetele perioadei. `collected_days` = câte zile ale săptămânii au trafic colectat.
- `series`: primele `p_top` surse după sesiunile perioadei (1–8, altfel `22023`), în ordine descrescătoare. `other`: restul surselor, adunate; `null` când nu există. Interfața cere `p_top = 3`.
- Fiecare șir `values` are câte o valoare pe săptămână: `null` pentru o săptămână fără nicio zi colectată, `0` pentru o săptămână colectată fără vizite din sursă (regula 8).
- Clasificarea și versiunea regulilor sunt cele din `brand_ai_referrals`; suma unei surse pe săptămâni este `sessions` al ei de acolo (verificat în `41_traffic_engagement_ai_weeks.test.sql`).

## `brand_traffic_devices(p_brand_id, p_start, p_end, p_device default null)`

Sesiunile perioadei pe dispozitive și treptele „De la vizită la acțiune” (decizia BD, migrația `20261204130000_traffic_devices_funnel.sql`). Același regim E8. Toate numerele vin din `web_device_daily` (raportul pe zi × categorie de dispozitiv, `docs/contracts/google.md`).

```json
{
  "connected": true,
  "complete": true,
  "coverage": { "traffic_days": 28, "missing_days": 0, "covered_from": "2026-10-29" },
  "device": null,
  "sessions": 200,
  "devices": [{ "device": "mobile", "sessions": 100, "share_pct": 50 }, { "device": "desktop", "sessions": 90, "share_pct": 45 }, { "device": "tablet", "sessions": 8, "share_pct": 4 }, { "device": "other", "sessions": 2, "share_pct": 1 }],
  "funnel": { "sessions": 200, "engaged_sessions": 110, "key_event_sessions": 34, "engaged_pct": 55, "key_event_pct": 17 },
  "data_as_of": "2026-11-30"
}
```

- **Acoperire.** Raportul pe dispozitive e mai nou decât restul traficului. `coverage.traffic_days` = zilele perioadei cu trafic colectat (`web_daily`); `missing_days` = câte dintre ele nu au rânduri pe dispozitive; `covered_from` = prima zi cu raport pe dispozitive a brandului (`null` dacă nu a fost colectat niciodată). Cu `missing_days` peste zero, `complete` e `false` și **nu se întoarce niciun număr** (`sessions: null`, `devices: []`, `funnel: null`): suma unei părți din perioadă nu s-ar potrivi cu cardurile paginii. Interfața nu desenează blocurile și spune motivul.
- `devices`: grupele `mobile`, `desktop`, `tablet`, `other` (orice altă categorie raportată de sursă), doar cele cu rânduri în perioadă, în ordinea sesiunilor. `share_pct` = 100 × sesiunile grupei / `sessions`. Grupele se adună la `sessions`.
- `funnel`: `sessions`, `engaged_sessions`, `key_event_sessions` (sesiuni cu cel puțin un eveniment cheie, `metrics.key_event_sessions`), `engaged_pct` și `key_event_pct` (ambele din `sessions`, nu una din cealaltă). Fără filtru, `funnel.sessions` = `sessions`.
- **O treaptă la care lipsește valoarea unui singur rând din perioadă e `null`**, nu suma rândurilor rămase (regula 8). De exemplu, o zi în care rata a venit rotunjită lasă `key_event_sessions` fără valoare pe toată perioada.
- `p_device` (`mobile`, `desktop`, `tablet`; altceva: `22023`) filtrează **doar treptele**; `devices` și `sessions` rămân pe toate dispozitivele. Răspunsul repetă filtrul în `device`. Fără rânduri pe dispozitivul ales, treptele sunt toate `null`.
- Perioadă fără nicio zi de trafic: `complete: true`, `sessions: null`, `devices: []`, trepte `null`.
- Nicio metrică nouă în registru: sesiunile și sesiunile cu implicare sunt cele din registru, pe altă împărțire; „sesiuni cu eveniment cheie” are formula în `metrics.key_event_sessions` (BD-6, de confirmat).
- Teste: `54_traffic_devices_funnel.test.sql`.

## `brand_tracking_quality(p_brand_id, p_start, p_end)`

Verificări ale măsurării GA4, calculate la cerere din datele deja colectate.

```json
{
  "connected": true,
  "checked_at": "2026-10-06T05:00:00+00:00",
  "checks": [
    { "id": "key_events", "status": "ok", "event_names": 1 },
    { "id": "daily_coverage", "status": "warning", "covered_days": 4, "expected_days": 5 },
    { "id": "reconciliation", "status": "warning", "difference_pct": -1.7, "tolerance_pct": 1, "period_start": "2026-09-28", "period_end": "2026-10-04" },
    { "id": "unassigned", "status": "ok", "share_pct": 3.1, "threshold_pct": 10 },
    { "id": "landing_not_set", "status": "ok", "share_pct": 3.1, "threshold_pct": 10 }
  ]
}
```

- `checked_at` e momentul ultimei colectări GA4 a brandului, nu ora cererii. Fără nicio colectare: `checked_at: null` și `checks: []`.
- Stări: `ok`, `warning`, `problem`, `unknown`. Textele în română se aleg în interfață; starea și pragurile vin de aici.

| `id` | Ce verifică | Stare |
|---|---|---|
| `key_events` | Evenimente cheie distincte cu valoare peste zero în perioadă | `ok` dacă există; altfel `warning` |
| `daily_coverage` | Zile cu sesiuni din zilele deja colectate (până la ultima zi cu date, nu până la sfârșitul perioadei) | `ok` toate; `warning` unele lipsă; `problem` niciuna; `unknown` perioadă necolectată |
| `reconciliation` | Cea mai recentă reconciliere a sesiunilor (`source_reconciliations`) care atinge perioada | `ok` la `match` / `within_tolerance`; `warning` la `mismatch`; altfel `unknown` |
| `unassigned` | Cota sesiunilor cu grupul de canale `Unassigned` | `warning` de la prag; `unknown` fără sesiuni |
| `landing_not_set` | Cota sesiunilor cu landing page `(not set)` | `warning` de la prag; `unknown` fără sesiuni |

Pragurile stau în `metrics.tracking_thresholds()` (10 % pentru ambele cote) și sunt provizorii (J-3). O zi fără sesiuni nu e dovada unei probleme: un site mic poate să nu aibă trafic în ziua respectivă.

## `paid_budgets` și `brand_paid_budget(p_brand_id, p_day)`

`paid_budgets`: bugetul de paid media aprobat pe un interval (`plan_from`, `plan_to`, cel mult 400 de zile), pentru toate platformele brandului: `amount` (> 0), `currency` (trei litere), `note` (opțional), `created_by`.

- **Citire:** oricine are acces la brand, inclusiv clientul.
- **Scriere:** `agency_admin`, `strategist` și `account` cu acces la brand; `created_by` trebuie să fie utilizatorul curent. Rândurile nu se modifică (fără `UPDATE`): un plan greșit se șterge și se introduce din nou. Inserarea și ștergerea se auditează în `audit_events`.
- La suprapunere, pentru o zi e în vigoare planul introdus cel mai recent.

`brand_paid_budget` întoarce planul în vigoare în ziua cerută (interfața trimite sfârșitul perioadei alese):

```json
{
  "plan": {
    "id": "…", "plan_from": "2026-10-01", "plan_to": "2026-10-31",
    "approved_budget": 1000, "currency": "RON", "plan_note": "plan lunar",
    "spent": 70, "currency_mismatch": false, "data_as_of": "2026-10-07",
    "elapsed_days": 7, "planned_days": 31, "spend_pct": 7, "time_pct": 22.58
  }
}
```

- `plan: null` când nicio zi a vreunui plan nu acoperă ziua cerută. Lipsa unui buget nu e buget zero.
- `spent`: suma costului din `paid_daily` (rândurile fără defalcare, ca în `brand_paid`) între începutul planului și sfârșitul lui.
- `data_as_of`: ultima zi cu cost din plan. `elapsed_days` se numără până la ea, ca cele două procente să se refere la aceeași zi.
- `currency_mismatch: true` când costul e în altă monedă decât planul sau în mai multe monede: `spent` și `spend_pct` sunt `null`. Monedele nu se convertesc.
- `spend_pct` = 100 × cost / buget; `time_pct` = 100 × zile trecute / zile planificate, ambele prin `metrics.ratio`. Sunt repere liniare, fără verdict.

## `brand_paid_breakdown(p_brand_id, p_start, p_end, p_platform default null, p_limit default 200)`

Decizia AR, migrația `20261203150000_paid_breakdown.sql`. `SECURITY INVOKER`, cu accesul la brand verificat în corp și filtru explicit pe `tenant_id` și `brand_id`. Aceleași rânduri ca `brand_paid`: fără defalcare, din platformele cu colectare, cu filtrul de platformă.

```json
{
  "connected": true, "currency": "RON", "mixed_currency": false, "total_spend": 200, "total_campaigns": 3,
  "platforms": [{ "platform": "meta_ads", "currency": "RON", "spend": 150, "share_pct": 75, "campaigns": 2 }],
  "campaigns": [{ "platform": "meta_ads", "account": "Cont", "campaign_id": "m1", "campaign": "Toamna", "currency": "RON", "days": 3,
                  "spend": 100, "impressions": 4000, "clicks": 50, "ctr": 1.25, "cpc": 2, "share_pct": 50 }]
}
```

- `{"connected": false}` când nicio platformă cerută nu are colectare.
- `share_pct` = 100 × costul platformei sau al campaniei / `total_spend`, prin `metrics.ratio`. `ctr` și `cpc` se calculează din totalurile campaniei.
- Cu mai multe monede în perioadă: `mixed_currency: true`, `currency`, `total_spend` și toate `share_pct` sunt `null`. Platforma cu o singură monedă își păstrează `spend` și `currency`; cea cu mai multe le are `null`. Monedele nu se convertesc.
- `spend: null` înseamnă că sursa nu a trimis niciun cost pentru rândurile respective; nu e zero.
- `campaign` și `account` sunt numele din cea mai recentă zi a perioadei. `days` = zile din perioadă cu rânduri pentru campanie.
- Campaniile vin în ordinea costului, cel mult `p_limit` (1–500); `total_campaigns` e numărul real din perioadă.
- Obiectivul campaniei nu e în datele colectate și nu apare în răspuns.
