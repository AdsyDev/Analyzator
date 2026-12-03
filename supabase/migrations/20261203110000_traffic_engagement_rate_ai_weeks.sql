-- Etapa 3, felia 2 din planul machetei (decizia AN): Trafic și conversii, din date deja colectate.
--
-- 1. `ga4_engagement_rate` intră în registrul de metrici: sesiuni cu implicare împărțite la sesiuni, din totaluri.
--    Până acum rata exista doar pe canale, în `brand_traffic_channels`; cardul paginii nu avea definiție (AJ-7).
-- 2. `public.brand_ai_referral_weeks`: sesiunile venite din asistenții AI, pe săptămâni și pe sursă.
--
-- Niciun tabel, nicio politică și nicio permisiune existentă nu se schimbă.

-- 1. Rata de implicare ---------------------------------------------------------------------------------------------
-- Observațiile: numărătorul și numitorul zilei, din aceleași rânduri ca `ga4_sessions` și `ga4_engaged_sessions`.
-- Agregarea `ratio` adună numărătorii și numitorii perioadei și abia apoi împarte (niciodată media ratelor zilnice).
-- View-ul păstrează coloanele și ramurile existente; se adaugă doar ramura nouă.
create or replace view public.web_metric_observations
with (security_invoker = true) as
select d.tenant_id, d.brand_id, d.date, m.metric_key,
       sum(case m.metric_key when 'ga4_sessions' then d.sessions else d.engaged_sessions end)::numeric as value,
       null::numeric as weight, null::numeric as numerator, null::numeric as denominator,
       max(d.collected_at) as collected_at
from public.web_daily d
cross join (values ('ga4_sessions'), ('ga4_engaged_sessions')) as m (metric_key)
where d.window_days = 1
group by d.tenant_id, d.brand_id, d.date, m.metric_key
union all
select k.tenant_id, k.brand_id, k.date, 'ga4_key_events', sum(k.key_events), null, null, null, max(k.collected_at)
from public.web_key_events k
where k.window_days = 1
group by k.tenant_id, k.brand_id, k.date
union all
select d.tenant_id, d.brand_id, d.date, 'ga4_engagement_rate', null, null,
       sum(d.engaged_sessions)::numeric, sum(d.sessions)::numeric, max(d.collected_at)
from public.web_daily d
where d.window_days = 1
group by d.tenant_id, d.brand_id, d.date;

insert into public.metric_definitions
  (metric_key, version, name_ro, tech_label, help_ro, formula_ro, unit, primary_source, aggregation, multiplier, weight_basis,
   aggregation_label, direction, min_sample, freshness_grace_days, lifecycle, lifecycle_note, valid_from, doc_ref)
values
  ('ga4_engagement_rate', 1, 'Rata de implicare', 'Engagement rate', 'Cât din vizite sunt cu implicare.',
   '100 × sesiuni cu implicare / sesiuni, recalculat din totalurile perioadei, nu media ratelor zilnice.',
   'percent', 'ga4', 'ratio', 100, null, null, 'higher_is_better', null, 8, 'active', null, '2026-12-03', 'docs/metrics/registry.md#ga4_engagement_rate');

-- 2. Vizitele din asistenții AI, pe săptămâni ------------------------------------------------------------------------
-- Sursa AI a unei sesiuni vine din `metrics.ai_referral_domain` (regulile versionate, aceleași ca la `brand_ai_referrals`).
-- Săptămâna începe luni și e tăiată la capetele perioadei. Se întorc primele `p_top` surse după sesiunile perioadei;
-- restul se adună în `other`, ca interfața să nu adune nimic.
-- O săptămână cu trafic colectat și fără sesiuni din AI are 0 (zero real). O săptămână fără nicio zi colectată are
-- `null` (lipsă de colectare), iar `collected_days` spune câte zile ale ei au date.
create function public.brand_ai_referral_weeks(p_brand_id uuid, p_start date, p_end date, p_top integer default 4)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_rules jsonb := metrics.ai_referral_rules();
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_top is null or p_top < 1 or p_top > 8 then
    raise exception 'Număr de surse invalid' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'ga4') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return (
    with weeks as (
      select g.ts::date as week_start
      from generate_series(date_trunc('week', p_start::timestamp), date_trunc('week', p_end::timestamp), interval '7 days') as g (ts)
    ),
    rows as (
      select date_trunc('week', d.date::timestamp)::date as week_start, d.date, d.sessions,
             metrics.ai_referral_domain(d.source_medium) as domain
      from public.web_daily d
      where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.window_days = 1
        and d.date between p_start and p_end and d.sessions is not null
    ),
    collected as (select r.week_start, count(distinct r.date) as days from rows r group by r.week_start),
    ai as (select r.week_start, r.domain, sum(r.sessions) as sessions from rows r where r.domain is not null group by r.week_start, r.domain),
    ranked as (
      select a.domain, sum(a.sessions) as sessions,
             row_number() over (order by sum(a.sessions) desc, a.domain) as rn
      from ai a group by a.domain
    ),
    top_series as (
      select k.rn, jsonb_build_object('domain', k.domain, 'sessions', k.sessions, 'values', (
               select jsonb_agg(case when c.days is null then null else coalesce(a.sessions, 0) end order by w.week_start)
               from weeks w
               left join collected c on c.week_start = w.week_start
               left join ai a on a.week_start = w.week_start and a.domain = k.domain)) as item
      from ranked k where k.rn <= p_top
    ),
    rest as (
      select a.week_start, sum(a.sessions) as sessions
      from ai a join ranked k on k.domain = a.domain and k.rn > p_top
      group by a.week_start
    )
    select jsonb_build_object(
      'connected', true,
      'rules_version', v_rules ->> 'version',
      'weeks', coalesce((
        select jsonb_agg(jsonb_build_object(
          'week_start', greatest(w.week_start, p_start), 'week_end', least(w.week_start + 6, p_end),
          'collected_days', coalesce(c.days, 0)) order by w.week_start)
        from weeks w left join collected c on c.week_start = w.week_start), '[]'::jsonb),
      'series', coalesce((select jsonb_agg(t.item order by t.rn) from top_series t), '[]'::jsonb),
      'other', case when exists (select 1 from ranked k where k.rn > p_top) then jsonb_build_object(
        'domains', (select count(*) from ranked k where k.rn > p_top),
        'sessions', (select sum(k.sessions) from ranked k where k.rn > p_top),
        'values', (
          select jsonb_agg(case when c.days is null then null else coalesce(r.sessions, 0) end order by w.week_start)
          from weeks w
          left join collected c on c.week_start = w.week_start
          left join rest r on r.week_start = w.week_start)) end)
  );
end;
$$;
comment on function public.brand_ai_referral_weeks(uuid, date, date, integer) is
  'Sesiunile venite din asistenții AI, pe săptămâni și pe sursă (primele surse, restul adunate), după regulile din metrics.ai_referral_rule_list. SECURITY INVOKER; verifică has_brand_access (E8).';

revoke all on function public.brand_ai_referral_weeks(uuid, date, date, integer) from public, anon;
grant execute on function public.brand_ai_referral_weeks(uuid, date, date, integer) to authenticated, service_role;
