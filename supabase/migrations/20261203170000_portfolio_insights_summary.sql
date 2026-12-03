-- Etapa 3, felia 7 din planul machetei (decizia AT): Portofoliu și Analize și acțiuni, din date deja existente.
--
-- 1. metrics.action_state și metrics.portfolio_trend: cele două reguli de grupare, ca funcții pure.
-- 2. public.brand_portfolio_status: rândul unui brand în Portofoliu (starea și acțiunile deschise).
-- 3. public.brand_insights_summary: cardurile din Analize și acțiuni.
--
-- SECURITY INVOKER peste tot: RLS-ul tabelelor se aplică cititorului. Niciun tabel, nicio politică și nicio permisiune
-- existentă nu se schimbă.

-- 1. Regulile ---------------------------------------------------------------------------------------------------------

-- Cele trei stări din machetă, peste stările existente ale unei acțiuni. O acțiune anulată nu are stare.
create function metrics.action_state(p_status text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_status in ('proposed', 'agreed') then 'open'
    when p_status = 'in_progress' then 'in_progress'
    when p_status in ('done', 'measured') then 'closed'
  end;
$$;
comment on function metrics.action_state(text) is
  'Starea afișată a unei acțiuni: open (propusă sau agreată), in_progress, closed (finalizată sau măsurată). NULL pentru anulată.';

-- Starea unui brand în portofoliu, din câți indicatori au urcat și câți au scăzut față de perioada de comparație.
-- Scăderea are întâietate: un brand cu doi indicatori în scădere e „de urmărit” oricâți alții au urcat.
create function metrics.portfolio_trend(p_up integer, p_down integer, p_compared integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_compared, 0) = 0 then null
    when coalesce(p_down, 0) >= 2 then 'watch'
    when coalesce(p_up, 0) >= 3 then 'growing'
    else 'stable'
  end;
$$;
comment on function metrics.portfolio_trend(integer, integer, integer) is
  'watch = cel puțin doi indicatori în scădere; growing = cel puțin trei în creștere; altfel stable. NULL fără niciun indicator comparabil.';

-- 2. Portofoliul ------------------------------------------------------------------------------------------------------
-- Pagina citește fiecare brand separat, cu drepturile cititorului (ca până acum): un brand căzut nu le ascunde pe
-- celelalte și nicio funcție nu citește mai multe branduri deodată. Funcția de aici e rândul unui brand.
--
-- Indicatorii (`p_metric_keys`) sunt cei din tabelul paginii; variațiile vin din `brand_metrics`, deci sunt exact cele
-- afișate pe rândul brandului. „În creștere” și „în scădere” țin cont de direcția din registru: la un indicator la care
-- mai puțin e mai bine, o valoare mai mică e creștere. Indicatorii neutri și cei fără comparație nu se numără.
--
-- Acțiunile: cele deschise sau în lucru, din analizele publicate, în ordinea termenului. Ce vede fiecare cititor
-- rămâne hotărât de RLS (clientul nu vede acțiunile doar propuse).
create function public.brand_portfolio_status(p_brand_id uuid, p_start date, p_end date, p_kind text default 'custom', p_metric_keys text[] default null, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_today  date := (now() at time zone 'Europe/Bucharest')::date;
  v_resp   jsonb;
  v_up     integer;
  v_down   integer;
  v_cmp    integer;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if coalesce(p_kind, '') not in ('custom', 'mtd', 'yoy') then
    raise exception 'Tip de perioadă necunoscut: %', p_kind using errcode = '22023';
  end if;
  if p_metric_keys is null or cardinality(p_metric_keys) < 1 or cardinality(p_metric_keys) > 8
     or exists (select 1 from unnest(p_metric_keys) k where k is null)
     or (select count(distinct k) from unnest(p_metric_keys) k) <> cardinality(p_metric_keys) then
    raise exception 'Între 1 și 8 indicatori distincți' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_metric_keys) k where not exists (select 1 from public.metric_definitions_current d where d.metric_key = k)) then
    raise exception 'Indicator necunoscut' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'Limită invalidă' using errcode = '22023';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  v_resp := public.brand_metrics(p_brand_id, p_metric_keys, p_start, p_end, p_kind);
  select count(*) filter (where x.delta > 0), count(*) filter (where x.delta < 0), count(*)
    into v_up, v_down, v_cmp
  from (
    select case d.direction when 'higher_is_better' then (i ->> 'absolute_change')::numeric
                            when 'lower_is_better' then -((i ->> 'absolute_change')::numeric) end as delta
    from jsonb_array_elements(v_resp -> 'data') i
    join public.metric_definitions_current d on d.metric_key = i ->> 'metric_key'
    where d.direction <> 'neutral'
      and jsonb_typeof(i -> 'value') = 'number' and jsonb_typeof(i -> 'absolute_change') = 'number'
  ) x;

  return (
    with a as (
      select ac.id, ac.title, ac.due_date, metrics.action_state(ac.status) as state,
             (ac.due_date is not null and ac.due_date < v_today) as overdue, ac.created_at
      from public.actions ac
      where ac.tenant_id = v_tenant and ac.brand_id = p_brand_id
        and metrics.action_state(ac.status) in ('open', 'in_progress')
        and exists (select 1 from public.insights i
                    where i.tenant_id = ac.tenant_id and i.brand_id = ac.brand_id and i.id = ac.insight_id and i.status = 'published')
    )
    select jsonb_build_object(
      'as_of', v_today,
      'metric_keys', to_jsonb(p_metric_keys),
      'status', metrics.portfolio_trend(v_up, v_down, v_cmp),
      'up', v_up, 'down', v_down, 'compared', v_cmp,
      'open_actions', jsonb_build_object(
        'value', (select count(*) from a),
        'open', (select count(*) from a where a.state = 'open'),
        'in_progress', (select count(*) from a where a.state = 'in_progress'),
        'overdue', (select count(*) from a where a.overdue)),
      'actions', coalesce((
        select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'due_date', t.due_date, 'state', t.state, 'overdue', t.overdue)
                         order by t.due_date nulls last, t.created_at, t.id)
        from (select * from a order by a.due_date nulls last, a.created_at, a.id limit p_limit) t), '[]'::jsonb)));
end;
$$;
comment on function public.brand_portfolio_status(uuid, date, date, text, text[], integer) is
  'Rândul unui brand în Portofoliu: starea (în creștere, de urmărit, stabil) din variațiile indicatorilor și acțiunile deschise din analizele publicate.';

revoke all on function public.brand_portfolio_status(uuid, date, date, text, text[], integer) from public, anon;
grant execute on function public.brand_portfolio_status(uuid, date, date, text, text[], integer) to authenticated, service_role;

-- 3. Analize și acțiuni -------------------------------------------------------------------------------------------------
-- Numărătorile sunt ale stării de acum, nu ale perioadei alese: analizele publicate și acțiunile încheiate în
-- ultimele `p_window_days` zile (în ora României, cu ziua de azi), acțiunile deschise și cele în lucru acum.
-- Ce vede fiecare cititor rămâne hotărât de RLS: clientul numără doar analizele publicate și acțiunile lor agreate.
create function public.brand_insights_summary(p_brand_id uuid, p_window_days integer default 90)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_today  date := (now() at time zone 'Europe/Bucharest')::date;
  v_from   date;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_window_days is null or p_window_days < 1 or p_window_days > 366 then
    raise exception 'Fereastră invalidă' using errcode = '22023';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_from := v_today - (p_window_days - 1);

  return jsonb_build_object(
    'as_of', v_today,
    'window', jsonb_build_object('days', p_window_days, 'from', v_from, 'to', v_today),
    -- O analiză înlocuită de o versiune nouă nu se numără a doua oară: rămâne în numărătoare versiunea în vigoare.
    'published', (
      select count(*) from public.insights i
      where i.tenant_id = v_tenant and i.brand_id = p_brand_id and i.status = 'published'
        and (i.published_at at time zone 'Europe/Bucharest')::date between v_from and v_today),
    'actions', (
      select jsonb_build_object(
        'open', count(*) filter (where metrics.action_state(a.status) = 'open'),
        'in_progress', count(*) filter (where metrics.action_state(a.status) = 'in_progress'),
        'closed', count(*) filter (where metrics.action_state(a.status) = 'closed' and a.implemented_at between v_from and v_today),
        'overdue', count(*) filter (where metrics.action_state(a.status) in ('open', 'in_progress') and a.due_date is not null and a.due_date < v_today))
      from public.actions a
      where a.tenant_id = v_tenant and a.brand_id = p_brand_id));
end;
$$;
comment on function public.brand_insights_summary(uuid, integer) is
  'Cardurile din Analize și acțiuni: analizele publicate și acțiunile încheiate în fereastră, acțiunile deschise și cele în lucru acum.';

revoke all on function public.brand_insights_summary(uuid, integer) from public, anon;
grant execute on function public.brand_insights_summary(uuid, integer) to authenticated, service_role;

revoke all on all functions in schema metrics from public, anon;
grant execute on all functions in schema metrics to authenticated, service_role;
