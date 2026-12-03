-- Decizia AW (3 dec. 2026): cota de voce în AI ieșea 0% lunea și 100% marțea.
--
-- Cauza: `keywords/competition/ais` nu dă dată per observație, iar colectorul scria prezențele concurenților la sfârșitul
-- intervalului cerut (`crawl_at = end_date`, ziua dinaintea rulării). Prezențele brandului au data reală a măsurării
-- (`keywords/daily-ranks/ais`), cu o zi mai târziu și aduse abia la rularea următoare. Brandul și concurenții cădeau deci
-- în zile diferite, iar tot ce îi compară pe zi (cota de voce, evoluția ei, rata competitorilor din matrice, entitățile
-- prezente într-un răspuns) presupune aceeași zi.
--
-- Reparația are trei părți:
--   1. Colectorul (`connectors/seomonitor`) datează de acum prezențele concurenților cu ziua ultimei măsurări a
--      brandului pe același cuvânt-cheie (sau, în lipsa ei, pe același motor).
--   2. Rândurile deja colectate se realiniază aici, cu aceeași regulă (`private.ai_realign_competitor_dates`).
--   3. `ai_sov` are observație doar în zilele în care există ambele părți. O zi cu o singură parte dă lipsă, nu 0% sau 100%
--      (regula 8).
--
-- Formula indicatorului nu se schimbă (aceeași versiune în registru); se schimbă zilele în care are observație.
-- Fără schimbări de permisiuni: funcțiile noi sunt în `private` și nu pot fi executate de anon sau authenticated.

-- 1. Ziua măsurării brandului pentru o prezență a unui concurent -------------------------------------------------------------
-- Ultima măsurare a brandului din fereastra observației: întâi pe același cuvânt-cheie, apoi pe același motor.
-- `null` = brandul nu a fost măsurat în fereastră, deci observația nu are cu ce se alinia.
create function private.ai_brand_measured_at(p_tenant_id uuid, p_brand_id uuid, p_engine text, p_keyword_id text, p_day date, p_window_days integer)
returns date
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select max(b.crawl_at) from public.ai_brand_observations b
      where b.tenant_id = p_tenant_id and b.brand_id = p_brand_id and b.is_own_brand and b.engine = p_engine and b.keyword_id = p_keyword_id
        and b.crawl_at <= p_day and b.crawl_at > p_day - p_window_days),
    (select max(b.crawl_at) from public.ai_brand_observations b
      where b.tenant_id = p_tenant_id and b.brand_id = p_brand_id and b.is_own_brand and b.engine = p_engine
        and b.crawl_at <= p_day and b.crawl_at > p_day - p_window_days));
$$;
revoke all on function private.ai_brand_measured_at(uuid, uuid, text, text, date, integer) from public, anon, authenticated;

-- 2. Realinierea rândurilor deja colectate ----------------------------------------------------------------------------------
-- Intră doar prezențele concurenților fără dată proprie: asistenții AI (nu AI Overviews, care au data lor) și
-- `window_days > 1` (o observație pe o zi are deja ziua ei). Rândurile brandului nu se ating.
-- Două colectări care descriu aceeași măsurare a brandului ajung pe aceeași cheie: rămâne cea mai recentă, exact ce ar
-- fi făcut colectorul nou prin upsert. Ziua cererii inițiale rămâne în `sync_runs.period_end`, prin `sync_run_id`.
-- Idempotentă: a doua rulare nu mai mută nimic. Întoarce numărul de rânduri mutate.
create function private.ai_realign_competitor_dates()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_day   date;
  v_n     integer;
  v_moved integer := 0;
begin
  delete from public.ai_brand_observations d
  using (
    select x.id, row_number() over (
             partition by x.tenant_id, x.brand_id, x.engine, x.keyword_id, x.device, x.observed_domain, x.target
             order by x.crawl_at desc, x.collected_at desc, x.id desc) as rn
    from (
      select o.id, o.tenant_id, o.brand_id, o.engine, o.keyword_id, o.device, o.observed_domain, o.crawl_at, o.collected_at,
             case when o.window_days > 1
                  then coalesce(private.ai_brand_measured_at(o.tenant_id, o.brand_id, o.engine, o.keyword_id, o.crawl_at, o.window_days), o.crawl_at)
                  else o.crawl_at end as target
      from public.ai_brand_observations o
      where not o.is_own_brand and o.engine <> 'google_ai_overview'
    ) x
  ) r
  where d.id = r.id and r.rn > 1;

  -- De la cea mai veche zi spre cea mai nouă: rândurile se mută doar înapoi, deci locul în care ajunge unul a fost deja
  -- eliberat de cel care îl ocupa.
  for v_day in
    select distinct o.crawl_at from public.ai_brand_observations o
    where not o.is_own_brand and o.engine <> 'google_ai_overview' and o.window_days > 1
    order by 1
  loop
    update public.ai_brand_observations o
    set crawl_at = m.target
    from (
      select o2.id, private.ai_brand_measured_at(o2.tenant_id, o2.brand_id, o2.engine, o2.keyword_id, o2.crawl_at, o2.window_days) as target
      from public.ai_brand_observations o2
      where o2.crawl_at = v_day and not o2.is_own_brand and o2.engine <> 'google_ai_overview' and o2.window_days > 1
    ) m
    where o.id = m.id and m.target is not null and m.target <> o.crawl_at;
    get diagnostics v_n = row_count;
    v_moved := v_moved + v_n;
  end loop;
  return v_moved;
end;
$$;
revoke all on function private.ai_realign_competitor_dates() from public, anon, authenticated;

do $$
declare
  v_moved integer;
begin
  v_moved := private.ai_realign_competitor_dates();
  raise notice 'ai_brand_observations: % prezențe ale concurenților mutate pe ziua măsurării brandului', v_moved;
end;
$$;

-- 3. `ai_sov`: observație doar unde există ambele părți -----------------------------------------------------------------------
-- Celelalte ramuri ale view-ului sunt neschimbate (definiția din `20261110120000_stage2_yoy_ai_overviews.sql`).
create or replace view public.ai_metric_observations
with (security_invoker = true) as
with answers as (
  select a.tenant_id, a.brand_id, a.crawl_at as date, a.engine, a.surface, a.keyword_id, a.device, a.status,
         exists (select 1 from public.ai_citations c
                 where c.tenant_id = a.tenant_id and c.brand_id = a.brand_id and c.engine = a.engine and c.keyword_id = a.keyword_id
                   and c.crawl_at = a.crawl_at and c.device = a.device and c.is_own_domain) as owned_citation
  from public.ai_answers a
), assistants as (
  select * from answers where surface = 'ai_search'
)
select tenant_id, brand_id, 'ai_mention_rate'::text as metric_key, date, null::numeric as value,
       count(*) filter (where status = 'brand_present')::numeric as numerator,
       count(*) filter (where status <> 'technical_error')::numeric as denominator
from assistants group by tenant_id, brand_id, date
union all
select tenant_id, brand_id, 'ai_owned_citation_rate', date, null,
       count(*) filter (where status <> 'technical_error' and owned_citation)::numeric,
       count(*) filter (where status <> 'technical_error')::numeric
from assistants group by tenant_id, brand_id, date
union all
select tenant_id, brand_id, 'ai_valid_answers', date, count(*) filter (where status <> 'technical_error')::numeric, null, null
from assistants group by tenant_id, brand_id, date
union all
select tenant_id, brand_id, 'ai_overviews_mention_rate', date, null,
       count(*) filter (where status = 'brand_present')::numeric,
       count(*) filter (where status <> 'technical_error')::numeric
from answers where surface = 'ai_overview' group by tenant_id, brand_id, date
union all
select o.tenant_id, o.brand_id, 'ai_sov', o.crawl_at, null,
       count(distinct (o.engine, o.keyword_id, o.device)) filter (where o.is_own_brand and o.present)::numeric,
       count(distinct (o.engine, o.keyword_id, o.device, o.observed_domain)) filter (where o.present and (o.is_own_brand or exists (
         select 1 from public.competitor_sets cs join public.competitor_set_members m on m.competitor_set_id = cs.id
         where cs.tenant_id = o.tenant_id and cs.brand_id = o.brand_id and m.domain = o.observed_domain
           and cs.effective_from = (select max(c2.effective_from) from public.competitor_sets c2
                                    where c2.tenant_id = o.tenant_id and c2.brand_id = o.brand_id and c2.effective_from <= o.crawl_at))))::numeric
from public.ai_brand_observations o
where o.status <> 'technical_error' and o.engine <> 'google_ai_overview'
  -- Decizia AW: cota are sens doar unde brandul și concurenții au fost măsurați în aceeași zi, pe același motor.
  -- O zi cu o singură parte nu dă observație: altfel ar ieși 0% (doar concurenți) sau 100% (doar brandul).
  and exists (select 1 from public.ai_brand_observations b
              where b.tenant_id = o.tenant_id and b.brand_id = o.brand_id and b.engine = o.engine and b.crawl_at = o.crawl_at
                and b.is_own_brand and b.status <> 'technical_error')
  and exists (select 1 from public.ai_brand_observations b
              where b.tenant_id = o.tenant_id and b.brand_id = o.brand_id and b.engine = o.engine and b.crawl_at = o.crawl_at
                and not b.is_own_brand and b.status <> 'technical_error')
group by o.tenant_id, o.brand_id, o.crawl_at;

comment on view public.ai_metric_observations is
  'Observațiile metricilor AI Visibility pe ziua colectării (D-15, H-2). Metricile ai_* numără doar asistenții AI (surface = ai_search); '
  'Google AI Overviews are ai_overviews_mention_rate. Recommendation Rate nu are observații (fără semnal în sursă). '
  'ai_sov are observație doar în zilele în care brandul și concurenții au fost măsurați pe același motor (decizia AW).';
