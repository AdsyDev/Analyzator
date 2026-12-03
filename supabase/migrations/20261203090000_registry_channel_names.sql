-- Etapa 2 din planul machetei (decizia AL din docs/decisions.md, continuă AJ-2): numele instrumentelor de colectare nu mai
-- apar în textele pe care le vede utilizatorul. Interfața vorbește despre canale (Căutări Google, Trafic pe site, Mențiuni).
--
-- 1. Registrul primește două coloane de text: `tech_label` (termenul de marketing în engleză, afișat sub nume: „Clicks”,
--    „CTR”) și `help_ro` (explicația pe scurt din tooltip). Ambele pot lipsi; versiunile vechi le au null.
-- 2. Fiecare definiție curentă primește o versiune nouă (registrul e imutabil: versiunile vechi rămân ca istoric). Se
--    schimbă DOAR textele: `name_ro`, `formula_ro` (aceeași regulă de calcul, fără numele sursei), `lifecycle_note`,
--    plus cele două coloane noi. Unitatea, sursa, agregarea, direcția, pragurile și toleranța rămân cele de dinainte;
--    garda de mai jos oprește migrația dacă diferă altceva. Cheile (`gsc_clicks`, `seomonitor_visibility`) și
--    `primary_source` rămân identificatori interni și nu se schimbă.
-- 3. Textele întoarse de `brand_competition`, `private.competitor_social` și `brand_ai_answer` (titluri de grup, etichete,
--    definiții, motive) nu mai numesc instrumente. Câmpul `source` al grupurilor din matrice păstrează numele, dar poartă
--    canalul. Logica funcțiilor e neschimbată: corpul e cel din baza de date, cu textele înlocuite.

-- 1. Coloanele noi ------------------------------------------------------------------------------------------------------------

alter table public.metric_definitions
  add column tech_label text check (tech_label is null or length(trim(tech_label)) > 0),
  add column help_ro    text check (help_ro is null or length(trim(help_ro)) > 0);

comment on column public.metric_definitions.tech_label is 'Termenul tehnic uzual, în engleză, afișat sub nume (de exemplu „Clicks”). Fără numele sursei.';
comment on column public.metric_definitions.help_ro is 'Explicația pe scurt, în română, pentru tooltipul indicatorului. Formula rămâne în formula_ro.';

-- View-ul a fost creat cu `select *`, care se fixează la creare: îl recreăm ca să includă coloanele noi (adăugate la sfârșit).
create or replace view public.metric_definitions_current
with (security_invoker = true) as
select distinct on (metric_key) *
from public.metric_definitions
where lifecycle <> 'retired'
order by metric_key, version desc;

-- 2. Versiunile noi -----------------------------------------------------------------------------------------------------------

insert into public.metric_definitions
  (metric_key, version, name_ro, tech_label, help_ro, formula_ro, unit, primary_source, aggregation, multiplier, weight_basis,
   aggregation_label, direction, min_sample, freshness_grace_days, lifecycle, lifecycle_note, valid_from, doc_ref)
values
  ('clarity_dead_click_sessions', 2, 'Sesiuni cu clickuri fără efect', 'Dead clicks', 'Vizite în care cineva a apăsat pe ceva care nu a reacționat.',
   'Sesiunile cu clickuri fără efect (dead clicks); suma zilelor.',
   'count', 'clarity', 'sum', 1, null, null, 'lower_is_better', null, 1, 'draft', 'Forma datelor primite (număr sau procent) se confirmă pe date reale.', '2026-12-03', 'docs/metrics/registry.md#clarity_dead_click_sessions'),
  ('clarity_quickback_sessions', 2, 'Sesiuni cu întoarcere rapidă', 'Quick backs', 'Vizite în care cineva a deschis o pagină și s-a întors imediat.',
   'Sesiunile cu întoarcere rapidă (quick backs); suma zilelor.',
   'count', 'clarity', 'sum', 1, null, null, 'lower_is_better', null, 1, 'draft', 'Forma datelor primite (număr sau procent) se confirmă pe date reale.', '2026-12-03', 'docs/metrics/registry.md#clarity_quickback_sessions'),
  ('clarity_rage_click_sessions', 2, 'Sesiuni cu clickuri repetate', 'Rage clicks', 'Vizite în care cineva a apăsat de mai multe ori, nervos, în același loc.',
   'Sesiunile cu clickuri repetate (rage clicks); suma zilelor.',
   'count', 'clarity', 'sum', 1, null, null, 'lower_is_better', null, 1, 'draft', 'Forma datelor primite (număr sau procent) se confirmă pe date reale.', '2026-12-03', 'docs/metrics/registry.md#clarity_rage_click_sessions'),
  ('clarity_scroll_depth', 2, 'Adâncimea medie de derulare', 'Scroll depth', 'Cât din pagină parcurg vizitatorii, în medie.',
   'Adâncimea de derulare (scroll depth), medie ponderată cu sesiunile fiecărei zile.',
   'percent', 'clarity', 'weighted_mean', 1, 'sessions', null, 'higher_is_better', null, 1, 'draft', 'Forma datelor primite (număr sau procent) se confirmă pe date reale.', '2026-12-03', 'docs/metrics/registry.md#clarity_scroll_depth'),
  ('ga4_active_users', 3, 'Utilizatori activi', 'Active users', 'Persoane distincte care au vizitat site-ul.',
   'Utilizatori activi din raportul pe intervalul întreg; zilele nu se însumează. Fără raport pe interval, valoarea e indisponibilă.',
   'count', 'ga4', 'interval_report_only', 1, null, null, 'higher_is_better', null, 8, 'active', null, '2026-12-03', 'docs/metrics/registry.md#ga4_active_users'),
  ('ga4_engaged_sessions', 3, 'Sesiuni cu implicare', 'Engaged sessions', 'Vizite de peste 10 secunde, cu un eveniment cheie sau cu cel puțin două pagini văzute.',
   'Numărul de sesiuni cu implicare (engaged sessions); suma zilelor.',
   'count', 'ga4', 'sum', 1, null, null, 'higher_is_better', null, 8, 'active', null, '2026-12-03', 'docs/metrics/registry.md#ga4_engaged_sessions'),
  ('ga4_key_events', 3, 'Evenimente cheie', 'Key events', 'Acțiunile importante făcute de vizitatori, așa cum au fost stabilite împreună la configurare.',
   'Numărul de evenimente cheie (key events) de pe site în perioadă; suma zilelor. Separat de conversiile platformelor de publicitate.',
   'count', 'ga4', 'sum', 1, null, null, 'higher_is_better', null, 8, 'active', null, '2026-12-03', 'docs/metrics/registry.md#ga4_key_events'),
  ('ga4_sessions', 3, 'Sesiuni', 'Sessions', 'Vizitele pe site în perioada aleasă.',
   'Numărul de sesiuni pe site în perioadă; suma zilelor.',
   'count', 'ga4', 'sum', 1, null, null, 'higher_is_better', null, 8, 'active', null, '2026-12-03', 'docs/metrics/registry.md#ga4_sessions'),
  ('google_ads_clicks', 2, 'Clickuri Google Ads', 'Clicks', 'Toate clickurile pe reclame.',
   'Clickuri Google Ads în perioadă; suma zilelor. Tipul de click (click_type) trebuie să fie același în ambele perioade comparate.',
   'count', 'google_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#google_ads_clicks'),
  ('google_ads_conversions', 2, 'Conversii Google Ads', 'Conversions', 'Acțiunile raportate de platforma de publicitate.',
   'Conversiile raportate de Google Ads, pentru aceeași configurație de atribuire; suma zilelor. Se afișează separat de evenimentele cheie de pe site și nu se însumează între platforme.',
   'count', 'google_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#google_ads_conversions'),
  ('google_ads_cpa', 3, 'Cost pe conversie Google Ads', 'CPA', 'Cât costă, în medie, o conversie raportată de platformă.',
   'Cost / conversii pe totalurile perioadei (Google Ads), pentru aceeași acțiune și configurație de atribuire, în moneda lotului (unit = currency).',
   'currency', 'google_ads', 'ratio', 1, null, null, 'lower_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#google_ads_cpa'),
  ('google_ads_cpc', 3, 'Cost pe click Google Ads', 'CPC', 'Cât costă, în medie, un click.',
   'Cost / clickuri pe totalurile perioadei (Google Ads), în moneda lotului (unit = currency); nu media ratelor zilnice.',
   'currency', 'google_ads', 'ratio', 1, null, null, 'lower_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#google_ads_cpc'),
  ('google_ads_impressions', 2, 'Afișări Google Ads', 'Impressions', 'De câte ori au fost afișate reclamele.',
   'Afișările Google Ads în perioadă; suma zilelor.',
   'count', 'google_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#google_ads_impressions'),
  ('google_ads_spend', 3, 'Cost Google Ads', 'Spend', 'Suma cheltuită în perioadă.',
   'Costul Google Ads în perioadă, în moneda lotului de import (unit = currency; câmpul currency poartă codul ISO 4217); suma zilelor. Monede diferite în aceeași perioadă nu se însumează: metrica devine indisponibilă (mixed_currency).',
   'currency', 'google_ads', 'sum', 1, null, null, 'neutral', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#google_ads_spend'),
  ('gsc_average_position', 3, 'Poziția medie', 'Average position', 'Poziția medie a site-ului în rezultatele Google. O valoare mai mică este mai bună.',
   'Poziția medie în rezultatele căutării Google, ponderată cu afișările. Nu este poziția pe cuvintele-cheie urmărite.',
   'position', 'gsc', 'weighted_mean', 1, 'impressions', null, 'lower_is_better', null, 10, 'active', null, '2026-12-03', 'docs/metrics/registry.md#gsc_average_position'),
  ('gsc_clicks', 3, 'Clickuri', 'Clicks', 'Clickurile din rezultatele Google către site.',
   'Clickuri din rezultatele căutării Google; suma zilelor.',
   'count', 'gsc', 'sum', 1, null, null, 'higher_is_better', null, 10, 'active', null, '2026-12-03', 'docs/metrics/registry.md#gsc_clicks'),
  ('gsc_ctr', 3, 'Rata de click', 'CTR', 'Clickuri împărțite la afișări.',
   '100 × clickuri / afișări, recalculat din totalurile perioadei, nu media ratelor zilnice.',
   'percent', 'gsc', 'ratio', 100, null, null, 'higher_is_better', null, 10, 'active', null, '2026-12-03', 'docs/metrics/registry.md#gsc_ctr'),
  ('gsc_impressions', 3, 'Afișări', 'Impressions', 'De câte ori a apărut site-ul în rezultatele Google.',
   'Afișări în rezultatele căutării Google; suma zilelor.',
   'count', 'gsc', 'sum', 1, null, null, 'higher_is_better', null, 10, 'active', null, '2026-12-03', 'docs/metrics/registry.md#gsc_impressions'),
  ('meta_ads_clicks', 2, 'Clickuri Meta Ads', 'Clicks', 'Toate clickurile pe reclame.',
   'Clickuri Meta Ads în perioadă; suma zilelor. Tipul de click (click_type) trebuie să fie același în ambele perioade comparate.',
   'count', 'meta_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#meta_ads_clicks'),
  ('meta_ads_conversions', 2, 'Conversii Meta Ads', 'Conversions', 'Acțiunile raportate de platforma de publicitate.',
   'Conversiile raportate de Meta Ads, pentru aceeași configurație de atribuire; suma zilelor. Se afișează separat de evenimentele cheie de pe site și nu se însumează între platforme.',
   'count', 'meta_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#meta_ads_conversions'),
  ('meta_ads_cpa', 3, 'Cost pe conversie Meta Ads', 'CPA', 'Cât costă, în medie, o conversie raportată de platformă.',
   'Cost / conversii pe totalurile perioadei (Meta Ads), pentru aceeași acțiune și configurație de atribuire, în moneda lotului (unit = currency).',
   'currency', 'meta_ads', 'ratio', 1, null, null, 'lower_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#meta_ads_cpa'),
  ('meta_ads_cpc', 3, 'Cost pe click Meta Ads', 'CPC', 'Cât costă, în medie, un click.',
   'Cost / clickuri pe totalurile perioadei (Meta Ads), în moneda lotului (unit = currency); nu media ratelor zilnice.',
   'currency', 'meta_ads', 'ratio', 1, null, null, 'lower_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#meta_ads_cpc'),
  ('meta_ads_impressions', 2, 'Afișări Meta Ads', 'Impressions', 'De câte ori au fost afișate reclamele.',
   'Afișările Meta Ads în perioadă; suma zilelor.',
   'count', 'meta_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#meta_ads_impressions'),
  ('meta_ads_spend', 3, 'Cost Meta Ads', 'Spend', 'Suma cheltuită în perioadă.',
   'Costul Meta Ads în perioadă, în moneda lotului de import (unit = currency; câmpul currency poartă codul ISO 4217); suma zilelor. Monede diferite în aceeași perioadă nu se însumează: metrica devine indisponibilă (mixed_currency).',
   'currency', 'meta_ads', 'sum', 1, null, null, 'neutral', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#meta_ads_spend'),
  ('mentions_count', 3, 'Mențiuni', null, 'Mențiunile publice despre brand, publicate în perioada aleasă.',
   'Numărul de mențiuni distincte publicate în interval, fără cele clar în altă limbă decât româna (limba declarată de sursă sau, fără ea, stabilită din text). Mențiunile cu limba nedeterminată și cele fără text se numără; importul nu schimbă data publicării.',
   'count', 'planable_listening', 'sum', 1, null, null, 'neutral', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#mentions_count'),
  ('ai_mention_rate', 3, 'Rata de mențiune în AI', 'AI Mention Rate', 'În câte răspunsuri valide, din setul de întrebări urmărit, apare brandul.',
   '100 × răspunsuri valide ale asistenților AI (ChatGPT, Gemini, Perplexity) cu brandul menționat / toate răspunsurile lor valide (refuzurile intră la numitor; erorile tehnice nu). Google AI Overviews se raportează separat.',
   'percent', 'seomonitor', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Forma răspunsurilor AI e derivată din documentația colectării; se confirmă la prima rulare reală.', '2026-12-03', 'docs/metrics/registry.md#ai_mention_rate'),
  ('ai_overviews_mention_rate', 2, 'AI Overviews: rata de mențiune', 'AI Overviews Mention Rate', 'Rata de mențiune doar în rezumatele AI din Google.',
   '100 × Google AI Overviews valide în care apare brandul / toate AI Overviews valide colectate (desktop și mobil). Suprafață de căutare, separată de asistenții AI.',
   'percent', 'seomonitor', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Colectarea AI Overviews depinde de o opțiune a abonamentului de colectare; se confirmă la prima rulare reală.', '2026-12-03', 'docs/metrics/registry.md#ai_overviews_mention_rate'),
  ('ai_owned_citation_rate', 3, 'Citarea site-ului propriu', 'Owned Citation Rate', 'În câte răspunsuri valide este citată ca sursă o pagină a brandului.',
   '100 × răspunsuri valide ale asistenților AI cu cel puțin o citare a domeniului propriu / răspunsurile lor valide. Google AI Overviews nu intră.',
   'percent', 'seomonitor', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Citare eligibilă = URL pe domeniul brandului (sau subdomeniu); se confirmă la prima rulare reală.', '2026-12-03', 'docs/metrics/registry.md#ai_owned_citation_rate'),
  ('ai_recommendation_rate', 2, 'Rata de recomandare în AI', 'AI Recommendation Rate', 'În câte răspunsuri valide brandul este recomandat, nu doar pomenit.',
   '100 × răspunsuri valide care recomandă explicit brandul / răspunsuri valide.',
   'percent', 'seomonitor', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Colectarea nu oferă un semnal de recomandare explicită; fără observații până când există unul.', '2026-12-03', 'docs/metrics/registry.md#ai_recommendation_rate'),
  ('ai_sov', 3, 'Cota de voce în AI', 'AI SoV în setul urmărit', 'Din toate mențiunile de brand din răspunsurile AI ale setului urmărit, cât revine brandului tău.',
   '100 × prezențele brandului / suma prezențelor brandului și ale competitorilor din setul în vigoare, maximum una per brand și răspuns, în răspunsurile asistenților AI. Google AI Overviews nu intră.',
   'percent', 'seomonitor', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Prezențele competitorilor vin din aceeași colectare a răspunsurilor AI; potrivirea se face pe domeniul din setul de competitori.', '2026-12-03', 'docs/metrics/registry.md#ai_sov'),
  ('ai_valid_answers', 3, 'Răspunsuri AI valide', null, 'Răspunsurile colectate și validate în perioadă. Toate ratele se calculează din acest număr.',
   'Numărul de răspunsuri ale asistenților AI colectate fără eroare tehnică (inclusiv refuzurile valide); suma zilelor de colectare. Google AI Overviews nu intră.',
   'count', 'seomonitor', 'sum', 1, null, null, 'neutral', null, 7, 'draft', 'Ritm săptămânal: zilele dintre colectări sunt acoperite de colectarea din ultimele 7 zile.', '2026-12-03', 'docs/metrics/registry.md#ai_valid_answers'),
  ('seomonitor_keywords_top10', 2, 'Cuvinte în Top 10', 'Keywords Top 10', 'Cuvinte urmărite pe care site-ul este pe prima pagină.',
   'Numărul de cuvinte-cheie urmărite cu poziția 1–10 la ultima observație din perioadă. Cuvintele fără poziție nu primesc una artificială.',
   'count', 'seomonitor', 'last_observation', 1, null, 'ultima observație', 'higher_is_better', null, 7, 'active', null, '2026-12-03', 'docs/metrics/registry.md#seomonitor_keywords_top10'),
  ('seomonitor_keywords_top3', 2, 'Cuvinte în Top 3', 'Keywords Top 3', 'Cuvinte urmărite pe care site-ul este în primele trei rezultate.',
   'Numărul de cuvinte-cheie urmărite cu poziția 1–3 la ultima observație din perioadă. Cuvintele fără poziție nu primesc una artificială.',
   'count', 'seomonitor', 'last_observation', 1, null, 'ultima observație', 'higher_is_better', null, 7, 'active', null, '2026-12-03', 'docs/metrics/registry.md#seomonitor_keywords_top3'),
  ('seomonitor_visibility', 2, 'Vizibilitate în căutări (medie în perioadă)', 'Visibility', 'Scorul de vizibilitate pe cuvintele urmărite, ca medie a perioadei.',
   'Scorul de vizibilitate pe cuvintele-cheie urmărite, medie în perioadă ponderată cu zilele acoperite de fiecare observație; nu se însumează.',
   'score', 'seomonitor', 'weighted_mean', 1, 'days_covered', 'medie în perioadă', 'higher_is_better', null, 7, 'draft', 'Unitatea (procent sau scor) se confirmă pe datele primite.', '2026-12-03', 'docs/metrics/registry.md#seomonitor_visibility'),
  ('seomonitor_visibility_latest', 2, 'Vizibilitate în căutări', 'Visibility', 'Scorul de vizibilitate pe cuvintele urmărite, la ultima observație din perioadă.',
   'Ultima valoare a scorului de vizibilitate pe cuvintele-cheie urmărite, până la sfârșitul perioadei.',
   'score', 'seomonitor', 'last_observation', 1, null, 'ultima observație', 'higher_is_better', null, 7, 'draft', 'Unitatea (procent sau scor) se confirmă pe datele primite.', '2026-12-03', 'docs/metrics/registry.md#seomonitor_visibility_latest'),
  ('tiktok_ads_clicks', 2, 'Clickuri TikTok Ads', 'Clicks', 'Toate clickurile pe reclame.',
   'Clickuri TikTok Ads în perioadă; suma zilelor. Tipul de click (click_type) trebuie să fie același în ambele perioade comparate.',
   'count', 'tiktok_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#tiktok_ads_clicks'),
  ('tiktok_ads_conversions', 2, 'Conversii TikTok Ads', 'Conversions', 'Acțiunile raportate de platforma de publicitate.',
   'Conversiile raportate de TikTok Ads, pentru aceeași configurație de atribuire; suma zilelor. Se afișează separat de evenimentele cheie de pe site și nu se însumează între platforme.',
   'count', 'tiktok_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#tiktok_ads_conversions'),
  ('tiktok_ads_cpa', 3, 'Cost pe conversie TikTok Ads', 'CPA', 'Cât costă, în medie, o conversie raportată de platformă.',
   'Cost / conversii pe totalurile perioadei (TikTok Ads), pentru aceeași acțiune și configurație de atribuire, în moneda lotului (unit = currency).',
   'currency', 'tiktok_ads', 'ratio', 1, null, null, 'lower_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#tiktok_ads_cpa'),
  ('tiktok_ads_cpc', 3, 'Cost pe click TikTok Ads', 'CPC', 'Cât costă, în medie, un click.',
   'Cost / clickuri pe totalurile perioadei (TikTok Ads), în moneda lotului (unit = currency); nu media ratelor zilnice.',
   'currency', 'tiktok_ads', 'ratio', 1, null, null, 'lower_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#tiktok_ads_cpc'),
  ('tiktok_ads_impressions', 2, 'Afișări TikTok Ads', 'Impressions', 'De câte ori au fost afișate reclamele.',
   'Afișările TikTok Ads în perioadă; suma zilelor.',
   'count', 'tiktok_ads', 'sum', 1, null, null, 'higher_is_better', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#tiktok_ads_impressions'),
  ('tiktok_ads_spend', 3, 'Cost TikTok Ads', 'Spend', 'Suma cheltuită în perioadă.',
   'Costul TikTok Ads în perioadă, în moneda lotului de import (unit = currency; câmpul currency poartă codul ISO 4217); suma zilelor. Monede diferite în aceeași perioadă nu se însumează: metrica devine indisponibilă (mixed_currency).',
   'currency', 'tiktok_ads', 'sum', 1, null, null, 'neutral', null, 14, 'active', null, '2026-12-03', 'docs/metrics/registry-b.md#tiktok_ads_spend');

-- Garda: versiunea nouă diferă de cea dinainte doar prin texte.
do $$
declare
  v_diff integer;
  v_new  integer;
begin
  select count(*) into v_new from public.metric_definitions where valid_from = '2026-12-03';
  select count(*) into v_diff
  from public.metric_definitions n
  join public.metric_definitions o on o.metric_key = n.metric_key and o.version = n.version - 1
  where n.valid_from = '2026-12-03'
    and (o.unit, o.primary_source, o.aggregation, o.multiplier, o.weight_basis, o.aggregation_label,
         o.direction, o.min_sample, o.freshness_grace_days, o.lifecycle, o.doc_ref)
        is not distinct from
        (n.unit, n.primary_source, n.aggregation, n.multiplier, n.weight_basis, n.aggregation_label,
         n.direction, n.min_sample, n.freshness_grace_days, n.lifecycle, n.doc_ref);
  if v_new <> 41 or v_diff <> v_new then
    raise exception 'Versiunile noi din registru (%) schimbă și altceva decât textele (% neschimbate)', v_new, v_diff;
  end if;
  if exists (select 1 from public.metric_definitions_current
             where concat_ws(' ', name_ro, tech_label, help_ro, formula_ro, aggregation_label, lifecycle_note)
                   ~* '(seomonitor|search console|gsc|ga4|google analytics|clarity|planable|airbyte)') then
    raise exception 'O definiție curentă mai conține numele unui instrument de colectare';
  end if;
end;
$$;

-- 3. Textele din funcții ------------------------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.brand_ai_answer(p_brand_id uuid, p_answer_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare a record; v_set uuid;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  select x.*, coalesce((select g.name from public.keyword_groups g where g.brand_id = x.brand_id and g.group_id = x.attributed_group_id order by g.collected_at desc limit 1), x.attributed_group_id) as group_name
    into a from public.ai_answers x where x.id = p_answer_id and x.brand_id = p_brand_id;
  if a.id is null then return null; end if;
  select cs.id into v_set from public.competitor_sets cs where cs.brand_id = p_brand_id and cs.effective_from <= a.crawl_at order by cs.effective_from desc limit 1;
  return jsonb_build_object(
    'id', a.id, 'engine', private.ai_engine_ui(a.engine), 'group', a.group_name,
    'question', coalesce((select k.keyword from public.keywords k where k.brand_id = p_brand_id and k.keyword_id = a.keyword_id limit 1), a.keyword_id),
    'collected_at', (a.crawl_at::timestamp at time zone 'Europe/Bucharest'), 'outcome', private.ai_outcome(a.status), 'pv_flag', null,
    'collection_note', case when a.status in ('technical_error', 'refusal') then null
                            else 'Colectarea marchează prezența brandului, nu recomandarea explicită sau pozițiile brandurilor în text: textul apare fără evidențieri.' end,
    'segments', case when a.status in ('technical_error', 'refusal') or coalesce(a.content, '') = '' then '[]'::jsonb
                     else jsonb_build_array(jsonb_build_object('kind', 'text', 'text', a.content)) end,
    'citations', coalesce((select jsonb_agg(jsonb_build_object('n', c.position, 'domain', lower(regexp_replace(substring(c.url from '^[a-z]+://([^/?#]+)'), '^www\.', '')),
                                   'title', lower(regexp_replace(substring(c.url from '^[a-z]+://([^/?#]+)'), '^www\.', '')), 'url', c.url, 'owned', c.is_own_domain) order by c.position)
                           from public.ai_citations c where c.brand_id = p_brand_id and c.engine = a.engine and c.keyword_id = a.keyword_id and c.crawl_at = a.crawl_at and c.device = a.device), '[]'::jsonb),
    'entities_present', (case when a.status = 'brand_present' then jsonb_build_array(p_brand_id) else '[]'::jsonb end)
      || coalesce((select jsonb_agg(distinct m.id) from public.ai_brand_observations o join public.competitor_set_members m on m.competitor_set_id = v_set and m.domain = o.observed_domain
                   where o.brand_id = p_brand_id and o.engine = a.engine and o.keyword_id = a.keyword_id and o.crawl_at = a.crawl_at and o.device = a.device and o.present), '[]'::jsonb),
    'entities_recommended', '[]'::jsonb);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.brand_competition(p_brand_id uuid, p_start date, p_end date, p_kind text DEFAULT 'custom'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_brand   record;
  v_set     record;
  v_ai      boolean;
  v_na      jsonb;
  v_ai_cells jsonb := '{}'::jsonb;
  v_cit_cells jsonb := '{}'::jsonb;
  v_rec_cells jsonb := '{}'::jsonb;
  v_valid   bigint;
  m         record;
  v_e       jsonb;
  v_num     bigint;
  v_cit     bigint;
  v_status  text;
  v_entities jsonb;
  v_seo_top  jsonb;
  v_seo_vis  jsonb;
  v_listen   jsonb;
  v_social   jsonb;
  v_days     integer := p_end - p_start + 1;
  v_from_ts  timestamptz := p_start::timestamp at time zone 'Europe/Bucharest';
  v_to_ts    timestamptz := (p_end + 1)::timestamp at time zone 'Europe/Bucharest';
  -- Listening și reclame pentru competitori (Y).
  v_ml_connected  boolean;
  v_ads_connected boolean;
  v_ml_cells  jsonb := '{}'::jsonb;
  v_sov_cells jsonb := '{}'::jsonb;
  v_ads_shown jsonb := '{}'::jsonb;
  v_ads_new   jsonb := '{}'::jsonb;
  v_ads_brand jsonb;
  v_words     text[];
  v_ids       text[];
  v_n         bigint;
  v_new       bigint;
  v_cfrom     date;
  v_cto       date;
  v_complete  boolean;
  v_cov_days  integer;
  v_cov       numeric;
  v_reason    text;
  v_total     numeric;
  v_all_ok    boolean;
  v_ads_asof  date;
  -- Social public pe competitori (Planable Competitors).
  v_cs        jsonb;
  v_cad_cells jsonb := '{}'::jsonb;
  v_fol_cells jsonb := '{}'::jsonb;
  v_ipp_cells jsonb := '{}'::jsonb;
  v_c         jsonb;
  v_own_posts numeric;
  v_own_eng   numeric;
begin
  perform private.ai_check(p_brand_id, p_start, p_end, null, null);
  if coalesce(p_kind, '') not in ('custom', 'mtd', 'yoy') then raise exception 'Tip de perioadă necunoscut: %', p_kind using errcode = '22023'; end if;
  select b.id, b.name, b.tenant_id into v_brand from public.brands b where b.id = p_brand_id;
  select cs.id, cs.version, cs.effective_from into v_set from public.competitor_sets cs
  where cs.brand_id = p_brand_id and cs.effective_from <= p_end order by cs.effective_from desc limit 1;
  if v_set.id is null then
    return jsonb_build_object('has_set', false);
  end if;

  select jsonb_build_array(jsonb_build_object('id', v_brand.id, 'name', v_brand.name, 'kind', 'brand', 'label', v_brand.name))
         || coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'kind', 'competitor', 'label', 'C' || x.rn) order by x.rn), '[]'::jsonb)
    into v_entities
  from (select mm.id, mm.name, row_number() over (order by mm.sort_order, mm.name) as rn from public.competitor_set_members mm where mm.competitor_set_id = v_set.id) x;

  -- AI: același numitor (răspunsurile valide ale brandului) pentru toate cele patru entități.
  v_ai := private.brand_source_connected(p_brand_id, 'seomonitor');
  select count(*) filter (where s.status <> 'technical_error') into v_valid from private.ai_assistant_scope(p_brand_id, p_start, p_end) s;
  v_status := case when not v_ai then 'not_connected' when coalesce(v_valid, 0) = 0 then 'unavailable' when v_valid < 50 then 'insufficient_sample' else 'ok' end;

  -- Brandul.
  select count(*) filter (where s.status = 'brand_present'),
         count(*) filter (where s.status <> 'technical_error' and exists (
           select 1 from public.ai_citations c where c.brand_id = p_brand_id and c.engine = s.engine and c.keyword_id = s.keyword_id
             and c.crawl_at = s.crawl_at and c.device = s.device and c.is_own_domain))
    into v_num, v_cit from private.ai_assistant_scope(p_brand_id, p_start, p_end) s;
  v_ai_cells := v_ai_cells || jsonb_build_object(p_brand_id::text, jsonb_build_object('value', case when v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_num, v_valid, 100) end, 'unit', 'percent', 'status', v_status, 'coverage', null, 'reason', null));
  v_cit_cells := v_cit_cells || jsonb_build_object(p_brand_id::text, jsonb_build_object('value', case when v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_cit, v_valid, 100) end, 'unit', 'percent', 'status', v_status, 'coverage', null, 'reason', null));

  -- Competitorii: prezențe din observațiile de competiție, citări pe domeniul lor, în aceleași răspunsuri valide.
  for m in select mm.id, mm.domain from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    select count(distinct (o.engine, o.keyword_id, o.crawl_at, o.device)) into v_num
    from public.ai_brand_observations o
    join private.ai_assistant_scope(p_brand_id, p_start, p_end) s on s.engine = o.engine and s.keyword_id = o.keyword_id and s.crawl_at = o.crawl_at and s.device = o.device
    where o.brand_id = p_brand_id and m.domain is not null and o.observed_domain = m.domain and o.present and s.status <> 'technical_error';
    select count(distinct (c.engine, c.keyword_id, c.crawl_at, c.device)) into v_cit
    from public.ai_citations c
    join private.ai_assistant_scope(p_brand_id, p_start, p_end) s on s.engine = c.engine and s.keyword_id = c.keyword_id and s.crawl_at = c.crawl_at and s.device = c.device
    where c.brand_id = p_brand_id and m.domain is not null and s.status <> 'technical_error'
      and lower(regexp_replace(substring(c.url from '^[a-z]+://([^/?#]+)'), '^www\.', '')) in (m.domain, 'www.' || m.domain)
         or (c.brand_id = p_brand_id and m.domain is not null and s.status <> 'technical_error' and lower(substring(c.url from '^[a-z]+://([^/?#]+)')) like '%.' || m.domain);
    v_ai_cells := v_ai_cells || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when m.domain is null or v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_num, v_valid, 100) end,
      'unit', 'percent', 'status', case when m.domain is null then 'unavailable' else v_status end, 'coverage', null,
      'reason', case when m.domain is null then 'Competitorul nu are domeniu în setul de competitori.' end));
    v_cit_cells := v_cit_cells || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when m.domain is null or v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_cit, v_valid, 100) end,
      'unit', 'percent', 'status', case when m.domain is null then 'unavailable' else v_status end, 'coverage', null,
      'reason', case when m.domain is null then 'Competitorul nu are domeniu în setul de competitori.' end));
  end loop;

  -- Rânduri fără date pentru o parte din entități: N/A cu motiv.
  v_na := jsonb_build_object('value', null, 'unit', 'percent', 'status', 'unavailable', 'coverage', null);
  select jsonb_object_agg(e ->> 'id', v_na || jsonb_build_object('reason', 'Colectarea nu marchează recomandarea explicită a unui brand.'))
    into v_rec_cells from jsonb_array_elements(v_entities) e;

  v_seo_top := private.competition_registry_cell(v_brand.tenant_id, p_brand_id, 'seomonitor_keywords_top10', p_start, p_end, p_kind, '{"device": "desktop"}');
  v_seo_vis := private.competition_registry_cell(v_brand.tenant_id, p_brand_id, 'seomonitor_visibility_latest', p_start, p_end, p_kind, '{"device": "desktop"}');
  -- Deciziile AF: brandul din registru (mentions_count v2, doar română), ca și competitorii.
  v_listen := private.competition_registry_cell(v_brand.tenant_id, p_brand_id, 'mentions_count', p_start, p_end, p_kind, '{}');
  v_social := jsonb_build_object('value', (select metrics.ratio(count(*)::numeric, greatest((p_end - p_start + 1)::numeric / 7, 1)) from public.social_posts sp
                                           where sp.brand_id = p_brand_id and sp.published_at >= (p_start::timestamp at time zone 'Europe/Bucharest')
                                             and sp.published_at < ((p_end + 1)::timestamp at time zone 'Europe/Bucharest')),
                                 'unit', 'count', 'coverage', null, 'reason', null,
                                 'status', case when private.brand_source_connected(p_brand_id, 'planable_analytics') then 'ok' else 'not_connected' end);
  if v_social ->> 'status' = 'not_connected' then v_social := v_social || jsonb_build_object('value', null); end if;

  -- Social public pe competitori (Y-13): Planable Competitors. Brandul: ritmul din postările lui (ca mai sus), urmăritorii din
  -- social_daily (suma, pe conturi, a ultimei valori din perioadă, ca în ecranul Social) și interacțiunile pe postare ale paginii
  -- proprii din aceeași comparație Planable ca a competitorilor.
  v_cs := private.competitor_social(p_brand_id, v_set.id, p_start, p_end);
  v_cad_cells := jsonb_build_object(p_brand_id::text, v_social);
  v_fol_cells := jsonb_build_object(p_brand_id::text, case
    when not private.brand_source_connected(p_brand_id, 'planable_analytics') then jsonb_build_object('value', null, 'unit', 'count', 'status', 'not_connected', 'coverage', null, 'reason', null)
    else (select jsonb_build_object('value', sum(l.followers), 'unit', 'count', 'status', case when count(*) = 0 then 'unavailable' else 'ok' end, 'coverage', null,
                                    'reason', case when count(*) = 0 then 'Niciun cont al brandului nu are urmăritori raportați în perioadă.' end)
          from (select distinct on (sd.platform, sd.account_id) sd.followers from public.social_daily sd
                where sd.brand_id = p_brand_id and sd.date between p_start and p_end and sd.followers is not null
                order by sd.platform, sd.account_id, sd.date desc) l)
  end);
  select sum(d.posts), sum(d.engagement) into v_own_posts, v_own_eng from public.competitor_social_daily d
  where d.brand_id = p_brand_id and d.is_own and d.date between p_start and p_end;
  v_ipp_cells := jsonb_build_object(p_brand_id::text, case
    when not exists (select 1 from public.competitor_trackers t where t.brand_id = p_brand_id and t.source = 'planable_competitors')
      then jsonb_build_object('value', null, 'unit', 'count', 'status', 'not_connected', 'coverage', null, 'reason', 'Comparația cu profilurile publice ale competitorilor nu a fost încă colectată.')
    when coalesce(v_own_posts, 0) = 0 then jsonb_build_object('value', null, 'unit', 'count', 'status', case when v_own_posts = 0 then 'base_zero' else 'unavailable' end, 'coverage', null,
      'reason', 'Pagina proprie nu are postări în comparația din perioadă.')
    else jsonb_build_object('value', metrics.ratio(v_own_eng, v_own_posts), 'unit', 'count', 'status', 'ok', 'coverage', null, 'reason', null)
  end);
  for m in select mm.id from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    v_c := v_cs -> m.id::text;
    v_cad_cells := v_cad_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', v_c -> 'posts_per_week', 'unit', 'count', 'status', v_c ->> 'status', 'coverage', v_c -> 'coverage', 'reason', v_c ->> 'reason'));
    v_fol_cells := v_fol_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', v_c -> 'followers', 'unit', 'count', 'status', v_c ->> 'status', 'coverage', v_c -> 'coverage', 'reason', v_c ->> 'reason'));
    v_ipp_cells := v_ipp_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', v_c -> 'interactions_per_post', 'unit', 'count',
      'status', case when v_c ->> 'status' in ('ok', 'partial') and jsonb_typeof(v_c -> 'interactions_per_post') <> 'number' then 'base_zero' else v_c ->> 'status' end,
      'coverage', v_c -> 'coverage',
      'reason', case when v_c ->> 'status' in ('ok', 'partial') and jsonb_typeof(v_c -> 'interactions_per_post') <> 'number' then 'Nicio postare a competitorului în perioadă.' else v_c ->> 'reason' end));
  end loop;

  -- Listening pe competitori (Y-3): mențiunile cuvintelor Planable de tip „competitor” atribuite competitorului (lista lui sau
  -- numele lui), publicate în perioadă (Europe/Bucharest). O mențiune găsită de două cuvinte ale aceluiași competitor se numără o dată.
  -- Acoperirea: zilele perioadei pe care colectarea le-a citit pentru toate cuvintele competitorului.
  v_ml_connected := exists (select 1 from public.competitor_trackers t where t.brand_id = p_brand_id and t.source = 'planable_listening');
  v_ml_cells := v_ml_cells || jsonb_build_object(p_brand_id::text, v_listen);
  for m in select mm.id, mm.name, mm.listening_keywords from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    v_words := case when cardinality(m.listening_keywords) > 0 then m.listening_keywords else array[m.name] end;
    select count(*), max(t.covered_from), min(t.covered_to), coalesce(bool_and(t.complete), false), coalesce(array_agg(t.external_id), '{}')
      into v_n, v_cfrom, v_cto, v_complete, v_ids
    from public.competitor_trackers t
    where t.brand_id = p_brand_id and t.source = 'planable_listening'
      and lower(btrim(t.label)) in (select lower(btrim(w)) from unnest(v_words) w);
    if not v_ml_connected then
      v_ml_cells := v_ml_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', null, 'unit', 'count', 'status', 'not_connected', 'coverage', null,
        'reason', 'Mențiunile competitorilor nu au fost încă colectate (cuvinte urmărite de tip „competitor”).'));
      continue;
    end if;
    if v_n = 0 then
      v_ml_cells := v_ml_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', null, 'unit', 'count', 'status', 'unavailable', 'coverage', null,
        'reason', 'Niciun cuvânt urmărit de tip „competitor” nu corespunde competitorului (căutat: ' || array_to_string(v_words, ', ') || ').'));
      continue;
    end if;
    v_cov_days := greatest(0, least(p_end, v_cto) - greatest(p_start, coalesce(v_cfrom, p_start)) + 1);
    v_cov := round(v_cov_days::numeric / v_days, 4);
    select count(distinct cm.native_id) into v_num from public.competitor_mentions cm
    where cm.brand_id = p_brand_id and cm.keyword_id = any (v_ids) and cm.published_at >= v_from_ts and cm.published_at < v_to_ts
      and not metrics.mention_other_language(null, cm.language_detected);
    v_reason := case
      when v_cov_days = 0 then 'Perioada e în afara zilelor colectate pentru acest competitor (' || coalesce(to_char(v_cfrom, 'DD.MM.YYYY'), '…') || ' – ' || to_char(v_cto, 'DD.MM.YYYY') || ').'
      when v_cov < 1 then 'Mențiunile competitorului sunt colectate doar pentru ' || coalesce(to_char(v_cfrom, 'DD.MM.YYYY'), '…') || ' – ' || to_char(v_cto, 'DD.MM.YYYY') || '.'
      when not v_complete then 'Ultima colectare nu a citit toate mențiunile competitorului.'
    end;
    v_ml_cells := v_ml_cells || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when v_cov_days = 0 then null else v_num end, 'unit', 'count',
      'status', case when v_cov_days = 0 then 'unavailable' when v_cov < 1 or not v_complete then 'partial' else 'ok' end,
      'coverage', v_cov, 'reason', v_reason));
  end loop;

  -- Share of voice în mențiuni: mențiunile entității / mențiunile tuturor entităților din tabel, aceeași perioadă și aceeași sursă.
  -- Cere toți competitorii completi (altfel cota s-ar împărți la un total incomplet) și o valoare pentru brand. Celula brandului
  -- e cea din registru, unde o zi fără mențiuni nu e confirmată de sursă, deci e de obicei „parțială”: cota preia starea ei.
  select bool_and(c.value ->> 'status' = 'ok'), sum((c.value ->> 'value')::numeric) into v_all_ok, v_total
  from jsonb_each(v_ml_cells) c where c.key <> p_brand_id::text;
  v_all_ok := coalesce(v_all_ok, false) and v_listen ->> 'status' in ('ok', 'partial') and jsonb_typeof(v_listen -> 'value') = 'number';
  v_total := coalesce(v_total, 0) + case when v_all_ok then (v_listen ->> 'value')::numeric else 0 end;
  for v_e in select value from jsonb_array_elements(v_entities) loop
    v_sov_cells := v_sov_cells || jsonb_build_object(v_e ->> 'id', case
      when not v_all_ok then jsonb_build_object('value', null, 'unit', 'percent', 'status', 'unavailable', 'coverage', null,
        'reason', 'Cota se calculează când mențiunile tuturor competitorilor sunt complete în perioadă și brandul are mențiuni colectate.')
      when v_total = 0 then jsonb_build_object('value', null, 'unit', 'percent', 'status', 'base_zero', 'coverage', null,
        'reason', 'Nicio mențiune în perioadă pentru brand și competitori.')
      else jsonb_build_object('value', metrics.ratio((v_ml_cells -> (v_e ->> 'id') ->> 'value')::numeric, v_total, 100), 'unit', 'percent',
        'status', v_listen ->> 'status', 'coverage', null,
        'reason', case when v_listen ->> 'status' = 'partial' then 'Mențiunile brandului sunt parțiale în registru: zilele fără mențiuni nu sunt confirmate de sursă.' end)
    end);
  end loop;

  -- Reclame (Y-5): creative-urile advertiserilor competitorului afișate în România, după intervalul declarat de Google.
  -- Acoperirea: până la ziua datelor celei mai vechi colectări dintre advertiserii lui (Google dă tot istoricul păstrat).
  v_ads_connected := exists (select 1 from public.competitor_trackers t where t.brand_id = p_brand_id and t.source = 'google_ads_transparency');
  v_ads_brand := jsonb_build_object('value', null, 'unit', 'count', 'status', 'unavailable', 'coverage', null,
    'reason', 'Reclamele brandului sunt în Paid media, din conturile proprii; din biblioteca publică de reclame Google se colectează doar competitorii.');
  v_ads_shown := jsonb_build_object(p_brand_id::text, v_ads_brand);
  v_ads_new := jsonb_build_object(p_brand_id::text, v_ads_brand);
  for m in select mm.id, mm.ads_advertiser_ids from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    v_reason := null;
    if not v_ads_connected then
      v_reason := 'Reclamele competitorilor nu au fost încă colectate (biblioteca publică de reclame Google).';
      v_status := 'not_connected';
    elsif cardinality(m.ads_advertiser_ids) = 0 then
      v_reason := 'Competitorul nu are ID de advertiser Google în setul de competitori.';
      v_status := 'unavailable';
    else
      select count(*), min(t.covered_to), coalesce(bool_and(t.complete), false) into v_n, v_cto, v_complete
      from public.competitor_trackers t
      where t.brand_id = p_brand_id and t.source = 'google_ads_transparency' and t.external_id = any (m.ads_advertiser_ids);
      if v_n = 0 then
        v_reason := 'ID-urile de advertiser ale competitorului nu au fost încă interogate; apar după următoarea colectare.';
        v_status := 'unavailable';
      else
        v_cov_days := greatest(0, least(p_end, v_cto) - p_start + 1);
        v_cov := round(v_cov_days::numeric / v_days, 4);
        if v_cov_days = 0 then
          v_reason := 'Perioada e după ultima colectare (date până la ' || to_char(v_cto, 'DD.MM.YYYY') || ').';
          v_status := 'unavailable';
        else
          v_status := case when v_cov < 1 or not v_complete or v_n < cardinality(m.ads_advertiser_ids) then 'partial' else 'ok' end;
          v_reason := case
            when v_n < cardinality(m.ads_advertiser_ids) then 'Nu toate ID-urile de advertiser ale competitorului au fost încă interogate.'
            when not v_complete then 'Ultima colectare nu a citit toate reclamele competitorului.'
            when v_cov < 1 then 'Date până la ' || to_char(v_cto, 'DD.MM.YYYY') || '.'
          end;
          select count(*) filter (where a.first_shown <= p_end and a.last_shown >= p_start),
                 count(*) filter (where a.first_shown between p_start and p_end)
            into v_num, v_new
          from public.competitor_ads a
          where a.brand_id = p_brand_id and a.source = 'google_ads_transparency' and a.region_code = 'RO'
            and a.advertiser_id = any (m.ads_advertiser_ids);
        end if;
      end if;
    end if;
    v_ads_shown := v_ads_shown || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when v_status in ('ok', 'partial') then v_num end, 'unit', 'count', 'status', v_status,
      'coverage', case when v_status in ('ok', 'partial') then v_cov end, 'reason', v_reason));
    v_ads_new := v_ads_new || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when v_status in ('ok', 'partial') then v_new end, 'unit', 'count', 'status', v_status,
      'coverage', case when v_status in ('ok', 'partial') then v_cov end, 'reason', v_reason));
  end loop;

  return jsonb_build_object('has_set', true, 'entities', v_entities, 'set_version', v_set.version, 'effective_from', v_set.effective_from,
    'data_as_of', (select max(s.crawl_at) from private.ai_assistant_scope(p_brand_id, p_start, p_end) s),
    'groups', jsonb_build_array(
      jsonb_build_object('dimension', 'ai', 'title', 'Vizibilitate în AI', 'source', 'Răspunsuri AI', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'ai_mention_rate', 'label', 'Rata de mențiune', 'direction', 'higher_is_better',
          'definition', '100 × răspunsuri valide în care apare entitatea / răspunsuri valide (aceleași întrebări și platforme pentru toți).', 'cells', v_ai_cells),
        jsonb_build_object('key', 'ai_citation_rate', 'label', 'Rată de citare', 'direction', 'higher_is_better',
          'definition', '100 × răspunsuri valide care citează domeniul entității / răspunsuri valide.', 'cells', v_cit_cells),
        jsonb_build_object('key', 'ai_recommendation_rate', 'label', 'Rata de recomandare', 'direction', 'higher_is_better',
          'definition', '100 × răspunsuri valide care recomandă explicit entitatea / răspunsuri valide.', 'cells', v_rec_cells))),
      jsonb_build_object('dimension', 'seo', 'title', 'Căutări și SEO', 'source', 'Poziții în căutări', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'seomonitor_keywords_top10', 'label', 'Cuvinte în Top 10 (desktop)', 'direction', 'higher_is_better',
          'definition', 'Cuvinte-cheie urmărite cu poziția 1–10 la ultima observație.',
          'cells', (select jsonb_object_agg(e ->> 'id', case when e ->> 'kind' = 'brand' then v_seo_top else v_na || jsonb_build_object('unit', 'count', 'reason', 'Pozițiile organice ale competitorilor nu sunt colectate.') end) from jsonb_array_elements(v_entities) e)),
        jsonb_build_object('key', 'seomonitor_visibility_latest', 'label', 'Vizibilitate (desktop)', 'direction', 'higher_is_better',
          'definition', 'Scorul de vizibilitate pe cuvintele-cheie urmărite, la ultima observație.',
          'cells', (select jsonb_object_agg(e ->> 'id', case when e ->> 'kind' = 'brand' then v_seo_vis else v_na || jsonb_build_object('unit', 'score', 'reason', 'Vizibilitatea competitorilor nu e colectată.') end) from jsonb_array_elements(v_entities) e)))),
      jsonb_build_object('dimension', 'social', 'title', 'Social media', 'source', 'Profiluri publice', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'social_cadence', 'label', 'Postări pe săptămână', 'direction', 'neutral',
          'definition', 'Postări publicate în perioadă / numărul de săptămâni ale perioadei (pentru competitori, ale zilelor colectate din profilurile lor publice).',
          'cells', v_cad_cells),
        jsonb_build_object('key', 'social_followers', 'label', 'Urmăritori', 'direction', 'higher_is_better',
          'definition', 'Suma, pe conturi sau profiluri, a ultimei valori a urmăritorilor din perioadă.',
          'cells', v_fol_cells),
        jsonb_build_object('key', 'social_interactions_per_post', 'label', 'Interacțiuni pe postare', 'direction', 'higher_is_better',
          'definition', 'Interacțiunile postărilor publicate în perioadă / postările din perioadă, din comparația profilurilor publice. Interacțiunile competitorilor sunt colectate din pagina publică, iar ale paginii proprii sunt raportate de platformă.',
          'cells', v_ipp_cells))),
      jsonb_build_object('dimension', 'listening', 'title', 'Social listening', 'source', 'Mențiuni', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'mentions_count', 'label', 'Mențiuni', 'direction', 'neutral',
          'definition', 'Mențiuni distincte publicate în perioadă: pentru brand, ale cuvintelor de tip „brand”; pentru competitori, ale cuvintelor de tip „competitor” atribuite lor în set.',
          'cells', v_ml_cells),
        jsonb_build_object('key', 'mentions_sov', 'label', 'Cota de voce (mențiuni)', 'direction', 'higher_is_better',
          'definition', '100 × mențiunile entității / mențiunile brandului și ale tuturor competitorilor din set, în aceeași perioadă. Doar când toate sunt complete.',
          'cells', v_sov_cells))),
      jsonb_build_object('dimension', 'ads', 'title', 'Reclame Google', 'source', 'Biblioteca publică de reclame Google (România)', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'ads_shown', 'label', 'Reclame afișate', 'direction', 'neutral',
          'definition', 'Reclame (creative) distincte ale advertiserilor competitorului pe care Google le declară afișate în România cel puțin o zi din perioadă. Nu arată buget, reach sau eficiență.',
          'cells', v_ads_shown),
        jsonb_build_object('key', 'ads_new', 'label', 'Reclame noi', 'direction', 'neutral',
          'definition', 'Reclame a căror primă afișare în România, declarată de Google, cade în perioadă.',
          'cells', v_ads_new)))
    ));
end;
$function$
;
CREATE OR REPLACE FUNCTION private.competitor_social(p_brand_id uuid, p_set uuid, p_start date, p_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  m         record;
  v_out     jsonb := '{}'::jsonb;
  v_ids     text[];
  v_n       bigint;
  v_from    date;
  v_to      date;
  v_complete boolean;
  v_days    integer;
  v_cov     numeric;
  v_posts   numeric;
  v_eng     numeric;
  v_fol     numeric;
  v_asof    date;
  v_reason  text;
  v_status  text;
  v_any     boolean := exists (select 1 from public.competitor_trackers t where t.brand_id = p_brand_id and t.source = 'planable_competitors');
begin
  for m in select mm.id, mm.name, mm.social_handles from public.competitor_set_members mm where mm.competitor_set_id = p_set loop
    if not v_any then
      v_out := v_out || jsonb_build_object(m.id::text, jsonb_build_object('status', 'not_connected', 'coverage', null, 'as_of', null,
        'posts_per_week', null, 'followers', null, 'interactions_per_post', null,
        'reason', 'Profilurile competitorilor nu au fost încă colectate.'));
      continue;
    end if;
    select count(*), max(t.covered_from), min(t.covered_to), coalesce(bool_and(t.complete), false), coalesce(array_agg(t.external_id), '{}')
      into v_n, v_from, v_to, v_complete, v_ids
    from public.competitor_trackers t
    where t.brand_id = p_brand_id and t.source = 'planable_competitors'
      and (lower(t.label) = any (m.social_handles)
           or (cardinality(m.social_handles) = 0 and regexp_replace(lower(translate(m.name, 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g')
               in (regexp_replace(lower(translate(coalesce(t.display_name, ''), 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g'),
                   regexp_replace(lower(translate(coalesce(t.label, ''), 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g'))));
    if v_n = 0 then
      v_out := v_out || jsonb_build_object(m.id::text, jsonb_build_object('status', 'unavailable', 'coverage', null, 'as_of', null,
        'posts_per_week', null, 'followers', null, 'interactions_per_post', null,
        'reason', 'Niciun profil urmărit nu corespunde competitorului (căutat: '
                  || case when cardinality(m.social_handles) > 0 then array_to_string(m.social_handles, ', ') else m.name end || ').'));
      continue;
    end if;
    v_days := greatest(0, least(p_end, v_to) - greatest(p_start, coalesce(v_from, p_start)) + 1);
    v_cov := round(v_days::numeric / (p_end - p_start + 1), 4);
    select sum(d.posts), sum(d.engagement), max(d.date) into v_posts, v_eng, v_asof
    from public.competitor_social_daily d
    where d.brand_id = p_brand_id and not d.is_own and d.profile_id = any (v_ids) and d.date between p_start and p_end;
    select sum(l.followers) into v_fol from (
      select distinct on (d.profile_id) d.followers from public.competitor_social_daily d
      where d.brand_id = p_brand_id and not d.is_own and d.profile_id = any (v_ids) and d.date between p_start and p_end and d.followers is not null
      order by d.profile_id, d.date desc) l;
    v_status := case when v_days = 0 then 'unavailable' when v_cov < 1 or not v_complete then 'partial' else 'ok' end;
    v_reason := case
      when v_days = 0 then 'Perioada e în afara zilelor colectate pentru acest competitor (' || coalesce(to_char(v_from, 'DD.MM.YYYY'), '…') || ' – ' || to_char(v_to, 'DD.MM.YYYY') || ').'
      when v_cov < 1 then 'Profilurile competitorului sunt colectate doar pentru ' || coalesce(to_char(v_from, 'DD.MM.YYYY'), '…') || ' – ' || to_char(v_to, 'DD.MM.YYYY') || '.'
      when not v_complete then 'Ultima colectare nu a citit toate zilele competitorului.'
    end;
    v_out := v_out || jsonb_build_object(m.id::text, jsonb_build_object('status', v_status, 'coverage', case when v_days > 0 then v_cov end,
      'as_of', v_asof, 'reason', v_reason,
      -- Ritmul pe zilele acoperite: o perioadă colectată parțial nu se împarte la săptămâni necolectate.
      'posts_per_week', case when v_days > 0 and v_posts is not null then metrics.ratio(v_posts, greatest(v_days::numeric / 7, 1)) end,
      'followers', case when v_days > 0 then v_fol end,
      'interactions_per_post', case when v_days > 0 and v_posts > 0 then metrics.ratio(v_eng, v_posts) end));
  end loop;
  return v_out;
end;
$function$
;
