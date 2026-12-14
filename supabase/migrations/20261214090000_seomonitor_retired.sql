-- CF: SEOmonitor iese din produs; pozițiile din căutări vor veni din SE Ranking, iar răspunsurile AI din SE Visible
-- (cererea proprietarului produsului, 14 dec. 2026).
--
-- Ce face migrația:
--   1. Registrul: cele zece metrici care aveau sursa `seomonitor` primesc o versiune nouă, identică în afară de sursă:
--      `seranking` pentru poziții și vizibilitate, `sevisible` pentru răspunsurile AI. Cheile metricilor rămân.
--   2. `private.brand_source_connected`: pozițiile și răspunsurile AI sunt „conectate” dacă brandul are o conexiune activă
--      la sursa nouă SAU date deja colectate. Istoricul adunat din SEOmonitor rămâne vizibil în pagini, ca arhivă.
--   3. Cititorii paginilor cer sursa nouă (`seranking` sau `sevisible`) în locul celei vechi. Corpul fiecărei funcții e
--      cel din baza de date, cu un singur text înlocuit (ca în 20261204140000_mention_reviews.sql).
--   4. Vederile de stare (`source_dataset_days`, `source_status`, `source_freshness`) și `brand_data_status` numesc
--      sursele noi. O sursă nouă e conectată ca GA4 și Search Console: cheia contului la nivel de client
--      (`seranking_account`), proiectul la nivel de brand (`seranking`, respectiv `sevisible`).
--   5. Conexiunile SEOmonitor ale clienților reali se arhivează, iar tokenurile lor se șterg din Vault.
--   6. Contul demonstrativ (decizia CA): conexiunea și rulările lui poartă numele surselor noi.
--
-- Nimic din datele colectate nu se șterge: `rank_observations`, `ai_answers`, tabelele `seomonitor_*` și rulările vechi
-- din `sync_runs` (cu `source = 'seomonitor'`) rămân neatinse.
-- Decizia: docs/decisions.md, CF. Contracte: docs/contracts/data-status.md, docs/contracts/refresh.md,
-- docs/contracts/demo-tenant.md, docs/contracts/seomonitor.md (arhivă).

-- 1. Registrul --------------------------------------------------------------------------------------------------------------------
-- Rânduri explicite (nu o copie prin SELECT), ca testul care compară previzualizarea aplicației cu registrul să le poată
-- citi din migrație. Garda de mai jos verifică că fiecare diferă de versiunea precedentă doar prin sursă.
insert into public.metric_definitions
  (metric_key, version, name_ro, tech_label, help_ro, formula_ro, unit, primary_source, aggregation, multiplier, weight_basis,
   aggregation_label, direction, min_sample, freshness_grace_days, lifecycle, lifecycle_note, valid_from, doc_ref)
values
  ('ai_mention_rate', 5, 'AI Mention Rate', null, 'În câte răspunsuri valide, din setul de întrebări urmărit, apare brandul.',
   '100 × răspunsuri valide ale asistenților AI (ChatGPT, Gemini, Perplexity) cu brandul menționat / toate răspunsurile lor valide (refuzurile intră la numitor; erorile tehnice nu). Google AI Overviews se raportează separat.',
   'percent', 'sevisible', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Forma răspunsurilor AI e derivată din documentația colectării; se confirmă la prima rulare reală.', '2026-12-14', 'docs/metrics/registry.md#ai_mention_rate'),
  ('ai_overviews_mention_rate', 4, 'AI Overviews: Mention Rate', null, 'Mention rate doar în rezumatele AI din Google.',
   '100 × Google AI Overviews valide în care apare brandul / toate AI Overviews valide colectate (desktop și mobil). Suprafață de căutare, separată de asistenții AI.',
   'percent', 'sevisible', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Colectarea AI Overviews depinde de o opțiune a abonamentului de colectare; se confirmă la prima rulare reală.', '2026-12-14', 'docs/metrics/registry.md#ai_overviews_mention_rate'),
  ('ai_owned_citation_rate', 4, 'Citarea site-ului propriu', 'Owned Citation Rate', 'În câte răspunsuri valide este citată ca sursă o pagină a brandului.',
   '100 × răspunsuri valide ale asistenților AI cu cel puțin o citare a domeniului propriu / răspunsurile lor valide. Google AI Overviews nu intră.',
   'percent', 'sevisible', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Citare eligibilă = URL pe domeniul brandului (sau subdomeniu); se confirmă la prima rulare reală.', '2026-12-14', 'docs/metrics/registry.md#ai_owned_citation_rate'),
  ('ai_recommendation_rate', 4, 'AI Recommendation Rate', null, 'În câte răspunsuri valide brandul este recomandat, nu doar pomenit.',
   '100 × răspunsuri valide care recomandă explicit brandul / răspunsuri valide.',
   'percent', 'sevisible', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Colectarea nu oferă un semnal de recomandare explicită; fără observații până când există unul.', '2026-12-14', 'docs/metrics/registry.md#ai_recommendation_rate'),
  ('ai_sov', 5, 'Share of voice în AI', 'AI SoV în setul urmărit', 'Din toate mențiunile de brand din răspunsurile AI ale setului urmărit, cât revine brandului tău.',
   '100 × prezențele brandului / suma prezențelor brandului și ale competitorilor din setul în vigoare, maximum una per brand și răspuns, în răspunsurile asistenților AI. Google AI Overviews nu intră.',
   'percent', 'sevisible', 'ratio', 100, null, null, 'higher_is_better', 50, 7, 'draft', 'Prezențele competitorilor vin din aceeași colectare a răspunsurilor AI; potrivirea se face pe domeniul din setul de competitori.', '2026-12-14', 'docs/metrics/registry.md#ai_sov'),
  ('ai_valid_answers', 4, 'Răspunsuri AI valide', null, 'Răspunsurile colectate și validate în perioadă. Toate ratele se calculează din acest număr.',
   'Numărul de răspunsuri ale asistenților AI colectate fără eroare tehnică (inclusiv refuzurile valide); suma zilelor de colectare. Google AI Overviews nu intră.',
   'count', 'sevisible', 'sum', 1, null, null, 'neutral', null, 7, 'draft', 'Ritm săptămânal: zilele dintre colectări sunt acoperite de colectarea din ultimele 7 zile.', '2026-12-14', 'docs/metrics/registry.md#ai_valid_answers'),
  ('seomonitor_keywords_top10', 3, 'Cuvinte în Top 10', 'Keywords Top 10', 'Cuvinte urmărite pe care site-ul este pe prima pagină.',
   'Numărul de cuvinte-cheie urmărite cu poziția 1–10 la ultima observație din perioadă. Cuvintele fără poziție nu primesc una artificială.',
   'count', 'seranking', 'last_observation', 1, null, 'ultima observație', 'higher_is_better', null, 7, 'active', null, '2026-12-14', 'docs/metrics/registry.md#seomonitor_keywords_top10'),
  ('seomonitor_keywords_top3', 3, 'Cuvinte în Top 3', 'Keywords Top 3', 'Cuvinte urmărite pe care site-ul este în primele trei rezultate.',
   'Numărul de cuvinte-cheie urmărite cu poziția 1–3 la ultima observație din perioadă. Cuvintele fără poziție nu primesc una artificială.',
   'count', 'seranking', 'last_observation', 1, null, 'ultima observație', 'higher_is_better', null, 7, 'active', null, '2026-12-14', 'docs/metrics/registry.md#seomonitor_keywords_top3'),
  ('seomonitor_visibility', 3, 'Vizibilitate în căutări (medie în perioadă)', 'Visibility', 'Scorul de vizibilitate pe cuvintele urmărite, ca medie a perioadei.',
   'Scorul de vizibilitate pe cuvintele-cheie urmărite, medie în perioadă ponderată cu zilele acoperite de fiecare observație; nu se însumează.',
   'score', 'seranking', 'weighted_mean', 1, 'days_covered', 'medie în perioadă', 'higher_is_better', null, 7, 'draft', 'Unitatea (procent sau scor) se confirmă pe datele primite.', '2026-12-14', 'docs/metrics/registry.md#seomonitor_visibility'),
  ('seomonitor_visibility_latest', 3, 'Vizibilitate în căutări', 'Visibility', 'Scorul de vizibilitate pe cuvintele urmărite, la ultima observație din perioadă.',
   'Ultima valoare a scorului de vizibilitate pe cuvintele-cheie urmărite, până la sfârșitul perioadei.',
   'score', 'seranking', 'last_observation', 1, null, 'ultima observație', 'higher_is_better', null, 7, 'draft', 'Unitatea (procent sau scor) se confirmă pe datele primite.', '2026-12-14', 'docs/metrics/registry.md#seomonitor_visibility_latest');

-- Garda: exact cele zece metrici au versiune nouă, care diferă de precedenta doar prin sursă, versiune și dată; nicio
-- definiție curentă nu mai are sursa veche.
do $$
declare
  v_keys text[];
  v_diff integer;
begin
  select array_agg(d.metric_key || ':' || d.version || ':' || d.primary_source order by d.metric_key collate "C") into v_keys
  from public.metric_definitions_current d where d.primary_source in ('seranking', 'sevisible');
  if v_keys is distinct from array[
    'ai_mention_rate:5:sevisible', 'ai_overviews_mention_rate:4:sevisible', 'ai_owned_citation_rate:4:sevisible',
    'ai_recommendation_rate:4:sevisible', 'ai_sov:5:sevisible', 'ai_valid_answers:4:sevisible',
    'seomonitor_keywords_top10:3:seranking', 'seomonitor_keywords_top3:3:seranking',
    'seomonitor_visibility:3:seranking', 'seomonitor_visibility_latest:3:seranking'] then
    raise exception 'Versiunile curente pentru poziții și răspunsuri AI nu sunt cele așteptate: %', v_keys;
  end if;
  select count(*) into v_diff
  from public.metric_definitions_current n
  join public.metric_definitions o on o.metric_key = n.metric_key and o.version = n.version - 1
  where n.primary_source in ('seranking', 'sevisible')
    and ((to_jsonb(n) - '{version,primary_source,valid_from,created_at}'::text[])
         <> (to_jsonb(o) - '{version,primary_source,valid_from,created_at}'::text[])
         or o.primary_source <> 'seomonitor');
  if v_diff <> 0 then
    raise exception 'Versiunea nouă a % metrici diferă de precedenta și prin altceva decât sursa', v_diff;
  end if;
  if exists (select 1 from public.metric_definitions_current where primary_source = 'seomonitor') then
    raise exception 'O definiție curentă mai are sursa seomonitor';
  end if;
end;
$$;

-- 2. Poarta de conexiune ----------------------------------------------------------------------------------------------------------
-- Pozițiile și răspunsurile AI: o conexiune activă a brandului la sursa nouă sau date deja colectate. Arhiva nu depinde
-- de nicio conexiune: după oprirea SEOmonitor, paginile arată în continuare istoricul.
create or replace function private.brand_source_connected(p_brand_id uuid, p_source text)
returns boolean
language sql
stable security definer
set search_path = ''
as $$
  select private.has_brand_access(p_brand_id) and exists (
    select 1 from public.brands b
    where b.id = p_brand_id
      and case
        when p_source in ('ga4', 'gsc', 'clarity') then exists (
          select 1 from public.source_connections c
          where c.tenant_id = b.tenant_id and c.brand_id = b.id and c.provider = p_source and c.status = 'active')
        when p_source = 'seranking' then exists (
          select 1 from public.source_connections c
          where c.tenant_id = b.tenant_id and c.brand_id = b.id and c.provider = 'seranking' and c.status = 'active')
        or exists (
          select 1 from public.rank_observations r where r.tenant_id = b.tenant_id and r.brand_id = b.id)
        when p_source = 'sevisible' then exists (
          select 1 from public.source_connections c
          where c.tenant_id = b.tenant_id and c.brand_id = b.id and c.provider = 'sevisible' and c.status = 'active')
        or exists (
          select 1 from public.ai_answers a where a.tenant_id = b.tenant_id and a.brand_id = b.id)
        else exists (
          select 1 from public.import_batches ib
          where ib.tenant_id = b.tenant_id and ib.brand_id = b.id and ib.source = p_source and ib.status = 'imported')
        or exists (
          select 1 from public.sync_runs r
          where r.tenant_id = b.tenant_id and r.brand_id = b.id and r.source = p_source and r.status in ('succeeded', 'partial'))
      end
  );
$$;
comment on function private.brand_source_connected(uuid, text) is
  'Brandul are sursa conectată? GA4, Search Console, Clarity: conexiune activă a brandului. Poziții (seranking) și răspunsuri AI (sevisible): conexiune activă sau date deja colectate, ca arhiva să rămână vizibilă (decizia CF). Restul: un import sau o rulare reușită.';

-- 3. Cititorii paginilor ----------------------------------------------------------------------------------------------------------
-- Fiecare funcție are o singură verificare de conexiune; în ea se schimbă doar numele sursei.
do $$
declare
  v_old constant text := $q$private.brand_source_connected(p_brand_id, 'seomonitor')$q$;
  r record;
  v_def text;
begin
  for r in
    select * from (values
      ('public.brand_ai_answers(uuid, date, date, text, text, integer, integer)', 'sevisible'),
      ('public.brand_ai_cited_sources(uuid, date, date, text, text, text)', 'sevisible'),
      ('public.brand_ai_domain_types(uuid)', 'sevisible'),
      ('public.brand_ai_engines(uuid, date, date, text, text)', 'sevisible'),
      ('public.brand_ai_topic_matrix(uuid, date, date, text, text)', 'sevisible'),
      ('public.brand_ai_trends(uuid, date, date, text, text)', 'sevisible'),
      ('public.brand_competition(uuid, date, date, text)', 'sevisible'),
      ('public.brand_competition_channels(uuid, date, date)', 'sevisible'),
      ('public.brand_competition_gaps(uuid, date, date)', 'sevisible'),
      ('public.brand_rank_distribution(uuid, date, date, text)', 'seranking'),
      ('public.brand_search_keywords(uuid, date, date, text)', 'seranking'),
      ('public.brand_share_of_search(uuid, date)', 'seranking'),
      ('public.brand_terms_status(uuid)', 'seranking')
    ) f (signature, source)
  loop
    v_def := pg_get_functiondef(r.signature::regprocedure);
    if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
      raise exception '% nu are exact o verificare a conexiunii SEOmonitor', r.signature;
    end if;
    execute replace(v_def, v_old, format('private.brand_source_connected(p_brand_id, %L)', r.source));
  end loop;

  -- „Starea datelor”: cele două canale își schimbă doar sursa.
  v_def := pg_get_functiondef('public.brand_data_status(uuid)'::regprocedure);
  if position($q$values ('ai', 'ai_answers', 'seomonitor', 'week', 1),$q$ in v_def) = 0
     or position($q$('rank', 'search_rank', 'seomonitor', 'day', 2),$q$ in v_def) = 0 then
    raise exception 'brand_data_status nu mai are canalele așteptate';
  end if;
  execute replace(replace(v_def,
    $q$values ('ai', 'ai_answers', 'seomonitor', 'week', 1),$q$, $q$values ('ai', 'ai_answers', 'sevisible', 'week', 1),$q$),
    $q$('rank', 'search_rank', 'seomonitor', 'day', 2),$q$, $q$('rank', 'search_rank', 'seranking', 'day', 2),$q$);

  -- Garda: nicio funcție nu mai întreabă de conexiunea veche.
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind = 'f'
      and (position(v_old in pg_get_functiondef(p.oid)) > 0
           or position($q$'seomonitor', 'week'$q$ in pg_get_functiondef(p.oid)) > 0
           or position($q$'seomonitor', 'day'$q$ in pg_get_functiondef(p.oid)) > 0)) then
    raise exception 'O funcție mai verifică sursa seomonitor';
  end if;
end;
$$;

-- 4. Vederile de stare ------------------------------------------------------------------------------------------------------------
-- Zilele cu date: pozițiile sub `seranking` (arhiva și colectările viitoare stau în aceeași tabelă), răspunsurile AI
-- valide sub `sevisible`, din totalurile zilnice (decizia BM), nu din rândurile brute.
create or replace view public.source_dataset_days
with (security_invoker = true) as
select u.tenant_id, u.brand_id, u.source, u.date
from (
  select tenant_id, brand_id, 'ga4'::text as source, date
  from public.web_daily where window_days = 1 and sessions is not null
  group by tenant_id, brand_id, date
  union all
  select tenant_id, brand_id, 'gsc', date
  from public.search_daily where window_days = 1 and clicks is not null
  group by tenant_id, brand_id, date
  union all
  select tenant_id, brand_id, 'clarity', date
  from public.clarity_daily where dimension = 'all' and window_days = 1 and sessions is not null
  group by tenant_id, brand_id, date
  union all
  select tenant_id, brand_id, 'seranking', date
  from public.rank_observations
  group by tenant_id, brand_id, date
  union all
  select tenant_id, brand_id, 'sevisible', crawl_at
  from public.ai_answer_daily_current where valid > 0
  group by tenant_id, brand_id, crawl_at
  union all
  select tenant_id, brand_id, source, date
  from public.paid_daily where breakdown_signature = 'none' and spend is not null
  group by tenant_id, brand_id, source, date
  union all
  select tenant_id, brand_id, 'planable_analytics', date
  from public.social_daily
  group by tenant_id, brand_id, date
) u
where private.has_brand_role(u.brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]);

comment on view public.source_dataset_days is
  'Zilele cu date reale per brand și sursă (baza data_as_of și a acoperirii). Pozițiile apar sub seranking, răspunsurile AI valide sub sevisible, inclusiv arhiva dinaintea schimbării sursei (CF). Doar rolurile de agenție cu acces la brand; clientul nu vede nimic (AH).';

-- `source_status`: aceeași definiție ca în 20261205100000, cu două schimbări. (a) Sursele au o coloană internă,
-- `key_provider`: furnizorul cheii la nivel de client (GA4 și Search Console: `google_service_account`; SE Ranking și
-- SE Visible: `seranking_account`, o singură cheie pentru amândouă); Clarity își ține cheia pe conexiunea brandului.
-- (b) SEOmonitor și condiția lui de mapare a grupurilor dispar. Coloanele și ordinea lor rămân cele dinainte.
create or replace view public.source_status
with (security_invoker = true) as
with src (source, kind, key_provider) as (
  values ('ga4', 'api', 'google_service_account'), ('gsc', 'api', 'google_service_account'), ('clarity', 'api', null),
         ('seranking', 'api', 'seranking_account'), ('sevisible', 'api', 'seranking_account'),
         ('google_ads', 'csv', null), ('meta_ads', 'csv', null), ('tiktok_ads', 'csv', null),
         ('planable_analytics', 'csv', null), ('planable_listening', 'csv', null)
), today (d) as (
  select (now() at time zone 'Europe/Bucharest')::date
), base as (
  select b.tenant_id, b.id as brand_id, b.name as brand_name, s.source, s.kind, s.key_provider
  from public.brands b
  cross join src s
  where b.status = 'active'
    and private.has_brand_role(b.id, array['agency_admin', 'strategist', 'account']::public.membership_role[])
)
select
  x.tenant_id, x.brand_id, x.brand_name, x.source, x.kind,
  x.state,
  x.reason,
  x.connected,
  x.credential_status,
  x.last_run_at,
  x.last_run_status,
  x.last_run_rows,
  x.last_run_error_count,
  x.last_success_at,
  x.data_as_of,
  x.grace_days,
  x.expected_days,
  x.covered_days,
  case when x.kind = 'api' or x.source in ('google_ads', 'meta_ads', 'tiktok_ads', 'planable_analytics')
       then round(x.covered_days::numeric / x.expected_days, 4) end as coverage
from (
  select
    base.tenant_id, base.brand_id, base.brand_name, base.source, base.kind,
    cn.credential_status,
    case
      when base.kind = 'api' and cn.id is null then 'no_connection'
      when base.kind = 'api' and base.key_provider is not null and (g.id is null or g.credential_status = 'missing') then 'credential_missing'
      when base.kind = 'api' and base.key_provider is not null and g.credential_status = 'invalid' then 'credential_invalid'
      when base.kind = 'api' and base.key_provider is null and cn.credential_status = 'missing' then 'credential_missing'
      when base.kind = 'api' and base.key_provider is null and cn.credential_status = 'invalid' then 'credential_invalid'
      when base.kind = 'csv' and ib.last_at is null then 'no_import'
    end as reason,
    case
      when base.kind = 'api' then cn.id is not null
        and (case when base.key_provider is not null then g.id is not null and g.credential_status in ('unverified', 'valid')
                  else cn.credential_status in ('unverified', 'valid') end)
      else ib.last_at is not null
    end as connected,
    coalesce(lr.created_at, ib.last_at) as last_run_at,
    case when base.kind = 'api' then lr.status when ib.last_at is not null then ib.status end as last_run_status,
    case when base.kind = 'api' then lr.rows_written else ib.rows end as last_run_rows,
    lr.error_count as last_run_error_count,
    case when base.kind = 'api' then ls.last_ok else ib.last_at end as last_success_at,
    dd.data_as_of,
    coalesce((select max(m.freshness_grace_days) from public.metric_definitions_current m where m.primary_source = base.source), 14) as grace_days,
    35 as expected_days,
    coalesce(dd.covered_days, 0)::integer as covered_days,
    case
      when base.kind = 'api' and cn.id is null then 'not_connected'
      when base.kind = 'api' and base.key_provider is not null and (g.id is null or g.credential_status = 'missing') then 'not_connected'
      when base.kind = 'api' and base.key_provider is null and cn.credential_status = 'missing' then 'not_connected'
      when base.kind = 'csv' and ib.last_at is null then 'not_connected'
      when base.kind = 'api' and ((base.key_provider is not null and g.credential_status = 'invalid') or cn.credential_status = 'invalid') then 'error'
      when base.kind = 'api' and lr.status = 'failed' then 'error'
      when base.kind = 'api' and lr.status = 'partial' then 'partial'
      when dd.data_as_of is null then 'no_data'
      when dd.data_as_of < (select d from today) - 1 - coalesce((select max(m.freshness_grace_days) from public.metric_definitions_current m where m.primary_source = base.source), 14) then 'stale'
      else 'ok'
    end as state
  from base
  left join lateral (
    select c.id, c.credential_status from public.source_connections c
    where base.kind = 'api' and c.tenant_id = base.tenant_id and c.provider = base.source and c.status = 'active'
      and c.brand_id = base.brand_id
    limit 1
  ) cn on true
  left join lateral (
    select c.id, c.credential_status from public.source_connections c
    where base.key_provider is not null and c.tenant_id = base.tenant_id and c.provider = base.key_provider
      and c.brand_id is null and c.status = 'active'
    limit 1
  ) g on true
  left join lateral (
    select r.status, r.rows_written, r.created_at, jsonb_array_length(r.errors) as error_count
    from public.sync_runs r
    where base.kind = 'api' and r.tenant_id = base.tenant_id and r.brand_id = base.brand_id and r.source = base.source
    order by r.created_at desc limit 1
  ) lr on true
  left join lateral (
    select max(r.finished_at) as last_ok from public.sync_runs r
    where base.kind = 'api' and r.tenant_id = base.tenant_id and r.brand_id = base.brand_id and r.source = base.source and r.status = 'succeeded'
  ) ls on true
  left join lateral (
    -- Sursele pe tabele de import primesc date și prin API (Planable, Meta Ads, Google Ads, TikTok Ads): o rulare API
    -- reușită sau parțială contează ca un import (D-4). O rulare eșuată nu alimentează nimic și apare în istoric.
    select max(x.at) as last_at,
           (array_agg(x.rows order by x.at desc))[1] as rows,
           (array_agg(x.status order by x.at desc))[1] as status
    from (
      select b2.confirmed_at as at, b2.rows_accepted as rows, 'succeeded'::public.sync_status as status
      from public.import_batches b2
      where base.kind = 'csv' and b2.tenant_id = base.tenant_id and b2.brand_id = base.brand_id and b2.source = base.source and b2.status = 'imported'
      union all
      select r.finished_at, r.rows_written, r.status
      from public.sync_runs r
      where base.kind = 'csv' and r.tenant_id = base.tenant_id and r.brand_id = base.brand_id and r.source = base.source
        and r.status in ('succeeded', 'partial')
    ) x
  ) ib on true
  left join lateral (
    select max(d.date) as data_as_of,
           count(*) filter (where d.date between (select t.d from today t) - 35 and (select t.d from today t) - 1) as covered_days
    from public.source_dataset_days d
    where d.tenant_id = base.tenant_id and d.brand_id = base.brand_id and d.source = base.source
  ) dd on true
) x;

-- `source_freshness`: sursele noi în locul celei vechi și o coloană nouă, la coadă. `archive_only` e adevărat când
-- brandul are date de poziții sau de răspunsuri AI, dar nicio conexiune activă la sursa lor: interfața spune că istoricul
-- se oprește acolo până la conectarea sursei noi, nu că „datele întârzie”.
create or replace view public.source_freshness
with (security_invoker = true) as
select b.tenant_id, b.id as brand_id, s.source, dd.data_as_of,
       coalesce((select max(m.freshness_grace_days) from public.metric_definitions_current m where m.primary_source = s.source), 14) as grace_days,
       case
         when dd.data_as_of is null then 'no_data'
         when dd.data_as_of < (now() at time zone 'Europe/Bucharest')::date - 1
              - coalesce((select max(m.freshness_grace_days) from public.metric_definitions_current m where m.primary_source = s.source), 14) then 'delayed'
         else 'current'
       end as freshness,
       (s.source in ('seranking', 'sevisible') and dd.data_as_of is not null and not exists (
          select 1 from public.source_connections c
          where c.tenant_id = b.tenant_id and c.brand_id = b.id and c.provider = s.source and c.status = 'active')) as archive_only
from public.brands b
cross join (values ('ga4'), ('gsc'), ('clarity'), ('seranking'), ('sevisible'), ('google_ads'), ('meta_ads'), ('tiktok_ads'), ('planable_analytics')) as s (source)
left join lateral (
  select max(d.date) as data_as_of from public.source_dataset_days d
  where d.tenant_id = b.tenant_id and d.brand_id = b.id and d.source = s.source
) dd on true
where b.status = 'active'
  and private.has_brand_role(b.id, array['agency_admin', 'strategist', 'account']::public.membership_role[]);

-- 5. Conexiunile SEOmonitor ale clienților reali ----------------------------------------------------------------------------------
-- Se arhivează (rândurile colectate țin de ele prin `source_id`, deci nu se șterg), iar tokenurile lor dispar din Vault.
-- Funcția rămâne în bază ca să poată fi verificată de teste; e idempotentă și nu o poate rula niciun rol al aplicației.
create function private.retire_seomonitor_connections()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  c record;
  v_n integer := 0;
begin
  for c in
    select sc.id, sc.tenant_id, sc.vault_secret_id
    from public.source_connections sc
    join public.tenants t on t.id = sc.tenant_id
    where sc.provider = 'seomonitor' and not t.is_demo
      and (sc.status <> 'archived' or sc.vault_secret_id is not null)
  loop
    -- Regula 3: fiecare scriere numește clientul rândului.
    update public.source_connections
    set status = 'archived', vault_secret_id = null, credential_status = 'missing', last_validation_error = null
    where id = c.id and tenant_id = c.tenant_id;
    if c.vault_secret_id is not null then
      delete from vault.secrets where id = c.vault_secret_id;
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;
comment on function private.retire_seomonitor_connections() is
  'Arhivează conexiunile SEOmonitor ale clienților reali și le șterge tokenurile din Vault (decizia CF). Idempotentă; întoarce câte conexiuni a schimbat.';
revoke all on function private.retire_seomonitor_connections() from public, anon, authenticated, service_role;

select private.retire_seomonitor_connections();

-- 6. Contul demonstrativ ----------------------------------------------------------------------------------------------------------
-- Conexiunea demo de poziții își păstrează identificatorul (rândurile generate țin de el) și își schimbă doar numele
-- furnizorului. Rulările demo vechi primesc numele sursei noi; cele noi se scriu separat pentru poziții și pentru AI.
update public.source_connections sc
set provider = 'seranking', external_account_id = 'demo-seranking'
from public.tenants t
where t.id = sc.tenant_id and t.is_demo and sc.provider = 'seomonitor';

update public.sync_runs r
set source = 'seranking'
from public.tenants t
where t.id = r.tenant_id and t.is_demo and r.source = 'seomonitor';

do $$
declare
  v_def text;
  v_n integer;
begin
  -- Configurarea: furnizorul conexiunii de poziții.
  v_def := pg_get_functiondef('private.demo_config(uuid, uuid)'::regprocedure);
  if position($q$'seomonitor', 'demo-seomonitor'$q$ in v_def) = 0 then
    raise exception 'demo_config nu mai are conexiunea așteptată';
  end if;
  execute replace(v_def, $q$'seomonitor', 'demo-seomonitor'$q$, $q$'seranking', 'demo-seranking'$q$);

  -- Generatorii: rularea de care țin rândurile.
  v_def := pg_get_functiondef('private.demo_generate_seo(uuid, uuid, date, date)'::regprocedure);
  if position($q$private.demo_run(p_brand_id, 'seomonitor', p_to)$q$ in v_def) = 0 then
    raise exception 'demo_generate_seo nu mai are rularea așteptată';
  end if;
  execute replace(v_def, $q$private.demo_run(p_brand_id, 'seomonitor', p_to)$q$, $q$private.demo_run(p_brand_id, 'seranking', p_to)$q$);

  v_def := pg_get_functiondef('private.demo_generate_ai(uuid, uuid, date, date)'::regprocedure);
  if position($q$private.demo_run(p_brand_id, 'seomonitor', p_to)$q$ in v_def) = 0 then
    raise exception 'demo_generate_ai nu mai are rularea așteptată';
  end if;
  execute replace(v_def, $q$private.demo_run(p_brand_id, 'seomonitor', p_to)$q$, $q$private.demo_run(p_brand_id, 'sevisible', p_to)$q$);

  -- Generatorul public: două rulări (poziții, AI) în locul uneia și două cifre în raport.
  v_def := pg_get_functiondef('public.demo_generate(date, date)'::regprocedure);
  v_n := 0;
  if position($q$('seomonitor', 'seomonitor'),$q$ in v_def) > 0 then v_n := v_n + 1; end if;
  if position($q$  v_n := private.demo_generate_seo(v_tenant, v_brand, v_from, v_to) + private.demo_generate_ai(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('seomonitor', v_n);$q$ in v_def) > 0 then v_n := v_n + 1; end if;
  if position($q$'clarity', 'seomonitor', 'google_ads'$q$ in v_def) > 0 then v_n := v_n + 1; end if;
  if v_n <> 3 then
    raise exception 'demo_generate nu mai are forma așteptată (% din 3 locuri)', v_n;
  end if;
  v_def := replace(v_def, $q$('seomonitor', 'seomonitor'),$q$, $q$('seranking', 'seomonitor'), ('sevisible', 'seomonitor'),$q$);
  v_def := replace(v_def, $q$  v_n := private.demo_generate_seo(v_tenant, v_brand, v_from, v_to) + private.demo_generate_ai(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('seomonitor', v_n);$q$, $q$  v_n := private.demo_generate_seo(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('seranking', v_n);
  v_n := private.demo_generate_ai(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('sevisible', v_n);$q$);
  v_def := replace(v_def, $q$'clarity', 'seomonitor', 'google_ads'$q$, $q$'clarity', 'seranking', 'sevisible', 'google_ads'$q$);
  execute v_def;
end;
$$;

comment on function public.demo_generate(date, date) is
  'Scrie datele fictive ale clientului demonstrativ pentru zilele cerute (decizia CA). Pozițiile și răspunsurile AI se raportează separat, sub seranking și sevisible (decizia CF). Doar service_role.';
