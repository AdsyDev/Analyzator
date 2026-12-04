-- BK: toleranța de prospețime a metricilor GA4 și Search Console, potrivită cu colectarea zilnică.
--
-- De la decizia BK (4 dec. 2026) colectarea Google rulează în fiecare zi la 06:00, ora României (google-daily), nu doar
-- marțea. GA4 aduce date până ieri; Search Console până cu 2 zile înainte de ieri (GSC_FINAL_LAG_DAYS, D-25). Cu
-- toleranțele săptămânale (GA4 8, Search Console 10, decizia AA) o colectare oprită ar fi apărut ca „date vechi” abia
-- după mai mult de o săptămână.
--
-- Versiunea nouă a fiecărei metrici: aceeași formulă, unitate, agregare, direcție și aceleași texte; se schimbă doar
-- `freshness_grace_days`:
--   GA4 2            = dimineața dinaintea rulării + o rulare ratată;
--   Search Console 4 = 2 zile de întârziere finală + dimineața dinaintea rulării + o rulare ratată.
-- O singură rulare ratată nu aprinde nimic; a doua, da. Versiunile vechi rămân ca istoric (registrul e imutabil);
-- analizele publicate își păstrează versiunea din instantaneu.
--
-- `source_status` și `source_freshness` luau maximul toleranței pe sursă din TOATE versiunile registrului. Cât timp
-- toleranța doar creștea, maximul era al versiunii curente; acum scade, deci vederile citesc versiunile curente
-- (`metric_definitions_current`). Pentru celelalte surse cele două maxime coincid: nu se schimbă nimic.
-- Pozițiile din Google (SEOmonitor) se colectează și ele zilnic, dar sursa lor e comună cu răspunsurile AI, măsurate
-- săptămânal: toleranța sursei rămâne 7 zile.
-- Decizia: docs/decisions.md, BK. Registrul: docs/metrics/registry.md. Contract: docs/contracts/metric-response.md.

insert into public.metric_definitions
  (metric_key, version, name_ro, formula_ro, unit, primary_source, aggregation, multiplier, weight_basis,
   aggregation_label, direction, min_sample, freshness_grace_days, lifecycle, lifecycle_note, valid_from, doc_ref,
   tech_label, help_ro)
select d.metric_key, d.version + 1, d.name_ro, d.formula_ro, d.unit, d.primary_source, d.aggregation, d.multiplier, d.weight_basis,
       d.aggregation_label, d.direction, d.min_sample, case d.primary_source when 'ga4' then 2 else 4 end, d.lifecycle, d.lifecycle_note,
       date '2026-12-04', d.doc_ref, d.tech_label, d.help_ro
from public.metric_definitions_current d
where d.primary_source in ('ga4', 'gsc');

-- Garda: exact cele nouă metrici Google au versiune nouă, iar ea diferă de precedenta doar prin toleranță, versiune și dată.
do $$
declare
  v_keys text[];
  v_diff integer;
begin
  select array_agg(d.metric_key || ':' || d.version || ':' || d.freshness_grace_days order by d.metric_key collate "C") into v_keys
  from public.metric_definitions_current d where d.primary_source in ('ga4', 'gsc');
  if v_keys is distinct from array[
    'ga4_active_users:4:2', 'ga4_engaged_sessions:4:2', 'ga4_engagement_rate:2:2', 'ga4_key_events:4:2', 'ga4_sessions:4:2',
    'gsc_average_position:4:4', 'gsc_clicks:4:4', 'gsc_ctr:4:4', 'gsc_impressions:4:4'] then
    raise exception 'Versiunile curente GA4 și Search Console nu sunt cele așteptate: %', v_keys;
  end if;
  select count(*) into v_diff
  from public.metric_definitions_current n
  join public.metric_definitions o on o.metric_key = n.metric_key and o.version = n.version - 1
  where n.primary_source in ('ga4', 'gsc')
    and (to_jsonb(n) - '{version,freshness_grace_days,valid_from,created_at}'::text[])
        <> (to_jsonb(o) - '{version,freshness_grace_days,valid_from,created_at}'::text[]);
  if v_diff <> 0 then
    raise exception 'Versiunea nouă a % metrici Google diferă de precedenta și prin altceva decât toleranța', v_diff;
  end if;
end;
$$;

-- Vederile de stare: aceeași definiție ca până acum (20261012120000, respectiv 20261125120000), cu toleranța citită
-- din versiunile curente ale registrului.
create or replace view public.source_status
with (security_invoker = true) as
with src (source, kind) as (
  values ('ga4', 'api'), ('gsc', 'api'), ('clarity', 'api'), ('seomonitor', 'api'),
         ('google_ads', 'csv'), ('meta_ads', 'csv'), ('tiktok_ads', 'csv'), ('planable_analytics', 'csv'), ('planable_listening', 'csv')
), today (d) as (
  select (now() at time zone 'Europe/Bucharest')::date
), base as (
  select b.tenant_id, b.id as brand_id, b.name as brand_name, s.source, s.kind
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
    base.*,
    cn.credential_status,
    case
      when base.kind = 'api' and cn.id is null then 'no_connection'
      when base.kind = 'api' and base.source in ('ga4', 'gsc') and (g.id is null or g.credential_status = 'missing') then 'credential_missing'
      when base.kind = 'api' and base.source in ('ga4', 'gsc') and g.credential_status = 'invalid' then 'credential_invalid'
      when base.kind = 'api' and cn.credential_status = 'missing' and base.source in ('clarity', 'seomonitor') then 'credential_missing'
      when base.kind = 'api' and cn.credential_status = 'invalid' and base.source in ('clarity', 'seomonitor') then 'credential_invalid'
      when base.source = 'seomonitor' and not exists (
        select 1 from public.seomonitor_group_mappings m where m.tenant_id = base.tenant_id and m.brand_id = base.brand_id) then 'no_mapping'
      when base.kind = 'csv' and ib.last_at is null then 'no_import'
    end as reason,
    case
      when base.kind = 'api' then cn.id is not null
        and (case when base.source in ('ga4', 'gsc') then g.id is not null and g.credential_status in ('unverified', 'valid')
                  else cn.credential_status in ('unverified', 'valid') end)
        and (base.source <> 'seomonitor' or exists (
          select 1 from public.seomonitor_group_mappings m where m.tenant_id = base.tenant_id and m.brand_id = base.brand_id))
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
      when base.kind = 'api' and base.source in ('ga4', 'gsc') and (g.id is null or g.credential_status = 'missing') then 'not_connected'
      when base.kind = 'api' and base.source in ('clarity', 'seomonitor') and cn.credential_status = 'missing' then 'not_connected'
      when base.source = 'seomonitor' and not exists (
        select 1 from public.seomonitor_group_mappings m where m.tenant_id = base.tenant_id and m.brand_id = base.brand_id) then 'not_connected'
      when base.kind = 'csv' and ib.last_at is null then 'not_connected'
      when base.kind = 'api' and ((base.source in ('ga4', 'gsc') and g.credential_status = 'invalid') or cn.credential_status = 'invalid') then 'error'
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
      and (c.brand_id = base.brand_id or (base.source = 'seomonitor' and c.brand_id is null))
    order by (c.brand_id is not null) desc limit 1
  ) cn on true
  left join lateral (
    select c.id, c.credential_status from public.source_connections c
    where base.source in ('ga4', 'gsc') and c.tenant_id = base.tenant_id and c.provider = 'google_service_account'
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
) x;;

create or replace view public.source_freshness
with (security_invoker = true) as
select b.tenant_id, b.id as brand_id, s.source, dd.data_as_of,
       coalesce((select max(m.freshness_grace_days) from public.metric_definitions_current m where m.primary_source = s.source), 14) as grace_days,
       case
         when dd.data_as_of is null then 'no_data'
         when dd.data_as_of < (now() at time zone 'Europe/Bucharest')::date - 1
              - coalesce((select max(m.freshness_grace_days) from public.metric_definitions_current m where m.primary_source = s.source), 14) then 'delayed'
         else 'current'
       end as freshness
from public.brands b
cross join (values ('ga4'), ('gsc'), ('clarity'), ('seomonitor'), ('google_ads'), ('meta_ads'), ('tiktok_ads'), ('planable_analytics')) as s (source)
left join lateral (
  select max(d.date) as data_as_of from public.source_dataset_days d
  where d.tenant_id = b.tenant_id and d.brand_id = b.id and d.source = s.source
) dd on true
where b.status = 'active'
  and private.has_brand_role(b.id, array['agency_admin', 'strategist', 'account']::public.membership_role[]);

-- Garda: nicio vedere de stare nu mai citește toleranța din toate versiunile registrului.
do $$
begin
  if exists (
    select 1 from pg_views
    where schemaname = 'public' and viewname in ('source_status', 'source_freshness')
      and (definition !~ 'metric_definitions_current' or definition ~ 'metric_definitions\M(?!_current)')
  ) then
    raise exception 'source_status sau source_freshness nu citește toleranța din metric_definitions_current';
  end if;
end;
$$;
