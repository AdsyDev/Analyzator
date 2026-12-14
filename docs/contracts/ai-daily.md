# Totaluri zilnice ale răspunsurilor AI

Contractul pentru tabelele `ai_answer_daily`, `ai_cited_domain_daily`, `ai_daily_pending`, funcția `refresh_ai_daily` și vederile `ai_answer_daily_current`, `ai_cited_domain_daily_current` (decizia BM, migrația `20261207120000_ai_daily_totals.sql`). Hrănesc pagina „Vizibilitate în AI”: cardurile și tendințele lor, platformele, evoluția, sursele citate și tipurile de domenii.

Nu adaugă surse, conectori sau metrici. Totalurile sunt numărători ale rândurilor din `ai_answers` și `ai_citations`, pregătite o dată pe zi schimbată, în loc să fie refăcute la fiecare cerere.

## Regula de bază

**Ce citește pagina este mereu rezultatul rândurilor brute.** O zi are fie totaluri pregătite, fie un marcaj în `ai_daily_pending`; pentru zilele marcate, vederile `*_current` numără direct din rândurile brute. O pregătire întârziată sau eșuată face pagina mai lentă pentru acele zile, nu greșită. Nu există valori estimate și nu există valori vechi afișate ca actuale (regulile 1 și 8).

Numărătoarea are o singură definiție: `private.ai_answer_daily_live` și `private.ai_cited_domain_daily_live`. Aceleași funcții umplu tabelele și răspund pentru zilele marcate.

## Tabelele

Toate au `tenant_id`, `brand_id` și FK compus spre `brands (tenant_id, id)`. Ziua este `crawl_at` (ziua colectării, ca în `ai_answers`).

### `ai_answer_daily`

Cheie: `(tenant_id, brand_id, crawl_at, engine, surface, group_id)`.

| Coloană | Tip | Ce numără |
|---|---|---|
| `engine`, `surface` | `text` | platforma și suprafața răspunsului, ca în `ai_answers` |
| `group_id` | `text` | `ai_answers.attributed_group_id`; numele grupului se citește la cerere din `keyword_groups`, deci o redenumire nu cere pregătire nouă |
| `total` | `integer` | toate răspunsurile, inclusiv erorile tehnice |
| `valid` | `integer` | răspunsuri în orice stare în afară de eroare tehnică |
| `present` | `integer` | răspunsuri valide cu brandul menționat |
| `owned_citation` | `integer` | răspunsuri valide cu cel puțin o citare a site-ului propriu |
| `refreshed_at` | `timestamptz` | când a fost pregătit rândul |

`0 ≤ present ≤ valid ≤ total`, `owned_citation ≤ valid`, `total > 0`. O combinație fără niciun răspuns nu are rând: lipsa nu se scrie ca zero.

### `ai_cited_domain_daily`

Cheie: `(tenant_id, brand_id, crawl_at, engine, group_id, domain)`.

| Coloană | Tip | Ce numără |
|---|---|---|
| `domain` | `text` | `metrics.citation_domain(url)`: gazda, cu litere mici, fără `www.`. O adresă fără gazdă nu intră |
| `answers` | `integer` | răspunsuri valide care citează domeniul; un răspuns cu mai multe citări ale aceluiași domeniu se numără o dată |
| `citations` | `integer` | citările domeniului în acele răspunsuri |
| `owned` | `boolean` | sursa a marcat cel puțin o citare ca site al brandului |
| `refreshed_at` | `timestamptz` | când a fost pregătit rândul |

Tipul domeniului (`own`, `competitor`, `retailer` ...) nu se pregătește: se stabilește la cerere, din `domain_types` și din setul de competitori în vigoare (`docs/contracts/ai-cited-sources.md`), ca o reclasificare să se vadă imediat.

### `ai_daily_pending`

Cheie: `(tenant_id, brand_id, crawl_at)`; `marked_at` e momentul ultimei marcări. Un rând înseamnă: rândurile brute ale acestei zile s-au schimbat de la ultima pregătire.

Marcajul îl pun triggere pe `ai_answers` și `ai_citations` (INSERT, UPDATE, DELETE, la nivel de instrucțiune), în aceeași tranzacție cu scrierea:

- INSERT și DELETE marchează ziua rândurilor;
- UPDATE marchează doar dacă se schimbă o coloană care intră în numărători (la răspunsuri: client, brand, zi, platformă, suprafață, dispozitiv, cuvânt cheie, stare, grup; la citări: client, brand, zi, platformă, dispozitiv, cuvânt cheie, adresă, site propriu). O reimportare identică nu marchează nimic;
- la mutarea unui rând în altă zi se marchează ambele zile.

## `refresh_ai_daily(p_tenant_id uuid, p_brand_id uuid, p_max_days integer default 14) returns jsonb`

Pregătește zilele marcate ale unui brand. **Doar `service_role`**; o chema workerul SEOmonitor după colectarea fiecărui site; de la decizia CF o va chema colectorul SE Visible.

- `p_max_days` între 1 și 5000; brandul trebuie să aparțină clientului. Altfel eroare `22023`.
- Ia cel mult `p_max_days` zile marcate, cele mai noi întâi, și le blochează; pentru fiecare înlocuiește rândurile din ambele tabele cu numărătoarea din rândurile brute, apoi șterge marcajul. Totul într-o singură tranzacție: o zi nu rămâne niciodată fără totaluri și fără marcaj.
- Răspuns: `{"refreshed": n, "remaining": m}`, unde `m` sunt zilele încă marcate ale brandului.
- Este idempotentă: chemată fără zile marcate, întoarce `{"refreshed": 0, "remaining": 0}`.

Workerul (până la decizia CF, `refreshAiDaily` din colectorul SEOmonitor, scos din repo) cere câte 7 zile pe apel până când `remaining` e 0. La limita de timp a bazei înjumătățește pasul, până la o zi. Dacă pregătirea nu se termină, rularea e „Parțial”, cu eroarea `ai_daily_not_refreshed`; răspunsurile colectate rămân scrise, iar rularea următoare reia zilele rămase.

## Vederile `*_current`

`ai_answer_daily_current` și `ai_cited_domain_daily_current` au coloanele tabelelor (fără `refreshed_at`) și sunt `security_invoker`: și totalurile, și rândurile brute se citesc prin RLS-ul utilizatorului. Cititorii folosesc doar vederile, niciodată tabelele direct.

## Cine citește din totaluri

| Cititor | Ce dă paginii |
|---|---|
| `ai_metric_observations` (ramurile `ai_mention_rate`, `ai_overviews_mention_rate`, `ai_citation_rate`, `ai_valid_coverage`) | cardurile și tendințele lor |
| `brand_ai_engines`, `brand_ai_trends` (prin `private.ai_scope_daily`) | platformele și evoluția |
| `private.ai_cited_domains`, `brand_ai_cited_sources`, `brand_ai_domain_types` | sursele citate și tipurile de domenii |
| `brand_competition` (decizia BP) | rândurile de AI ale brandului din matricea paginii Concurență și lista domeniilor citate din care se aleg cele ale competitorilor |

Semnăturile, câmpurile și valorile sunt cele dinainte de BM. Share of voice (`ai_sov`) citește `ai_brand_observations`, ca în decizia BL.

Citesc în continuare rândurile brute: `brand_ai_answers` (lista) și `brand_ai_topic_matrix` (numără pe cuvânt cheie). Pagina Concurență numără citările competitorilor tot din rândurile brute, cu propria potrivire a domeniilor, dar ajunge la ele prin coloana `ai_citations.domain` (mai jos).

## Coloana `ai_citations.domain` (decizia BP)

Coloană generată, stocată: `metrics.citation_domain(url)`. O calculează baza la fiecare scriere; nu se trimite la inserare și nu poate fi modificată (eroare `428C9`). Indexul `ai_citations_brand_domain_idx (tenant_id, brand_id, domain, crawl_at)` servește căutarea citărilor unui domeniu, inclusiv pentru utilizatorii autentificați, sub RLS.

`metrics.citation_domain` nu se schimbă fără o migrație care recalculează coloana și marchează toate zilele în `ai_daily_pending`: și coloana, și `ai_cited_domain_daily` păstrează rezultatul ei.

## Drepturi

| Obiect | `authenticated` | `service_role` | `anon` |
|---|---|---|---|
| cele trei tabele | citire, doar brandurile accesibile (`accessible_brand_ids()`); scriere interzisă prin politici | tot | nimic |
| vederile `*_current` | citire | citire | nimic |
| `refresh_ai_daily` | nu | da | nu |

## Teste

`supabase/tests/database/59_ai_daily_totals.test.sql`: marcarea (BM1, BM4), pregătirea și refuzul altui client (BM2), pagina identică din totaluri și din rânduri brute (BM3), izolarea (BM5), structura (BM6). Testele workerului (pașii, înjumătățirea la limita de timp, eroarea `ai_daily_not_refreshed`) au plecat odată cu colectorul SEOmonitor (decizia CF) și revin cu colectorul SE Visible. `supabase/tests/database/60_competition_ai_speed.test.sql`: matricea paginii Concurență din totaluri și prin `ai_citations.domain`, egală cu regula veche de potrivire pe cazurile-limită (BP1–BP3), lista de diferențe (BP4), indexul folosit sub RLS (BP5), izolarea (BP6), structura (BP7).

## Verificare manuală

```sql
-- Zile încă nepregătite, pe brand.
select tenant_id, brand_id, count(*) as zile, min(marked_at) as cea_mai_veche
from ai_daily_pending group by 1, 2;

-- Pregătire manuală pentru un brand (service role).
select refresh_ai_daily('<tenant_id>', '<brand_id>', 30);
```
