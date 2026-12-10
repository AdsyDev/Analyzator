-- Decizia BZ (10 dec. 2026): de unde vine o schimbare și alerta la scăderi bruște.
--
-- 1. private.compute_metric_snapshot_for: miezul lui compute_metric_snapshot, cu starea conexiunii primită de la apelant.
--    compute_metric_snapshot rămâne poarta ecranelor (aceeași semnătură, același răspuns) și doar o cheamă.
-- 2. private.metric_change_driver + public.brand_metric_change_driver: segmentul care a contribuit cel mai mult la
--    schimbarea unei metrici între două perioade (azi: sesiunile, pe canal). Calculul stă aici, nu în interfață (regula 4).
-- 3. ops_notifications primește tipul `metric_drop` (fără sync_run, cu metrică și săptămână), o alertă per brand, metrică
--    și săptămână.
-- 4. public.metric_drop_candidates: scăderile de la o săptămână la alta ale indicatorilor principali, doar pe date
--    complete în ambele săptămâni. Doar service_role (workerul); pragul e parametrul p_threshold_percent.

-- 1. Miezul calculului ------------------------------------------------------------------------------------------------
-- Corpul e cel al lui compute_metric_snapshot (migrația 20261124090000), cu o singură diferență: `connected` și
-- `query_ok` vin ca parametri. Ecranele le rezolvă prin brand_source_connected / brand_source_query_ok (răspund pentru
-- utilizatorul conectat); workerul nu are utilizator, deci le declară el (vezi metric_drop_candidates).
create function private.compute_metric_snapshot_for(
  p_tenant_id uuid, p_brand_id uuid, p_metric_key text, p_start date, p_end date, p_kind text, p_options jsonb,
  p_connected boolean, p_query_ok boolean
) returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_def        jsonb;
  v_agg        text;
  v_view       text;
  v_device     text := p_options ->> 'device';
  v_cmp        jsonb;
  v_cur_obs    jsonb;
  v_cmp_obs    jsonb;
  v_cur_days   integer;
  v_cmp_days   integer;
  v_cur_asof   date;
  v_cmp_asof   date;
  v_as_of      date := (now() at time zone 'Europe/Bucharest')::date;
begin
  select to_jsonb(d) into v_def from public.metric_definitions_current d where d.metric_key = p_metric_key;
  if v_def is null then
    raise exception 'Metrică necunoscută sau retrasă: %', p_metric_key using errcode = '22023';
  end if;
  v_agg := v_def ->> 'aggregation';

  v_view := case
    when p_metric_key = 'ga4_active_users' then 'web_active_users_observations'
    when p_metric_key like 'ga4\_%' then 'web_metric_observations'
    when p_metric_key like 'gsc\_%' then 'search_metric_observations'
    when p_metric_key like 'clarity\_%' then 'clarity_metric_observations'
    when p_metric_key like 'seomonitor\_%' then 'seomonitor_metric_observations'
    when p_metric_key ~ '^(google|meta|tiktok)_ads_' then 'paid_metric_observations'
    when p_metric_key = 'mentions_count' then 'mentions_metric_observations'
    when p_metric_key like 'ai\_%' then 'ai_metric_observations'
  end;
  if v_view is null then
    raise exception 'Metrica % nu are încă o sursă de observații pentru analize', p_metric_key using errcode = '22023';
  end if;
  if p_metric_key like 'seomonitor\_%' and coalesce(v_device, '') not in ('desktop', 'mobile') then
    raise exception 'Metrica % cere opțiunea device (desktop sau mobile)', p_metric_key using errcode = '22023';
  end if;

  select o.obs, o.days, o.as_of into v_cur_obs, v_cur_days, v_cur_asof
  from private.metric_observations(v_view, v_agg, p_tenant_id, p_brand_id, p_metric_key, p_start, p_end, v_device) o;
  -- AB: intervalul efectiv al comparației depinde de zilele cu date ale perioadei curente.
  v_cmp := metrics.matched_comparison_period(p_start, p_end, p_kind, v_agg, v_cur_days, v_cur_asof) - 'matched';
  select o.obs, o.days, o.as_of into v_cmp_obs, v_cmp_days, v_cmp_asof
  from private.metric_observations(v_view, v_agg, p_tenant_id, p_brand_id, p_metric_key,
                                   (v_cmp ->> 'start')::date, (v_cmp ->> 'end')::date, v_device) o;

  return metrics.compute(jsonb_build_object(
    'definition', v_def,
    'brand_id', p_brand_id,
    'as_of_date', v_as_of,
    'period', jsonb_build_object('start', p_start, 'end', p_end, 'kind', p_kind),
    'connection', jsonb_build_object('connected', coalesce(p_connected, false), 'query_ok', coalesce(p_query_ok, false)),
    'current', jsonb_build_object('observations', v_cur_obs, 'confirmed_days', v_cur_days, 'data_as_of', v_cur_asof),
    'comparison', jsonb_build_object('observations', v_cmp_obs, 'confirmed_days', v_cmp_days, 'data_as_of', v_cmp_asof,
                                  'period', v_cmp)
  ));
end;
$$;

create or replace function private.compute_metric_snapshot(
  p_tenant_id uuid, p_brand_id uuid, p_metric_key text, p_start date, p_end date, p_kind text, p_options jsonb
) returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_source text;
begin
  -- Conexiunea și ultima rulare, prin funcțiile booleene: răspund și pentru utilizatorii client, care nu văd
  -- source_connections sau sync_runs (RLS doar pentru agenție), dar numai pentru brandurile la care au acces (D-11).
  -- O metrică necunoscută nu are sursă: funcțiile răspund fără eroare, iar miezul o refuză cu 22023, ca până acum.
  select d.primary_source into v_source from public.metric_definitions_current d where d.metric_key = p_metric_key;
  return private.compute_metric_snapshot_for(
    p_tenant_id, p_brand_id, p_metric_key, p_start, p_end, p_kind, p_options,
    private.brand_source_connected(p_brand_id, v_source), private.brand_source_query_ok(p_brand_id, v_source));
end;
$$;

revoke all on function private.compute_metric_snapshot_for(uuid, uuid, text, date, date, text, jsonb, boolean, boolean) from public, anon;
-- INVOKER: citește prin RLS-ul apelantului, ca și compute_metric_snapshot. service_role (workerul) o cheamă doar din
-- metric_drop_candidates, care îi dă clientul și brandul explicit.
grant execute on function private.compute_metric_snapshot_for(uuid, uuid, text, date, date, text, jsonb, boolean, boolean) to authenticated, service_role;
grant execute on function private.metric_observations(text, text, uuid, uuid, text, date, date, text) to service_role;

-- 2. De unde vine schimbarea ------------------------------------------------------------------------------------------
-- Segmentul cu cea mai mare contribuție la schimbarea totalului, în sensul schimbării (la o scădere: segmentul care a
-- pierdut cel mai mult). Azi doar pentru sesiuni, pe canal (web_daily.channel_group): aceleași rânduri din care se
-- calculează metrica (web_metric_observations), deci segmentele se adună exact la total.
-- Un canal fără rânduri într-o perioadă care are date înseamnă zero sesiuni raportate de sursă pe acel canal (sursa nu
-- trimite rânduri cu zero); o perioadă fără niciun rând nu are total, deci nu are nici răspuns (null, nu zero).
create function private.metric_change_driver(
  p_tenant_id uuid, p_brand_id uuid, p_metric_key text, p_start date, p_end date, p_cmp_start date, p_cmp_end date
) returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_out jsonb;
begin
  if p_metric_key not in ('ga4_sessions', 'ga4_engaged_sessions') then
    return null;
  end if;

  with seg as (
    select coalesce(nullif(d.channel_group, ''), '(neatribuit)') as label,
           sum(case p_metric_key when 'ga4_sessions' then d.sessions else d.engaged_sessions end)
             filter (where d.date between p_start and p_end) as cur,
           sum(case p_metric_key when 'ga4_sessions' then d.sessions else d.engaged_sessions end)
             filter (where d.date between p_cmp_start and p_cmp_end) as prev
    from public.web_daily d
    where d.tenant_id = p_tenant_id and d.brand_id = p_brand_id and d.window_days = 1
      and (d.date between p_start and p_end or d.date between p_cmp_start and p_cmp_end)
    group by 1
  ), tot as (
    select sum(cur) as cur, sum(prev) as prev from seg
  ), ranked as (
    select s.label, coalesce(s.cur, 0) as cur, coalesce(s.prev, 0) as prev,
           (coalesce(s.cur, 0) - coalesce(s.prev, 0)) as delta, (t.cur - t.prev) as total_delta
    from seg s cross join tot t
    where t.cur is not null and t.prev is not null and t.cur <> t.prev
  )
  select jsonb_build_object(
           'dimension', 'channel',
           'label', r.label,
           'value', r.cur,
           'comparison_value', r.prev,
           'absolute_change', metrics.change(r.cur, r.prev, 'count') -> 'absolute_change',
           'relative_change', metrics.change(r.cur, r.prev, 'count') -> 'relative_change')
    into v_out
  from ranked r
  where r.delta * sign(r.total_delta) > 0
  order by r.delta * sign(r.total_delta) desc, r.label
  limit 1;

  return v_out;
end;
$$;

revoke all on function private.metric_change_driver(uuid, uuid, text, date, date, date, date) from public, anon;
grant execute on function private.metric_change_driver(uuid, uuid, text, date, date, date, date) to authenticated, service_role;

-- Poarta pentru ecrane: aceeași regulă de acces ca brand_metrics (E8). Perioada de comparație vine de la apelant, din
-- `evidence_query.comparison_period` al metricii (intervalul folosit efectiv, AB), ca segmentul să explice exact
-- variația afișată.
create function public.brand_metric_change_driver(
  p_brand_id uuid, p_metric_key text, p_start date, p_end date, p_cmp_start date, p_cmp_end date
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  -- Același răspuns pentru brand inexistent, brand străin și sesiune lipsă (fără oracol).
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400
     or p_cmp_start is null or p_cmp_end is null or p_cmp_end < p_cmp_start or p_cmp_end - p_cmp_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if not exists (select 1 from public.metric_definitions_current d where d.metric_key = p_metric_key) then
    raise exception 'Metrică necunoscută sau retrasă: %', p_metric_key using errcode = '22023';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return jsonb_build_object(
    'metric_key', p_metric_key,
    'period', jsonb_build_object('start', p_start, 'end', p_end),
    'comparison_period', jsonb_build_object('start', p_cmp_start, 'end', p_cmp_end),
    'driver', private.metric_change_driver(v_tenant, p_brand_id, p_metric_key, p_start, p_end, p_cmp_start, p_cmp_end));
end;
$$;

comment on function public.brand_metric_change_driver(uuid, text, date, date, date, date) is
  'Segmentul care a contribuit cel mai mult la schimbarea unei metrici între două perioade (decizia BZ); azi doar sesiunile, pe canal. `driver` e null când metrica nu are defalcare sau când schimbarea nu are un segment în sensul ei. Contract: docs/contracts/change-driver.md.';
revoke all on function public.brand_metric_change_driver(uuid, text, date, date, date, date) from public, anon;
grant execute on function public.brand_metric_change_driver(uuid, text, date, date, date, date) to authenticated, service_role;

-- 3. Coada alertelor: tipul `metric_drop` -----------------------------------------------------------------------------
-- O alertă de scădere nu vine dintr-o rulare: nu are sync_run, are metrica și prima zi a săptămânii. Rândurile vechi
-- (refresh_failed, refresh_partial) rămân neschimbate, cu sync_run obligatoriu.
alter table public.ops_notifications drop constraint ops_notifications_kind_check;
alter table public.ops_notifications add constraint ops_notifications_kind_check
  check (kind in ('refresh_failed', 'refresh_partial', 'metric_drop'));
alter table public.ops_notifications alter column sync_run_id drop not null;
alter table public.ops_notifications
  add column metric_key   text check (metric_key ~ '^[a-z0-9_]+$'),
  add column period_start date;
alter table public.ops_notifications add constraint ops_notifications_origin_check check (
  (kind = 'metric_drop' and sync_run_id is null and brand_id is not null and metric_key is not null and period_start is not null)
  or (kind <> 'metric_drop' and sync_run_id is not null and metric_key is null and period_start is null)
);
create unique index ops_notifications_metric_drop_key
  on public.ops_notifications (brand_id, metric_key, period_start) where kind = 'metric_drop';
comment on table public.ops_notifications is
  'Coada alertelor interne: un rând per sync_run eșuat sau parțial și un rând per brand, metrică și săptămână la o scădere bruscă (metric_drop, decizia BZ). Idempotent, cu status pending până la trimitere. Nu se pierde fără secret sau contacte.';

-- 4. Scăderile bruște de la o săptămână la alta -----------------------------------------------------------------------
-- Săptămâna = luni–duminică, în Europe/Bucharest. Se compară ultima săptămână încheiată (sau cea cerută) cu cea de
-- dinainte, cu același calcul ca pe ecrane (metrics.compute). Intră doar valorile cu status `ok` (date complete în
-- săptămână) și cu o comparație completă: o colectare lipsă nu trebuie să arate ca o scădere.
-- Indicatorii: metricile din registru de pe „Imagine de ansamblu" la care o scădere e nefavorabilă (higher_is_better).
-- La numărători (aggregation = sum) săptămâna de referință trebuie să aibă cel puțin p_min_base: 6 → 3 nu e un semnal.
create function public.metric_drop_candidates(
  p_threshold_percent numeric default 30,
  p_week_start date default null,
  p_min_base numeric default 100
) returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_keys  constant text[] := array['ga4_sessions', 'gsc_clicks', 'gsc_ctr', 'seomonitor_visibility_latest',
                                   'seomonitor_keywords_top10', 'ai_sov', 'ai_mention_rate'];
  v_today date := (now() at time zone 'Europe/Bucharest')::date;
  v_start date := coalesce(p_week_start, date_trunc('week', v_today::timestamp)::date - 7);
  v_end   date := v_start + 6;
  v_brand record;
  v_key   text;
  v_def   record;
  v_item  jsonb;
  v_m     jsonb;
  v_cmp   jsonb;
  v_out   jsonb := '[]'::jsonb;
begin
  if p_threshold_percent is null or p_threshold_percent <= 0 or p_threshold_percent > 100
     or p_min_base is null or p_min_base < 0 then
    raise exception 'Prag invalid' using errcode = '22023';
  end if;
  if extract(isodow from v_start) <> 1 or v_end >= v_today then
    raise exception 'Săptămâna trebuie să înceapă luni și să fie încheiată' using errcode = '22023';
  end if;

  -- Regula 3: fiecare calcul primește explicit clientul și brandul rândului din brands.
  for v_brand in
    select b.tenant_id, b.id, b.name
    from public.brands b join public.tenants t on t.id = b.tenant_id
    where b.status = 'active' and t.status = 'active'
    order by b.tenant_id, b.name, b.id
  loop
    foreach v_key in array v_keys loop
      select d.name_ro, d.unit, d.aggregation, d.direction, d.primary_source into v_def
      from public.metric_definitions_current d where d.metric_key = v_key;
      continue when not found or v_def.direction <> 'higher_is_better';

      -- Fără utilizator nu există „conexiunea văzută de cititor": se declară conectată, iar filtrul e statusul `ok`,
      -- care cere date complete în săptămână. O sursă fără date dă `unavailable` și nu intră.
      v_item := private.compute_metric_snapshot_for(
        v_brand.tenant_id, v_brand.id, v_key, v_start, v_end, 'custom',
        jsonb_build_object('device', case when v_key like 'seomonitor\_%' then 'desktop' end), true, true);
      v_m := v_item -> 'metric';
      continue when v_m ->> 'status' <> 'ok';
      continue when exists (
        select 1 from jsonb_array_elements(coalesce(v_item -> 'warnings', '[]'::jsonb)) w
        where w ->> 'code' in ('comparison_partial', 'comparison_unavailable', 'comparison_matched'));
      continue when (v_m ->> 'relative_change') is null or (v_m ->> 'relative_change')::numeric > -p_threshold_percent;
      continue when v_def.aggregation = 'sum' and (v_m ->> 'comparison_value')::numeric < p_min_base;

      v_cmp := v_m -> 'evidence_query' -> 'comparison_period';
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'tenant_id', v_brand.tenant_id,
        'brand_id', v_brand.id,
        'brand_name', v_brand.name,
        'metric_key', v_key,
        'metric_name', v_def.name_ro,
        'source', v_def.primary_source,
        'unit', v_def.unit,
        'value', v_m -> 'value',
        'comparison_value', v_m -> 'comparison_value',
        'relative_change', v_m -> 'relative_change',
        'period', jsonb_build_object('start', v_start, 'end', v_end),
        'comparison_period', v_cmp,
        'driver', private.metric_change_driver(v_brand.tenant_id, v_brand.id, v_key, v_start, v_end,
                                               (v_cmp ->> 'start')::date, (v_cmp ->> 'end')::date)));
    end loop;
  end loop;

  return jsonb_build_object(
    'threshold_percent', p_threshold_percent,
    'min_base', p_min_base,
    'period', jsonb_build_object('start', v_start, 'end', v_end),
    'candidates', v_out);
end;
$$;

comment on function public.metric_drop_candidates(numeric, date, numeric) is
  'Scăderile de cel puțin p_threshold_percent de la o săptămână la alta ale indicatorilor principali, pe date complete (decizia BZ). Doar service_role: o cheamă workerul de alerte. Contract: docs/contracts/drop-alerts.md.';
revoke all on function public.metric_drop_candidates(numeric, date, numeric) from public, anon, authenticated;
grant execute on function public.metric_drop_candidates(numeric, date, numeric) to service_role;
