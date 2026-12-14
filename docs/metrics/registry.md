# Registrul de metrici (ANZ07)

Sursa umană a tabelului `public.metric_definitions`. Valorile se schimbă **doar prin migrație**, ca versiune nouă. Orice schimbare actualizează în același commit acest document, `docs/contracts/metric-response.md` dacă e cazul, și testele. Un test (`analytics/contracts/registry-docs.test.ts`) verifică faptul că cheile și versiunile de aici sunt aceleași cu cele din migrații.

Calculul: `metrics.compute` (SQL). Contractul răspunsului: `docs/contracts/metric-response.md`. Regulile: spec cap. 2, 9 și 11.

## Tipuri de agregare

| Agregare | Calcul | Reguli |
|---|---|---|
| `sum` | Suma pe zile distincte | Aceeași zi de două ori → `unavailable` (`duplicate_observations`). Zero doar cu toate zilele confirmate. |
| `ratio` | `multiplier × Σnumărător / Σnumitor` | Niciodată media ratelor. Numitor 0 → null, `cannot_compute`. |
| `weighted_mean` | `Σ(valoare × pondere) / Σpondere` | Rândurile fără pondere se exclud, se numără în `meta.warnings` (`excluded_rows`), iar metrica devine `partial`. |
| `last_observation` | Ultima observație validă până la sfârșitul perioadei | Fără observație → `unavailable`. |
| `interval_report_only` | Doar raportul pe exact intervalul cerut | Zilele nu se însumează; fără raport → `unavailable`. |

## Metrici de nivel A

| metric_key | Versiune | Nume | Sursă | Unitate | Agregare | Pondere | Toleranță stale (zile) | Stare |
|---|---|---|---|---|---|---|---|---|
| `ga4_sessions` | 1 | Sesiuni | GA4 | count | sum | — | 2 | active (înlocuită de v2) |
| `ga4_active_users` | 1 | Utilizatori activi | GA4 | count | interval_report_only | — | 2 | active (înlocuită de v2) |
| `ga4_engaged_sessions` | 1 | Sesiuni cu implicare | GA4 | count | sum | — | 2 | active (înlocuită de v2) |
| `ga4_key_events` | 1 | Key events | GA4 | count | sum | — | 2 | active (înlocuită de v2) |
| `gsc_clicks` | 1 | Clicks (Search Console) | GSC | count | sum | — | 3 | active (înlocuită de v2) |
| `gsc_impressions` | 1 | Impressions (Search Console) | GSC | count | sum | — | 3 | active (înlocuită de v2) |
| `gsc_ctr` | 1 | CTR (Search Console) | GSC | percent | ratio (×100) | — | 3 | active (înlocuită de v2) |
| `gsc_average_position` | 1 | Poziție medie (Search Console) | GSC | position | weighted_mean | impressions | 3 | active (înlocuită de v2) |
| `ga4_sessions` | 2 | Sesiuni | GA4 | count | sum | — | 8 | active (înlocuită de v3) |
| `ga4_active_users` | 2 | Utilizatori activi | GA4 | count | interval_report_only | — | 8 | active (înlocuită de v3) |
| `ga4_engaged_sessions` | 2 | Sesiuni cu implicare | GA4 | count | sum | — | 8 | active (înlocuită de v3) |
| `ga4_key_events` | 2 | Key events | GA4 | count | sum | — | 8 | active (înlocuită de v3) |
| `gsc_clicks` | 2 | Clicks (Search Console) | GSC | count | sum | — | 10 | active (înlocuită de v3) |
| `gsc_impressions` | 2 | Impressions (Search Console) | GSC | count | sum | — | 10 | active (înlocuită de v3) |
| `gsc_ctr` | 2 | CTR (Search Console) | GSC | percent | ratio (×100) | — | 10 | active (înlocuită de v3) |
| `gsc_average_position` | 2 | Poziție medie (Search Console) | GSC | position | weighted_mean | impressions | 10 | active (înlocuită de v3) |
| `seomonitor_visibility` | 1 | Visibility SEOmonitor (medie în perioadă) | SEOmonitor | score | weighted_mean | zile acoperite | 7 | draft (înlocuită de v2) |
| `seomonitor_visibility_latest` | 1 | Visibility SEOmonitor (ultima observație) | SEOmonitor | score | last_observation | — | 7 | draft (înlocuită de v2) |
| `seomonitor_keywords_top3` | 1 | Keywords în Top 3 | SEOmonitor | count | last_observation | — | 7 | active (înlocuită de v2) |
| `seomonitor_keywords_top10` | 1 | Keywords în Top 10 | SEOmonitor | count | last_observation | — | 7 | active (înlocuită de v2) |
| `clarity_rage_click_sessions` | 1 | Sesiuni cu rage clicks | Clarity | count | sum | — | 1 | draft (înlocuită de v2) |
| `clarity_dead_click_sessions` | 1 | Sesiuni cu dead clicks | Clarity | count | sum | — | 1 | draft (înlocuită de v2) |
| `clarity_quickback_sessions` | 1 | Sesiuni cu quick backs | Clarity | count | sum | — | 1 | draft (înlocuită de v2) |
| `clarity_scroll_depth` | 1 | Scroll depth mediu | Clarity | percent | weighted_mean | sesiuni | 1 | draft (înlocuită de v2) |
| `ai_mention_rate` | 1 | AI Mention Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v2) |
| `ai_recommendation_rate` | 1 | AI Recommendation Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v2) |
| `ai_owned_citation_rate` | 1 | Owned Citation Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v2) |
| `ai_sov` | 1 | AI SoV în setul urmărit | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v2) |
| `ai_valid_answers` | 1 | Răspunsuri AI valide | SEOmonitor (AI) | count | sum | — | 7 | draft (înlocuită de v2) |
| `ai_mention_rate` | 2 | AI Mention Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v3) |
| `ai_owned_citation_rate` | 2 | Owned Citation Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v3) |
| `ai_sov` | 2 | AI SoV în setul urmărit | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v3) |
| `ai_valid_answers` | 2 | Răspunsuri AI valide | SEOmonitor (AI) | count | sum | — | 7 | draft (înlocuită de v3) |
| `ai_overviews_mention_rate` | 1 | AI Overviews: Mention Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v2) |
| `ga4_sessions` | 3 | Sesiuni | GA4 | count | sum | — | 8 | active |
| `ga4_active_users` | 3 | Utilizatori activi | GA4 | count | interval_report_only | — | 8 | active |
| `ga4_engaged_sessions` | 3 | Sesiuni cu implicare | GA4 | count | sum | — | 8 | active |
| `ga4_key_events` | 3 | Evenimente cheie | GA4 | count | sum | — | 8 | active |
| `gsc_clicks` | 3 | Clickuri | GSC | count | sum | — | 10 | active |
| `gsc_impressions` | 3 | Afișări | GSC | count | sum | — | 10 | active |
| `gsc_ctr` | 3 | Rata de click | GSC | percent | ratio (×100) | — | 10 | active |
| `gsc_average_position` | 3 | Poziția medie | GSC | position | weighted_mean | impressions | 10 | active |
| `seomonitor_visibility` | 2 | Vizibilitate în căutări (medie în perioadă) | SEOmonitor | score | weighted_mean | zile acoperite | 7 | draft (înlocuită de v3) |
| `seomonitor_visibility_latest` | 2 | Vizibilitate în căutări | SEOmonitor | score | last_observation | — | 7 | draft (înlocuită de v3) |
| `seomonitor_keywords_top3` | 2 | Cuvinte în Top 3 | SEOmonitor | count | last_observation | — | 7 | active (înlocuită de v3) |
| `seomonitor_keywords_top10` | 2 | Cuvinte în Top 10 | SEOmonitor | count | last_observation | — | 7 | active (înlocuită de v3) |
| `clarity_rage_click_sessions` | 2 | Sesiuni cu clickuri repetate | Clarity | count | sum | — | 1 | draft |
| `clarity_dead_click_sessions` | 2 | Sesiuni cu clickuri fără efect | Clarity | count | sum | — | 1 | draft |
| `clarity_quickback_sessions` | 2 | Sesiuni cu întoarcere rapidă | Clarity | count | sum | — | 1 | draft |
| `clarity_scroll_depth` | 2 | Adâncimea medie de derulare | Clarity | percent | weighted_mean | sesiuni | 1 | draft |
| `ai_recommendation_rate` | 2 | Rata de recomandare în AI | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v3) |
| `ai_mention_rate` | 3 | Rata de mențiune în AI | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v4) |
| `ai_owned_citation_rate` | 3 | Citarea site-ului propriu | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v4) |
| `ai_sov` | 3 | Cota de voce în AI | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v4) |
| `ai_valid_answers` | 3 | Răspunsuri AI valide | SEOmonitor (AI) | count | sum | — | 7 | draft (înlocuită de v4) |
| `ai_overviews_mention_rate` | 2 | AI Overviews: rata de mențiune | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v3) |
| `ga4_engagement_rate` | 1 | Rata de implicare | GA4 | percent | ratio (×100) | — | 8 | active |
| `ai_sov` | 4 | Share of voice în AI | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v5) |
| `ai_mention_rate` | 4 | AI Mention Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v5) |
| `ai_overviews_mention_rate` | 3 | AI Overviews: Mention Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v4) |
| `ai_recommendation_rate` | 3 | AI Recommendation Rate | SEOmonitor (AI) | percent | ratio (×100) | — | 7 | draft (înlocuită de v4) |
| `seomonitor_visibility` | 3 | Vizibilitate în căutări (medie în perioadă) | SE Ranking | score | weighted_mean | zile acoperite | 7 | draft |
| `seomonitor_visibility_latest` | 3 | Vizibilitate în căutări | SE Ranking | score | last_observation | — | 7 | draft |
| `seomonitor_keywords_top3` | 3 | Cuvinte în Top 3 | SE Ranking | count | last_observation | — | 7 | active |
| `seomonitor_keywords_top10` | 3 | Cuvinte în Top 10 | SE Ranking | count | last_observation | — | 7 | active |
| `ai_mention_rate` | 5 | AI Mention Rate | SE Visible | percent | ratio (×100) | — | 7 | draft |
| `ai_overviews_mention_rate` | 4 | AI Overviews: Mention Rate | SE Visible | percent | ratio (×100) | — | 7 | draft |
| `ai_owned_citation_rate` | 4 | Citarea site-ului propriu | SE Visible | percent | ratio (×100) | — | 7 | draft |
| `ai_recommendation_rate` | 4 | AI Recommendation Rate | SE Visible | percent | ratio (×100) | — | 7 | draft |
| `ai_sov` | 5 | Share of voice în AI | SE Visible | percent | ratio (×100) | — | 7 | draft |
| `ai_valid_answers` | 4 | Răspunsuri AI valide | SE Visible | count | sum | — | 7 | draft |

**Decizia CF (14 dec. 2026, migrația `20261214090000_seomonitor_retired.sql`):** SEOmonitor a ieșit din produs. Cele zece metrici de mai sus au o versiune nouă, identică în afară de sursă: `seranking` (SE Ranking) pentru poziții și vizibilitate, `sevisible` (SE Visible) pentru răspunsurile AI, cu `valid_from = 2026-12-14`. Cheile `seomonitor_*` rămân deocamdată, fiindcă sunt salvate în analize, dovezi și acțiuni; observațiile adunate până la oprire rămân în aceleași tabele și vederi.

Metricile GA4, GSC, SEOmonitor și Clarity au `valid_from = 2026-10-01` și `min_sample = null`. Metricile AI (migrația `20261012230000_ai_metrics.sql`, D-15) au `valid_from = 2026-10-12` și pragul din spec cap. 10: **50 de răspunsuri valide** (`min_sample = 50`, sub prag `insufficient_sample`); acoperirea sub 100% dă `partial`.

**Versiunea 2 a metricilor AI (migrația `20261110120000_stage2_yoy_ai_overviews.sql`, decizia H-2, `valid_from = 2026-11-10`):** `ai_mention_rate`, `ai_owned_citation_rate`, `ai_sov` și `ai_valid_answers` numără doar răspunsurile asistenților AI (`ai_answers.surface = 'ai_search'`: ChatGPT, Gemini, Perplexity). Google AI Overviews e o suprafață de căutare și are metrica lui, `ai_overviews_mention_rate`. Versiunile 1 (toate engine-urile la un loc) rămân în registru ca istoric; analizele publicate înainte își păstrează instantaneul cu versiunea 1.

**Versiunea 2 a metricilor GA4 și Search Console (migrația `20261124080000_google_freshness_grace_weekly.sql`, decizia AA, `valid_from = 2026-11-23`):** aceeași formulă, unitate, agregare și direcție; se schimbă doar toleranța stale, potrivită cu colectarea Google de marți. GA4: 8 zile (7 zile între rulări + 1 zi de rezervă). Search Console: 10 zile (7 + 2 zile până la datele finale + 1 zi de rezervă). Cu toleranțele vechi (2 și 3 zile), metricile apăreau „Date neactualizate” de joi până luni, deși nicio rulare nu lipsea. O rulare de marți ratată apare tot ca `stale`, de joi. Zilele încă neaduse rămân vizibile ca acoperire (`partial`). Versiunile 1 rămân în registru ca istoric; analizele publicate înainte își păstrează instantaneul cu versiunea 1.

**Versiunile din 3 dec. 2026 (migrația `20261203090000_registry_channel_names.sql`, decizia AL, `valid_from = 2026-12-03`).** Fiecare definiție curentă a primit o versiune nouă care schimbă doar textele văzute de utilizator: numele e în română și nu mai conține sursa, formula păstrează regula de calcul fără numele instrumentului, iar două coloane noi poartă eticheta tehnică în engleză (`tech_label`) și explicația pe scurt (`help_ro`). Unitatea, sursa, agregarea, direcția, pragul și toleranța sunt cele din versiunea anterioară (garda din migrație și testul pgTAP `39_registry_channel_names`). Coloana „Sursă” din tabelul de mai sus rămâne pentru dezvoltatori: în interfață sursa nu se afișează (decizia AJ-2). Secțiunile de detalii de mai jos descriu regula de calcul și rămân valabile pentru versiunea nouă.

**„AI Recommendation Rate” (migrația `20261207200000_ai_recommendation_rate_name.sql`, decizia BS, `valid_from = 2026-12-07`).** `ai_recommendation_rate` are versiunea 3, care schimbă doar numele („Rata de recomandare în AI” până atunci); eticheta tehnică e goală, numele fiind chiar termenul tehnic. Formula, unitatea, agregarea, pragul și toleranța sunt cele din versiunea 2. În pagina Competiție, rândul se numește „Recommendation rate”.

**„AI Mention Rate” (migrația `20261207190000_ai_mention_rate_name.sql`, decizia BR, `valid_from = 2026-12-07`).** `ai_mention_rate` are versiunea 4 („AI Mention Rate”, până atunci „Rata de mențiune în AI”), iar `ai_overviews_mention_rate` versiunea 3 („AI Overviews: Mention Rate”, cu explicația „Mention rate doar în rezumatele AI din Google.”). Numele e chiar termenul tehnic, deci eticheta tehnică e goală. Formulele, unitatea, agregarea, pragul și toleranța sunt cele dinainte. În pagina Competiție, rândul `ai_mention_rate` se numește „Mention rate”.

**„Share of voice în AI” (migrația `20261207180000_share_of_voice_name.sql`, decizia BQ, `valid_from = 2026-12-07`).** `ai_sov` are versiunea 4, care schimbă doar numele: „Cota de voce în AI” devine „Share of voice în AI”. Formula, unitatea, agregarea, pragul, toleranța și eticheta tehnică sunt cele din versiunea 3. În pagina Competiție, rândul `mentions_sov` se numește „Share of voice (mențiuni)”.

**Toleranța colectării zilnice (migrația `20261205100000_google_freshness_grace_daily.sql`, decizia BK, `valid_from = 2026-12-04`).** De când Google Analytics și Search Console se colectează în fiecare zi, cele nouă metrici GA4 și Search Console au o versiune nouă (4; rata de implicare: 2) care schimbă doar toleranța stale: GA4 **2 zile** (dimineața dinaintea rulării + o rulare ratată), Search Console **4 zile** (2 zile până la datele finale + dimineața dinaintea rulării + o rulare ratată). O singură rulare ratată nu schimbă nimic; după a doua, metricile apar ca `stale`. Formula, unitatea, agregarea, direcția și textele sunt cele din versiunea anterioară, care rămâne în registru; analizele publicate își păstrează instantaneul. `source_status` și `source_freshness` citesc de acum toleranța din versiunile curente, nu maximul peste toate versiunile. Metricile de poziții și cele AI (aceeași sursă) rămân la 7 zile: pozițiile se colectează zilnic, dar răspunsurile AI sunt măsurate săptămânal.

| metric_key | Versiune nouă | Nume | Etichetă tehnică | Explicație pe scurt (`help_ro`) |
|---|---|---|---|---|
| ga4_sessions | v3 | Sesiuni | Sessions | Vizitele pe site în perioada aleasă. |
| ga4_active_users | v3 | Utilizatori activi | Active users | Persoane distincte care au vizitat site-ul. |
| ga4_engaged_sessions | v3 | Sesiuni cu implicare | Engaged sessions | Vizite de peste 10 secunde, cu un eveniment cheie sau cu cel puțin două pagini văzute. |
| ga4_key_events | v3 | Evenimente cheie | Key events | Acțiunile importante făcute de vizitatori, așa cum au fost stabilite împreună la configurare. |
| gsc_clicks | v3 | Clickuri | Clicks | Clickurile din rezultatele Google către site. |
| gsc_impressions | v3 | Afișări | Impressions | De câte ori a apărut site-ul în rezultatele Google. |
| gsc_ctr | v3 | Rata de click | CTR | Clickuri împărțite la afișări. |
| gsc_average_position | v3 | Poziția medie | Average position | Poziția medie a site-ului în rezultatele Google. O valoare mai mică este mai bună. |
| seomonitor_visibility | v2 | Vizibilitate în căutări (medie în perioadă) | Visibility | Scorul de vizibilitate pe cuvintele urmărite, ca medie a perioadei. |
| seomonitor_visibility_latest | v2 | Vizibilitate în căutări | Visibility | Scorul de vizibilitate pe cuvintele urmărite, la ultima observație din perioadă. |
| seomonitor_keywords_top3 | v2 | Cuvinte în Top 3 | Keywords Top 3 | Cuvinte urmărite pe care site-ul este în primele trei rezultate. |
| seomonitor_keywords_top10 | v2 | Cuvinte în Top 10 | Keywords Top 10 | Cuvinte urmărite pe care site-ul este pe prima pagină. |
| clarity_rage_click_sessions | v2 | Sesiuni cu clickuri repetate | Rage clicks | Vizite în care cineva a apăsat de mai multe ori, nervos, în același loc. |
| clarity_dead_click_sessions | v2 | Sesiuni cu clickuri fără efect | Dead clicks | Vizite în care cineva a apăsat pe ceva care nu a reacționat. |
| clarity_quickback_sessions | v2 | Sesiuni cu întoarcere rapidă | Quick backs | Vizite în care cineva a deschis o pagină și s-a întors imediat. |
| clarity_scroll_depth | v2 | Adâncimea medie de derulare | Scroll depth | Cât din pagină parcurg vizitatorii, în medie. |
| ai_recommendation_rate | v2, apoi v3 | AI Recommendation Rate (până la v3: „Rata de recomandare în AI”) | fără, de la v3 | În câte răspunsuri valide brandul este recomandat, nu doar pomenit. |
| ai_mention_rate | v3, apoi v4 | AI Mention Rate (până la v4: „Rata de mențiune în AI”) | fără, de la v4 | În câte răspunsuri valide, din setul de întrebări urmărit, apare brandul. |
| ai_owned_citation_rate | v3 | Citarea site-ului propriu | Owned Citation Rate | În câte răspunsuri valide este citată ca sursă o pagină a brandului. |
| ai_sov | v3, apoi v4 | Share of voice în AI (până la v4: „Cota de voce în AI”) | AI SoV în setul urmărit | Din toate mențiunile de brand din răspunsurile AI ale setului urmărit, cât revine brandului tău. |
| ai_valid_answers | v3 | Răspunsuri AI valide | fără | Răspunsurile colectate și validate în perioadă. Toate ratele se calculează din acest număr. |
| ai_overviews_mention_rate | v2, apoi v3 | AI Overviews: Mention Rate (până la v3: „AI Overviews: rata de mențiune”) | fără, de la v3 | Mention rate doar în rezumatele AI din Google. |

**Rata de implicare (migrația `20261203110000_traffic_engagement_rate_ai_weeks.sql`, decizia AN, `valid_from = 2026-12-03`).** `ga4_engagement_rate` intră în registru ca metrică nouă (versiunea 1), cu numele „Rata de implicare”, eticheta tehnică „Engagement rate” și explicația „Cât din vizite sunt cu implicare.”. Până acum cardul din „Trafic și conversii” nu avea definiție și nu afișa nicio valoare. Toleranța stale e cea a celorlalte metrici de trafic (8 zile), fără prag de eșantion.

## Metrici de nivel B (import CSV)

Sunt în `docs/metrics/registry-b.md` (aceleași reguli, definiții inserate de migrația `20261008160000_csv_import.sql`). Separate de nivelul A ca fișierul acesta să rămână lista definițiilor de bază din prima migrație.

## Detalii

### ga4_sessions
_Observații: view-ul `web_metric_observations` (din `web_daily`); vezi `docs/contracts/google.md`._

Numărul de sesiuni GA4 în perioadă; suma zilelor.

### ga4_active_users
_Observații: view-ul `web_active_users_observations` (din `web_active_users_interval`, un raport per interval); vezi `docs/contracts/google.md`._

Utilizatori activi GA4 din raportul pe **intervalul întreg**. Zilele nu se însumează: același utilizator activ în mai multe zile ar fi numărat de mai multe ori. Fără raport pe interval, `unavailable`.

### ga4_engaged_sessions
Sesiunile GA4 cu implicare (engaged sessions); suma zilelor.

### ga4_engagement_rate
_Observații: view-ul `web_metric_observations` (din `web_daily`): pe fiecare zi, numărătorul e `engaged_sessions`, numitorul e `sessions`; vezi `docs/contracts/google.md`._

100 × sesiuni cu implicare / sesiuni, **din totalurile perioadei**, nu media ratelor zilnice: o zi cu 10 sesiuni nu cântărește cât una cu 1.000. Numărătorul și numitorul sunt aceleași observații ca la `ga4_engaged_sessions` și `ga4_sessions`, deci cele trei carduri sunt mereu coerente între ele. Perioadă fără sesiuni: numitor 0, valoare `null`, `cannot_compute` (nu 0 %). Variația față de comparație e în puncte procentuale. Seria zilnică dă rata fiecărei zile.

### ga4_key_events
_Observații: view-ul `web_metric_observations` (din `web_key_events`, suma pe `eventName`); vezi `docs/contracts/google.md`._

Key events GA4; suma zilelor. Se afișează separat de conversiile platformelor de ads (spec 2.6).

### gsc_clicks
_Observații: view-ul `search_metric_observations` (din `search_daily`, suma device-urilor); vezi `docs/contracts/google.md`._

Clicks din Google Search (Search Console); suma zilelor.

### gsc_impressions
Afișări în Google Search; suma zilelor.

### gsc_ctr
`100 × clicks / impressions` pe totalurile perioadei. Exemplu: 10 din 100 plus 10 din 900 = 2%, nu 5,5%. Diferențele față de comparație sunt în puncte procentuale.

### gsc_average_position
Poziția medie GSC, ponderată cu impressions (cum agregă GSC). Nu e rankul SEOmonitor; se afișează cu numele complet. O valoare mai mică e mai bună.

### seomonitor_visibility
_Sursa observațiilor SEOmonitor: view-ul `seomonitor_metric_observations` (vezi `docs/contracts/seomonitor.md`); dispozitivul se alege la citire._

Visibility raportată de SEOmonitor: linie de observații și **medie în perioadă**, ponderată cu zilele acoperite de fiecare observație (o observație săptămânală valorează 7 zile). Nu se însumează. Eticheta „medie în perioadă" ajunge în răspuns (`meta.warnings`, `aggregation_label`). **Draft:** unitatea (procent sau scor) se confirmă pe payloadul SEOmonitor. Documentația e contradictorie: 0.53 la visibility pe grupuri, 53.3 la campanii.

### seomonitor_visibility_latest
Ultima valoare de visibility până la sfârșitul perioadei; folosită pe cardul KPI. Eticheta: „ultima observație". **Draft**, din același motiv.

### seomonitor_keywords_top3
Numărul de keywords urmărite cu rank 1–3 la ultima observație. Keywords fără rank rămân „fără rank": nu primesc poziția 100 și nu intră în Top 3 (`metrics.rank_summary`).

### seomonitor_keywords_top10
Ca mai sus, pentru rank 1–10.

### clarity_rage_click_sessions
_Sursa observațiilor pentru toate metricile Clarity: view-ul `clarity_metric_observations` (vezi `docs/contracts/clarity.md`)._

Sesiunile Clarity cu rage clicks; suma zilelor. **Draft:** valoarea vine din `sessionsCount` doar când payload-ul confirmă că înseamnă sesiunile cu metrica (D-24, `docs/contracts/clarity.md`); iese din draft după o săptămână de rulări care trec verificarea. Valorile Clarity acoperă ferestre de 24 h în UTC, nu zile calendaristice.

### clarity_dead_click_sessions
Sesiunile Clarity cu dead clicks; suma zilelor. **Draft**, ca mai sus.

### clarity_quickback_sessions
Sesiunile Clarity cu quick backs; suma zilelor. **Draft**, ca mai sus.

### clarity_scroll_depth
Scroll depth Clarity, medie ponderată cu sesiunile fiecărei zile (80% pe 100 de sesiuni și 20% pe 900 dau 26%, nu 50%). **Draft**, ca mai sus.

### ai_mention_rate
_Sursa observațiilor AI: view-ul `ai_metric_observations`, pe ziua colectării; răspunsurile AI SEOmonitor (`ai_answers`)._

_Fiecare ramură a view-ului grupează direct pe (client, brand, zi), fără CTE comun, ca filtrul cererii pe brand și pe perioadă să ajungă la indexuri; altfel fiecare indicator citește toate răspunsurile AI (decizia BL)._

_De la decizia BM, ramurile răspunsurilor AI (`ai_mention_rate`, `ai_overviews_mention_rate`, `ai_citation_rate`, `ai_valid_coverage`) citesc totalurile zilnice pregătite (`ai_answer_daily_current`), nu rândurile din `ai_answers`. Numărătorii și numitorii sunt aceiași, deci formulele și versiunile nu se schimbă; pentru o zi încă nepregătită, vederea numără din rândurile brute. Contract: `docs/contracts/ai-daily.md`._

100 × răspunsuri valide ale asistenților AI cu brandul menționat / toate răspunsurile lor valide (spec cap. 11; din versiunea 2, fără Google AI Overviews). **Valid** = orice stare în afară de eroare tehnică: refuzul motorului intră la numitor și scade rata, eroarea tehnică iese din numitor și scade acoperirea (spec 2.2). Un brand prezent de mai multe ori într-un răspuns contează o dată. Toate engine-urile urmărite, **neponderat**. **Acoperirea:** colectarea e săptămânală (un răspuns pe întrebare și engine), deci o zi e acoperită dacă a existat o colectare validă în ultimele 7 zile. **Draft** până la prima rulare reală SEOmonitor.

### ai_overviews_mention_rate
100 × Google AI Overviews valide în care apare brandul / toate AI Overviews valide colectate, desktop și mobil (`ai_answers.surface = 'ai_overview'`). Aceleași stări ca la asistenți: refuzul intră la numitor, eroarea tehnică nu. Nu se adună și nu se mediază cu `ai_mention_rate`: sunt suprafețe diferite. Colectarea depinde de add-onul din abonamentul SEOmonitor; fără observații, metrica apare `unavailable`. **Draft.**

### ai_recommendation_rate
100 × răspunsuri valide care **recomandă explicit** brandul / răspunsuri valide. SEOmonitor marchează doar prezența și poziția brandului în răspuns, nu recomandarea explicită; metrica nu are observații și apare `unavailable`, fără valoare estimată. **Draft** până la o sursă care dă semnalul.

### ai_owned_citation_rate
100 × răspunsuri valide cu cel puțin o citare a domeniului propriu (domeniul campaniei SEOmonitor sau un subdomeniu, `ai_citations.is_own_domain`) / răspunsuri valide. O citare corporate pe alt domeniu nu e citare a brandului (spec cap. 3). **Draft.**

### ai_sov
100 × prezențele brandului / suma prezențelor brandului și ale competitorilor din setul în vigoare la data colectării, maximum una per brand și răspuns (spec cap. 11). Prezențele vin din `ai_brand_observations`; un competitor contează doar dacă domeniul observat e în setul de competitori. Nu e Share of Voice-ul calculat de furnizor (spec cap. 3). **Draft.**

**Zilele cu observație (decizia AW, 3 dec. 2026, migrația `20261203180000_ai_competitor_dates.sql`):** indicatorul are observație doar în zilele în care, pe același motor, au fost măsurați și brandul, și concurenții. O zi doar cu brandul ar da 100 %, una doar cu concurenții 0 %; amândouă sunt lipsă, nu valori. Prezențele concurenților nu au dată proprie în sursă și stau în ziua măsurării brandului pe care o descriu (vezi `docs/contracts/seomonitor.md`). Formula și versiunea din registru nu s-au schimbat.

### ai_valid_answers
Numărul de răspunsuri AI fără eroare tehnică (inclusiv refuzurile valide), însumat pe zilele de colectare. Numitorul ratelor de mai sus și reperul pentru pragul de 50. **Draft.**

