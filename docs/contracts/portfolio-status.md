# Portofoliu și Analize și acțiuni: starea brandului și numărătorile

Contractul funcțiilor `public.brand_portfolio_status` și `public.brand_insights_summary` (decizia AT, migrația `20261203170000_portfolio_insights_summary.sql`). Prima hrănește coloana „Stare”, cardurile „Branduri cu scădere” și „Acțiuni deschise” și tabelul „Acțiuni deschise pe branduri” din Portofoliu. A doua hrănește cele patru carduri din Analize și acțiuni.

Nu adaugă tabele, surse sau conectori și nu schimbă nicio permisiune existentă.

## Acces

- `SECURITY INVOKER`, `STABLE`, `search_path = ''`. Executabile de `authenticated` și `service_role`; `public` și `anon` nu au drept de execuție.
- Fără sesiune sau fără acces la brand: eroare `42501`, cu același mesaj pentru brand străin și brand inexistent.
- Ambele primesc un singur brand. Portofoliul le cheamă o dată pe brand, cu drepturile cititorului: nicio funcție nu citește mai multe branduri deodată.
- Toate citirile filtrează explicit `tenant_id` și `brand_id`, pe lângă RLS-ul tabelelor. Ce acțiuni vede fiecare rol rămâne hotărât de RLS: clientul nu vede (și nu numără) acțiunile doar propuse și nici analizele nepublicate.

## Cele două reguli (schema `metrics`, funcții pure)

`metrics.action_state(status)`: starea afișată a unei acțiuni.

| Starea acțiunii | Starea afișată |
|---|---|
| `proposed`, `agreed` | `open` (deschisă) |
| `in_progress` | `in_progress` (în lucru) |
| `done`, `measured` | `closed` (încheiată) |
| `cancelled`, orice altceva | `NULL` (nu se numără) |

`metrics.portfolio_trend(up, down, compared)`: starea unui brand în Portofoliu.

| Condiție, în ordine | Stare |
|---|---|
| niciun indicator comparabil (`compared = 0`) | `NULL` |
| cel puțin doi indicatori în scădere | `watch` (de urmărit) |
| cel puțin trei indicatori în creștere | `growing` (în creștere) |
| altfel | `stable` (stabil) |

Scăderea are întâietate: un brand cu doi indicatori în scădere e „de urmărit” oricâți alții au urcat.

## `brand_portfolio_status(p_brand_id, p_start, p_end, p_kind default 'custom', p_metric_keys, p_limit default 20)`

Parametri: perioadă de cel mult 400 de zile (`22023` „Perioadă invalidă”); `p_kind` în `custom`, `mtd`, `yoy`, ca la `brand_metrics`; între 1 și 8 indicatori distincți, toți din registru (`22023` „Între 1 și 8 indicatori distincți”, „Indicator necunoscut”); `p_limit` între 1 și 100 (`22023` „Limită invalidă”).

Variațiile vin din `brand_metrics`, chemat cu aceiași parametri, deci sunt exact cele de pe rândul brandului din tabel. Un indicator intră în numărătoare (`compared`) când are valoare și variație absolută și direcția lui din registru nu e `neutral`. „În creștere” ține cont de direcție: la un indicator la care mai puțin e mai bine (poziția medie, costul pe clic), o valoare mai mică e creștere. O variație de zero rămâne comparată, fără să urce sau să scadă.

```
{
  as_of,                  -- ziua de azi, în ora României
  metric_keys,            -- indicatorii pe care s-a făcut starea
  status,                 -- 'growing' | 'watch' | 'stable' | null
  up, down, compared,     -- numărători, întregi
  open_actions: { value, open, in_progress, overdue },
  actions: [ { id, title, due_date, state, overdue } ]
}
```

- `status` este `null` exact când `compared` este 0. Lipsa comparației nu înseamnă „stabil”.
- `open_actions` numără acțiunile deschise sau în lucru din analizele **publicate** ale brandului. `value = open + in_progress`. `overdue` = termen înainte de ziua de azi din România. Numărătoarea e întreagă chiar când lista e tăiată de `p_limit`.
- `actions`: în ordinea termenului, cele fără termen la urmă; `state` este `open` sau `in_progress`.
- Fără nicio acțiune, numărătorile sunt 0 și lista e goală: zero, nu lipsă.

## `brand_insights_summary(p_brand_id, p_window_days default 90)`

`p_window_days` între 1 și 366 (`22023` „Fereastră invalidă”). Fereastra se termină azi (ora României) și are `p_window_days` zile, cu ziua de azi.

```
{
  as_of,
  window: { days, from, to },
  published,              -- analize cu status 'published', publicate în fereastră
  actions: { open, in_progress, closed, overdue }
}
```

- `published`: o analiză înlocuită de o versiune nouă nu se numără a doua oară (are alt status).
- `open` și `in_progress`: starea de acum, fără fereastră. `closed`: acțiunile finalizate sau măsurate cu `implemented_at` în fereastră. `overdue`: dintre cele deschise sau în lucru, cele cu termenul depășit.
- Numărătorile nu depind de perioada aleasă în pagină.

## Interfața

- Răspunsurile sunt validate strict (`apps/web/src/data/supabase/parsePortfolio.ts`): orice abatere e eroare cu „Reîncearcă”, nu lipsă. Starea unui brand calculată pe alți indicatori decât cei ceruți e respinsă.
- Portofoliul nu calculează nimic din valorile indicatorilor. Cardurile lui sunt numărători peste rândurile paginii: câte branduri sunt, câte au starea `watch`, câte acțiuni are fiecare. Un brand care nu a putut fi citit nu e numărat ca zero: cardul devine „Parțial” și spune câte branduri lipsesc.
- „Rata medie de mențiune în AI” din machetă nu există: o medie între branduri e o formulă și ar cere o funcție care citește mai multe branduri (vezi decizia AT-2).

## Teste

`supabase/tests/database/47_portfolio_insights_summary.test.sql` (regulile, starea din variații, direcția din registru, accesul pe roluri și pe tenant, parametrii, acțiunile, numărătorile); `apps/web/src/data/supabase/parsePortfolio.test.ts`; `apps/web/src/data/fixtures/portfolio.test.ts`; testele paginilor.
