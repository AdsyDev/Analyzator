# De unde vine o schimbare

Contractul funcției `public.brand_metric_change_driver(p_brand_id uuid, p_metric_key text, p_start date, p_end date, p_cmp_start date, p_cmp_end date) returns jsonb` (decizia BZ, migrația `20261210090000_change_driver_drop_alerts.sql`). Hrănește rândul „Din care” al semnalului „Risc” din „Imagine de ansamblu” și rândul „Cea mai mare scădere” din alerta la scăderi bruște (`docs/contracts/drop-alerts.md`).

Răspunde la o singură întrebare: dintre segmentele unei metrici, care a contribuit cel mai mult la variația ei între două perioade. Calculul e în SQL (`private.metric_change_driver`); interfața doar formatează (regula 4).

## Acces

Același regim ca `brand_metrics` (E8 din `docs/security-tests.md`).

- `SECURITY INVOKER`, `STABLE`, `search_path = ''`. Executabilă de `authenticated` și `service_role`; `public` și `anon` nu au drept de execuție.
- Fără sesiune sau fără acces la brand: eroare `42501`, „Nu ai acces la acest spațiu de brand”, același mesaj pentru brand străin și brand inexistent.
- Toți cei cu acces la brand o pot chema, inclusiv `client_viewer`: răspunsul conține doar numele unui canal de trafic și cifrele lui, date pe care clientul le vede deja în „Trafic și conversii”.
- Citirile filtrează explicit `tenant_id` și `brand_id`, pe lângă RLS.

## Cerere

| Parametru | Ce este |
|---|---|
| `p_metric_key` | Cheia din registru. O cheie necunoscută: eroare `22023`. |
| `p_start`, `p_end` | Perioada metricii (`evidence_query.period`). |
| `p_cmp_start`, `p_cmp_end` | Perioada de comparație folosită efectiv de metrică (`evidence_query.comparison_period`, vezi „Zile lipsă la sfârșitul perioadei” în `metric-response.md`). Vine de la apelant, ca segmentul să explice exact variația afișată. |

Perioade lipsă, inversate sau mai lungi de 400 de zile: eroare `22023`.

## Răspuns

```json
{
  "metric_key": "ga4_sessions",
  "period": { "start": "2026-11-08", "end": "2026-12-05" },
  "comparison_period": { "start": "2026-10-11", "end": "2026-11-07" },
  "driver": {
    "dimension": "channel",
    "label": "Paid Search",
    "value": 380,
    "comparison_value": 4900,
    "absolute_change": -4520,
    "relative_change": -92.24
  }
}
```

| Câmp | Semnificație |
|---|---|
| `driver` | Segmentul ales sau `null`. |
| `driver.dimension` | După ce e împărțită metrica. Azi doar `channel` (grupul de canale al traficului). |
| `driver.label` | Numele segmentului, cum vine de la sursă („Paid Search”, „Organic Search”); un nume gol devine „(neatribuit)”. |
| `driver.value`, `driver.comparison_value` | Valoarea segmentului în cele două perioade. |
| `driver.absolute_change`, `driver.relative_change` | `metrics.change` pe cele două valori. `relative_change` e `null` pe bază zero (segment nou). |

## Reguli

- **Metrici cu defalcare:** `ga4_sessions` și `ga4_engaged_sessions`, pe canal, din aceleași rânduri `web_daily` din care se calculează metrica; segmentele se adună exact la total. Pentru orice altă metrică din registru, `driver` e `null` (nu eroare).
- **Alegerea:** segmentul cu cea mai mare schimbare absolută în sensul schimbării totalului. La o scădere a totalului, canalul care a pierdut cel mai mult; la o creștere, cel care a câștigat cel mai mult. La egalitate, primul în ordine alfabetică.
- **`driver` e `null`** când totalul nu s-a schimbat, când una dintre perioade nu are niciun rând (nu există total, deci nici explicație) sau când niciun segment nu s-a mișcat în sensul totalului.
- **Zero și lipsă (regula 8):** un canal fără rânduri într-o perioadă care are date înseamnă zero sesiuni raportate de sursă pe acel canal, fiindcă sursa nu trimite rânduri cu zero. O perioadă fără niciun rând nu e zero: nu are total.
- Segmentul ales poate avea o schimbare mai mare decât totalul (alte canale au compensat). De aceea răspunsul nu poartă o „pondere din schimbare”.

## În interfață

`apps/web/src/screens/overview/ChangesSection.tsx`: sub „Mărime”, cardul „Risc” arată „Din care” cu `Paid Search: 4.900 → 380 (−92,2 %)`. Pe bază zero arată schimbarea absolută. Fără `driver`, rândul lipsește; la eroare spune „Defalcarea pe canale nu a putut fi încărcată.” Cererea pleacă o singură dată, doar când există un semnal „Risc”.
