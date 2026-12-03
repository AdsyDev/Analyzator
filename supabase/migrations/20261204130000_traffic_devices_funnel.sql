-- Etapa 5, punctul 7 din planul machetei (decizia BD): traficul pe dispozitive și sesiunile cu eveniment cheie.
--
--   1. `web_device_daily`: raportul GA4 pe zi × categorie de dispozitiv, scris doar de worker;
--   2. `metrics.device_group` și `metrics.key_event_sessions`: gruparea dispozitivelor și numărul de sesiuni cu
--      eveniment cheie, din rata raportată de sursă;
--   3. `brand_traffic_devices`: împărțirea sesiunilor pe dispozitive și treptele „De la vizită la acțiune”.
-- Nu schimbă niciun tabel, nicio funcție și nicio permisiune existentă.

-- 1. Raportul pe dispozitive -----------------------------------------------------------------------------------------------

create table public.web_device_daily (
  id                     bigint generated always as identity primary key,
  tenant_id              uuid not null,
  brand_id               uuid not null,
  date                   date not null,
  -- `deviceCategory`, cum o dă sursa, cu litere mici (desktop, mobile, tablet, smart tv…). Gruparea e în `metrics.device_group`.
  device_category        text not null check (device_category = lower(btrim(device_category)) and length(device_category) between 1 and 64),

  sessions               bigint check (sessions >= 0),
  engaged_sessions       bigint check (engaged_sessions >= 0),
  -- `sessionKeyEventRate`, neschimbată: partea din sesiuni în care a avut loc cel puțin un eveniment cheie (0–1).
  session_key_event_rate numeric check (session_key_event_rate between 0 and 1),

  source_id              uuid not null,
  sync_run_id            uuid references public.sync_runs (id) on delete set null,
  collected_at           timestamptz not null,
  collection_method      text not null default 'api' check (collection_method in ('api', 'csv')),
  payload_hash           text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  window_days            smallint not null default 1 check (window_days between 1 and 366),
  source_timezone        text not null,
  schema_version         text not null,
  updated_at             timestamptz not null default now(),

  unique (tenant_id, brand_id, date, device_category),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict,
  foreign key (tenant_id, source_id) references public.source_connections (tenant_id, id) on delete restrict
);
comment on table public.web_device_daily is
  'GA4 runReport pe zi × deviceCategory (decizia BD): sesiuni, sesiuni cu implicare și rata sesiunilor cu eveniment cheie. Data în fusul proprietății GA4. Zilele fără rânduri sunt neconfirmate, nu zero.';
create trigger web_device_daily_updated_at before update on public.web_device_daily
  for each row execute function private.set_updated_at();

alter table public.web_device_daily enable row level security;
revoke all on public.web_device_daily from public, anon, authenticated;
grant select on public.web_device_daily to authenticated;
grant all on public.web_device_daily to service_role;

create policy web_device_daily_select on public.web_device_daily for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy web_device_daily_insert on public.web_device_daily for insert to authenticated
  with check (false);
create policy web_device_daily_update on public.web_device_daily for update to authenticated
  using (false);
create policy web_device_daily_delete on public.web_device_daily for delete to authenticated
  using (false);

-- 2. Funcțiile pure ----------------------------------------------------------------------------------------------------------

-- Cele trei categorii din filtrul paginii; orice altceva raportat de sursă (de ex. smart tv) e `other`, nu se pierde
-- și nu se trece la una dintre cele trei.
create function metrics.device_group(p_category text)
returns text language sql immutable set search_path = '' as $$
  select case lower(btrim(p_category))
    when 'mobile' then 'mobile'
    when 'desktop' then 'desktop'
    when 'tablet' then 'tablet'
    else case when p_category is null or btrim(p_category) = '' then null else 'other' end
  end;
$$;
comment on function metrics.device_group(text) is
  'Grupa unui deviceCategory GA4: mobile, desktop, tablet sau other (orice altă categorie raportată). NULL pentru lipsă.';

-- Sursa nu raportează numărul de sesiuni cu eveniment cheie, ci rata lor din sesiuni. Numărul e produsul celor două,
-- care trebuie să dea un întreg (rata e chiar numărul împărțit la sesiuni). Dacă produsul nu e la cel mult 0,01 de un
-- întreg, rata a venit rotunjită și numărul nu se poate reface exact: rămâne NULL, nu o estimare.
create function metrics.key_event_sessions(p_sessions numeric, p_rate numeric)
returns numeric language sql immutable set search_path = '' as $$
  select case
    when p_sessions is null or p_rate is null or p_sessions < 0 or p_rate < 0 or p_rate > 1 then null
    when abs(p_sessions * p_rate - round(p_sessions * p_rate)) > 0.01 then null
    else round(p_sessions * p_rate)
  end;
$$;
comment on function metrics.key_event_sessions(numeric, numeric) is
  'Sesiunile cu cel puțin un eveniment cheie: sesiuni × rata raportată de sursă, doar când produsul e un întreg (toleranță 0,01). Altfel NULL.';

revoke all on all functions in schema metrics from public, anon;
grant execute on all functions in schema metrics to authenticated, service_role;

-- 3. Dispozitive și trepte ---------------------------------------------------------------------------------------------------

-- Împărțirea sesiunilor perioadei pe dispozitive și cele trei trepte: sesiuni, sesiuni cu implicare, sesiuni cu
-- eveniment cheie. Toate numerele vin din același raport (`web_device_daily`), deci dispozitivele se adună la prima treaptă.
--
-- Acoperire: raportul pe dispozitive e mai nou decât restul traficului. Dacă o zi a perioadei are trafic colectat
-- (`web_daily`) și nu are rânduri pe dispozitive, numerele ar fi ale unei părți din perioadă și nu s-ar potrivi cu
-- cardurile paginii. Atunci `complete` e false și nu se întoarce niciun număr; `coverage` spune câte zile lipsesc și
-- de când există defalcarea.
--
-- `p_device` (mobile, desktop, tablet) filtrează doar treptele; împărțirea pe dispozitive rămâne întreagă.
-- O sumă la care lipsește o valoare rămâne NULL (nu se adună doar ce există).
create function public.brand_traffic_devices(p_brand_id uuid, p_start date, p_end date, p_device text default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant  uuid;
  v_traffic integer;
  v_missing integer;
  v_first   date;
  v_total   numeric;
  v_devices jsonb;
  v_funnel  jsonb;
  v_as_of   date;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_device is not null and p_device not in ('mobile', 'desktop', 'tablet') then
    raise exception 'Dispozitiv invalid' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'ga4') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  select count(*), count(*) filter (where not exists (
           select 1 from public.web_device_daily w
           where w.tenant_id = v_tenant and w.brand_id = p_brand_id and w.window_days = 1 and w.date = t.date))
    into v_traffic, v_missing
  from (select distinct d.date from public.web_daily d
        where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.window_days = 1 and d.date between p_start and p_end) t;
  select min(w.date) into v_first from public.web_device_daily w
  where w.tenant_id = v_tenant and w.brand_id = p_brand_id and w.window_days = 1;

  if v_missing > 0 then
    return jsonb_build_object(
      'connected', true, 'complete', false,
      'coverage', jsonb_build_object('traffic_days', v_traffic, 'missing_days', v_missing, 'covered_from', v_first),
      'device', p_device, 'sessions', null, 'devices', '[]'::jsonb, 'funnel', null, 'data_as_of', null);
  end if;

  select sum(w.sessions), max(w.date) into v_total, v_as_of
  from public.web_device_daily w
  where w.tenant_id = v_tenant and w.brand_id = p_brand_id and w.window_days = 1 and w.date between p_start and p_end;

  select coalesce(jsonb_agg(jsonb_build_object(
           'device', g.device, 'sessions', g.sessions, 'share_pct', metrics.ratio(g.sessions, v_total, 100))
         order by g.sessions desc nulls last, g.device), '[]'::jsonb)
    into v_devices
  from (select metrics.device_group(w.device_category) as device,
               case when count(*) filter (where w.sessions is null) > 0 then null else sum(w.sessions) end as sessions
        from public.web_device_daily w
        where w.tenant_id = v_tenant and w.brand_id = p_brand_id and w.window_days = 1 and w.date between p_start and p_end
        group by 1) g;

  select jsonb_build_object(
           'sessions', f.sessions, 'engaged_sessions', f.engaged, 'key_event_sessions', f.with_key_event,
           'engaged_pct', metrics.ratio(f.engaged, f.sessions, 100),
           'key_event_pct', metrics.ratio(f.with_key_event, f.sessions, 100))
    into v_funnel
  from (select case when count(*) = 0 or count(*) filter (where w.sessions is null) > 0 then null else sum(w.sessions) end as sessions,
               case when count(*) = 0 or count(*) filter (where w.engaged_sessions is null) > 0 then null else sum(w.engaged_sessions) end as engaged,
               case when count(*) = 0 or count(*) filter (where metrics.key_event_sessions(w.sessions, w.session_key_event_rate) is null) > 0 then null
                    else sum(metrics.key_event_sessions(w.sessions, w.session_key_event_rate)) end as with_key_event
        from public.web_device_daily w
        where w.tenant_id = v_tenant and w.brand_id = p_brand_id and w.window_days = 1 and w.date between p_start and p_end
          and (p_device is null or metrics.device_group(w.device_category) = p_device)) f;

  return jsonb_build_object(
    'connected', true, 'complete', true,
    'coverage', jsonb_build_object('traffic_days', v_traffic, 'missing_days', 0, 'covered_from', v_first),
    'device', p_device, 'sessions', v_total, 'devices', v_devices, 'funnel', v_funnel, 'data_as_of', v_as_of);
end;
$$;
comment on function public.brand_traffic_devices(uuid, date, date, text) is
  'Sesiunile perioadei pe dispozitive și treptele sesiuni, sesiuni cu implicare, sesiuni cu eveniment cheie (decizia BD), din web_device_daily. Fără numere când perioada nu e acoperită complet. SECURITY INVOKER; verifică has_brand_access (E8).';

revoke all on function public.brand_traffic_devices(uuid, date, date, text) from public, anon;
grant execute on function public.brand_traffic_devices(uuid, date, date, text) to authenticated, service_role;
