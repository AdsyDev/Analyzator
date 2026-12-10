# Alerta la scăderi bruște

Decizia BZ (migrația `20261210090000_change_driver_drop_alerts.sql`). Echipa agenției primește un e-mail când un indicator principal al unui brand scade abrupt de la o săptămână la alta. Clientul nu primește nimic.

Părți: funcția SQL `public.metric_drop_candidates` (regula), workerul `connectors/orchestrator/drop-alerts.ts` (textul și coada), scriptul `scripts/send-drop-alerts.ts` și fluxul `.github/workflows/drop-alerts-daily.yml` (rularea zilnică).

## Regula

`public.metric_drop_candidates(p_threshold_percent numeric default 30, p_week_start date default null, p_min_base numeric default 100) returns jsonb`

- **Săptămâna:** luni–duminică, în Europe/Bucharest. Fără `p_week_start` se ia ultima săptămână încheiată; comparația e săptămâna de dinainte. `p_week_start` trebuie să fie o zi de luni a unei săptămâni încheiate, altfel `22023`.
- **Indicatorii:** metricile din registru de pe „Imagine de ansamblu” la care o scădere e nefavorabilă: `ga4_sessions`, `gsc_clicks`, `gsc_ctr`, `seomonitor_visibility_latest`, `seomonitor_keywords_top10`, `ai_sov`, `ai_mention_rate`. Lista e în funcție; la schimbarea cardurilor din „Imagine de ansamblu” se actualizează și aici. Poziționările se citesc pe desktop, ca pe ecran.
- **Calculul:** același ca pe ecrane (`private.compute_metric_snapshot_for` → `metrics.compute`), deci aceeași valoare, aceeași comparație și aceeași variație relativă.
- **Doar pe date complete:** intră numai valorile cu status `ok` și cu o comparație completă (fără avertismentele `comparison_partial`, `comparison_unavailable`, `comparison_matched`). O colectare lipsă nu trebuie să arate ca o scădere; când sursa aduce zilele lipsă, rularea din ziua următoare prinde săptămâna.
- **Pragul:** `relative_change ≤ −p_threshold_percent`. Implicit 30 %.
- **Baza minimă:** la numărători (`aggregation = sum`: sesiuni, clickuri), săptămâna de referință trebuie să aibă cel puțin `p_min_base` (implicit 100). O scădere de la 6 la 3 nu e un semnal.
- **Branduri:** doar cele active, ale clienților activi.

Răspuns: `{ threshold_percent, min_base, period, candidates: [...] }`. Fiecare candidat are `tenant_id`, `brand_id`, `brand_name`, `metric_key`, `metric_name`, `source`, `unit`, `value`, `comparison_value`, `relative_change`, `period`, `comparison_period` și `driver` (forma din `change-driver.md`, sau `null`).

### Acces

`SECURITY INVOKER`, executabilă **doar de `service_role`** (workerul); `authenticated` și `anon` primesc `42501`. Fără utilizator nu există „conexiunea văzută de cititor”, deci funcția o declară activă și lasă filtrul pe statusul `ok`. Fiecare calcul primește explicit clientul și brandul rândului din `brands` (regula 3).

## Coada

Alertele intră în `ops_notifications`, coada alertelor de refresh (`docs/contracts/refresh.md`), cu tipul `metric_drop`:

| Coloană | La `metric_drop` | La `refresh_failed` / `refresh_partial` |
|---|---|---|
| `sync_run_id` | `null` | obligatoriu |
| `brand_id` | obligatoriu | opțional |
| `metric_key`, `period_start` | obligatorii (metrica și lunea săptămânii) | `null` |
| `source` | sursa principală a metricii, ca identificator intern | sursa rulării |

- O alertă per brand, metrică și săptămână (index unic `ops_notifications_metric_drop_key`). Workerul nu rescrie o alertă existentă, nici pe una deja trimisă; două rulări simultane sunt oprite de index.
- Înainte de scriere, workerul verifică în `brands` că brandul candidatului aparține clientului primit, iar după scriere că rândul întors poartă același client și brand.
- Trimiterea, reîncercările și stările sunt cele ale cozii: fără `RESEND_API_KEY` sau fără expeditor (`OPS_FROM_EMAIL`, altfel `PV_FROM_EMAIL`) nimic nu pleacă și alertele rămân `pending`; fără contacte active în `alert_contacts` rămân `pending` cu `last_error = no_contacts`.
- Destinatarii sunt `alert_contacts` ale clientului brandului: liste interne ale agenției, gestionate de `agency_admin`. Coada e vizibilă doar pentru `agency_admin`.

## Textul

```
[Analyzator] Scădere bruscă: Sesiuni, Proenzi, cu 79,3 % mai puțin

Indicatorul „Sesiuni” al brandului Proenzi a scăzut cu 79,3 % față de săptămâna dinainte.

Săptămâna 30.11.2026 - 06.12.2026: 1.361
Săptămâna 23.11.2026 - 29.11.2026: 6.574
Cea mai mare scădere: canalul Paid Search, de la 4.900 la 380 (cu 92,2 % mai puțin).

Este un semnal automat, calculat pe date complete în ambele săptămâni. Cauza nu e verificată: poate fi o campanie oprită, o schimbare de măsurare sau o scădere reală.
Pragul alertei: 30 %.
Brandul în aplicație: <APP_BASE_URL>/brands/<id>
```

(Cifrele din exemplu sunt ilustrative.) Indicatorul poartă numele din registru, fără numele instrumentului de colectare. Rândul „Cea mai mare scădere” apare doar la metricile cu defalcare. Textul e doar formatare: cifrele și variațiile sunt cele primite de la server.

## Rularea

- Zilnic la 06:30 UTC (08:30 ora României iarna, 09:30 vara), după colectările de dimineață; manual oricând (`workflow_dispatch`) sau local cu `npm run send:drop-alerts`.
- **Pragul se schimbă dintr-un singur loc:** variabila GitHub `DROP_ALERT_THRESHOLD_PERCENT` (un număr între 1 și 100). Fără ea, 30. O valoare greșită oprește rularea cu eroare, nu devine prag implicit.
- **Oprire:** variabila GitHub `DROP_ALERTS_ENABLED = false`.
- Aceeași rulare trimite tot ce e `pending` în coadă, deci și alertele de refresh rămase netrimise.
- Jurnalul rulării conține doar numere (candidați, alerte noi, alerte existente, trimise), fără nume de brand sau valori.
