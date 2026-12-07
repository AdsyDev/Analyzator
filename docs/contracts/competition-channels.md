# Competiție: locurile și share of voice pe canale

Contractul funcției `public.brand_competition_channels(p_brand_id uuid, p_start date, p_end date)` (decizia AS, migrația `20261203160000_competition_channels.sql`). Hrănește patru blocuri ale paginii Competiție: cardurile „Locul în…”, „Share of voice pe canale”, „Evoluția share of voice în AI” și „Setul de competitori”. Matricea comparativă, diferențele și reclamele au rămas pe funcțiile lor (`brand_competition`, `brand_competition_gaps`, `brand_competitor_ads`).

Nu adaugă tabele, surse sau conectori. Toate numerele vin din date deja colectate.

## Acces și parametri

- `SECURITY INVOKER`, `STABLE`, `search_path = ''`. Executabilă de `authenticated` și `service_role`; `public` și `anon` nu au drept de execuție.
- Fără sesiune sau fără acces la brand: eroare `42501`, cu același mesaj pentru brand străin și brand inexistent.
- `p_start` și `p_end` obligatorii, `p_end >= p_start`, cel mult 400 de zile; altfel `22023`.
- Toate citirile filtrează explicit `tenant_id` și `brand_id`, pe lângă RLS-ul tabelelor.

## Setul folosit

Setul de competitori în vigoare la `p_end`, pentru toată perioada (aceeași regulă ca în `brand_competition`). Fără set în vigoare: `{"has_set": false}`.

`set_changed_in_period` este `true` când setul în vigoare a început după `p_start`: pagina spune că toată perioada e comparată cu setul de acum.

## Răspuns

```
{
  has_set: true,
  set_version, effective_from, set_changed_in_period,
  entities: [{ id, name, kind: 'brand' | 'competitor', label, since }],
  channels: [{ key, status, reason, data_as_of, total, min_sample, cells: { <id>: { value, share_pct, included, reason } }, rank }],
  ai_trend: { collections: [date], series: [{ entity_id, values: [number | null] }] }
}
```

### `entities`

Brandul, apoi competitorii în ordinea din set, cu etichetele `C1`, `C2`… (aceleași ca în matrice). Pentru brand, `label` este numele lui.

`since` („În set din”): pentru un competitor, începutul celui mai lung șir neîntrerupt de versiuni ale setului, până la cea în vigoare, în care apare un competitor cu același nume (fără deosebire de majuscule și de spații la capete). Un competitor scos și readus are data readucerii. Pentru brand, data primei versiuni a setului.

### `channels`

Patru canale, mereu în ordinea `ai`, `search`, `conversations`, `social`.

| Câmp | Ce e |
|---|---|
| `status` | `ok`; `partial` (cota există, cu o rezervă spusă în `reason`); `unavailable` (canalul nu are cotă în perioadă). |
| `reason` | Motivul în română, fără nume de instrumente. `null` când `status` e `ok`. |
| `data_as_of` | Ultima zi cu date pe canal, unde se știe (azi doar la `ai`). |
| `total` | Suma valorilor entităților incluse; `null` unde canalul nu o are. |
| `cells[id].value` | Numărătoarea entității pe canal. `null` = lipsă, nu zero. |
| `cells[id].share_pct` | `value / total × 100`, prin `metrics.ratio`. |
| `cells[id].included` | `false` = entitatea nu intră în total; `reason` spune de ce. Nu are cotă zero. |
| `rank` | `{ position, of }`: locul brandului este 1 + numărul entităților cu valoare strict mai mare; `of` = câte entități au fost comparate. `null` când brandul nu are valoare. |

Rândul unui canal se adună la 100 doar între entitățile cu `included: true`.

| Canal | `value` | Cine intră | Locul |
|---|---|---|---|
| `ai` | Aparițiile în răspunsurile asistenților AI din perioadă, cel mult una pe răspuns și entitate (regula indicatorului `ai_sov`: fără răspunsurile cu eroare tehnică și fără rezumatele AI din căutare). Brandul după marcajul de brand propriu, competitorul după domeniul din set. | Entitățile cu domeniu în set. Un competitor fără domeniu are `included: false`, iar canalul e `partial`. Sub pragul `min_sample` al indicatorului `ai_sov` (50 de apariții), canalul e `partial`, cu „Eșantion mic”. | După numărul de apariții. |
| `search` | Volumul lunar de căutare al termenilor de brand ai entității (`brand_terms`, decizia BA): suma volumelor cuvintelor urmărite cu aceeași formă. Instantaneu curent, nu depinde de perioadă; setul e cel în vigoare la sfârșitul perioadei. Regula completă: `docs/contracts/brand-terms.md`. | Entitățile cu cel puțin un termen cu volum. Fără termenii brandului, fără volumul lor sau fără niciun competitor cu volum: `unavailable`, cu motivul. Cu un competitor fără volum: `partial`, iar acela are `included: false`. | După volum, între entitățile cu volum. |
| `conversations` | Celula `mentions_count` din `brand_competition` pe aceeași perioadă; `share_pct` este celula `mentions_sov`. Valorile, stările și motivele sunt cele din matrice, neschimbate. | Toate entitățile sau niciuna, ca în matrice. | După numărul de mențiuni. |
| `social` | Interacțiunile postărilor din perioadă: pentru brand, rândurile proprii din comparația profilurilor publice; pentru competitori, totalul din `private.competitor_social`. | Doar entitățile colectate pe toată perioada, și doar dacă brandul și cel puțin încă o entitate au date. Altfel `unavailable`; cu entități lăsate pe dinafară, `partial`. | După interacțiunile pe postare (rândul `social_interactions_per_post` din matrice), între entitățile care au această medie. Poate exista și când cota lipsește. |

Cu setul neschimbat în perioadă, `share_pct` al brandului pe `ai` este egal cu indicatorul `ai_sov` din registru pe aceeași perioadă (testul `46_competition_channels.test.sql`, A1), cât timp fiecare zi de colectare din perioadă are și brandul, și concurenții. `ai_sov` lasă pe dinafară zilele cu o singură parte (decizia AW); canalul numără toate aparițiile din perioadă. Colectorul pune de la decizia AW ambele părți în aceeași zi, deci diferența apare doar când o colectare a concurenților a eșuat.

### `ai_trend`

`collections`: zilele din perioadă în care s-au colectat răspunsuri, crescător. `series`: câte o serie pentru fiecare entitate cu domeniu, cu o valoare pe colectare, calculată ca pe canalul `ai`, dar numai din răspunsurile acelei zile. `null` = în acea zi nicio entitate nu a apărut în răspunsuri (nu zero). Fără colectări în perioadă, `collections` și fiecare `values` sunt liste goale.

## În interfață

`CompetitionProvider.channels(ctx)` întoarce `CompetitionChannels` (`apps/web/src/contracts/competition.ts`). Răspunsul se validează strict: canal sau stare necunoscută, celulă pentru o entitate din afara setului, loc mai mare decât numărul de entități ori o serie cu alt număr de valori decât colectările sunt erori de contract, nu lipsă de date. `min_sample` nu trece în interfață; pragul e deja în `status` și `reason`.

- Un canal cu `rank: null` nu primește card, iar unul `unavailable` nu primește rând în hartă. Pagina îl numește o singură dată în mesajul „Pentru perioada selectată nu avem date pentru …”: „Locul și share of voice în căutări”, „Locul în …” ori „Share of voice în …”, după ce lipsește. Motivul apare în tooltip doar pentru rolurile de agenție.
- Fără nicio colectare AI în perioadă, „Evoluția share of voice în AI” nu se desenează.
- Interfața nu calculează nimic: locul, cotele și datele vin de la server. Intensitatea celulelor din hartă e doar desen (cota raportată la cea mai mare cotă din hartă).
