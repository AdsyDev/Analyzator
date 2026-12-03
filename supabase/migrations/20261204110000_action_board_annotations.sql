-- Etapa 5, punctul 3 din planul machetei (decizia BB): tabla de acțiuni și adnotările de pe grafice.
--
--   1. `actions.priority`: prioritatea unei acțiuni (1 = mare, 3 = mică), opțională;
--   2. `brand_action_board`: acțiunile brandului grupate pe cele trei stări afișate, cu aceeași regulă ca pe carduri;
--   3. `annotations`: evenimentele notate de echipă, care apar ca linii verticale pe graficele de evoluție;
--   4. `brand_annotations`: lista lor, plus schimbările setului de competitori, recunoscute automat.
-- Nu schimbă nicio permisiune existentă și nu atinge datele colectate.

-- 1. Prioritatea ---------------------------------------------------------------------------------------------------------------

alter table public.actions add column priority smallint check (priority between 1 and 3);
comment on column public.actions.priority is
  'Prioritatea acțiunii: 1 = mare, 2 = medie, 3 = mică (aceeași scară ca la recomandări). NULL = nestabilită; nu se presupune una.';
-- Aceleași roluri care scriu restul acțiunii (RLS neschimbat); statusul rămâne al jurnalului de tranziții.
grant insert (priority) on public.actions to authenticated;
grant update (priority) on public.actions to authenticated;

-- 2. Tabla de acțiuni ----------------------------------------------------------------------------------------------------------

-- Acțiunile brandului, pe stările din `metrics.action_state`. Cele deschise și cele în lucru sunt starea de acum; cele
-- încheiate și cele anulate intră doar dacă s-au închis în fereastră, ca pe cardurile din `brand_insights_summary`
-- (numărătorile celor două funcții sunt egale, testat). Nu depinde de perioada aleasă în pagină.
-- SECURITY INVOKER: clientul primește doar ce îi dă RLS (acțiunile agreate sau mai departe ale analizelor publicate).
create function public.brand_action_board(p_brand_id uuid, p_window_days integer default 90)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_today  date := (now() at time zone 'Europe/Bucharest')::date;
  v_from   date;
  v_limit  constant integer := 100;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_window_days is null or p_window_days < 1 or p_window_days > 366 then
    raise exception 'Fereastră invalidă' using errcode = '22023';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_from := v_today - (p_window_days - 1);

  return (
    with shown as (
      select a.id, a.title, a.status, a.due_date, a.priority, a.effort, a.tracked_metric_key, a.result_note, a.implemented_at,
             a.responsible_user_id, a.created_at, a.updated_at,
             coalesce(metrics.action_state(a.status), 'cancelled') as state,
             i.id as insight_id, i.title as insight_title, i.status as insight_status
      from public.actions a
      join public.insights i on i.tenant_id = a.tenant_id and i.brand_id = a.brand_id and i.id = a.insight_id
      where a.tenant_id = v_tenant and a.brand_id = p_brand_id
        and (metrics.action_state(a.status) in ('open', 'in_progress')
             or (metrics.action_state(a.status) = 'closed' and a.implemented_at between v_from and v_today)
             -- O acțiune anulată nu se mai modifică, deci `updated_at` e momentul anulării.
             or (a.status = 'cancelled' and (a.updated_at at time zone 'Europe/Bucharest')::date between v_from and v_today))
    ), ranked as (
      -- Deschisele și cele în lucru: în ordinea termenului, cele fără termen la urmă. Restul: cele mai recente întâi.
      select s.*, row_number() over (partition by s.state order by
               case when s.state in ('open', 'in_progress') then coalesce(s.due_date, 'infinity'::date) end,
               case when s.state = 'closed' then s.implemented_at end desc nulls last,
               case when s.state = 'cancelled' then s.updated_at end desc nulls last,
               s.created_at, s.id) as rn
      from shown s
    )
    select jsonb_build_object(
      'as_of', v_today,
      'window', jsonb_build_object('days', p_window_days, 'from', v_from, 'to', v_today),
      'can_edit', private.has_brand_role(p_brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]),
      'limit', v_limit,
      'counts', jsonb_build_object(
        'open', count(*) filter (where r.state = 'open'),
        'in_progress', count(*) filter (where r.state = 'in_progress'),
        'closed', count(*) filter (where r.state = 'closed'),
        'cancelled', count(*) filter (where r.state = 'cancelled')),
      'actions', coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'title', r.title, 'state', r.state, 'stage', r.status,
          'owner', jsonb_build_object('id', r.responsible_user_id, 'name', 'Utilizator ' || left(r.responsible_user_id::text, 8), 'role', 'Echipa agenției'),
          'due', r.due_date,
          'overdue', r.state in ('open', 'in_progress') and r.due_date is not null and r.due_date < v_today,
          'priority', r.priority,
          'effort', r.effort,
          'tracked_metric', case when r.tracked_metric_key is null then null
                                 else jsonb_build_object('metric_key', r.tracked_metric_key, 'label', coalesce(t.name_ro, r.tracked_metric_key)) end,
          'result_note', r.result_note,
          'implemented_at', r.implemented_at,
          'insight', jsonb_build_object('id', r.insight_id, 'title', r.insight_title, 'status', r.insight_status))
        order by array_position(array['open', 'in_progress', 'closed', 'cancelled'], r.state), r.rn) filter (where r.rn <= v_limit), '[]'::jsonb))
    from ranked r
    left join public.metric_definitions_current t on t.metric_key = r.tracked_metric_key);
end;
$$;
comment on function public.brand_action_board(uuid, integer) is
  'Tabla de acțiuni (decizia BB): acțiunile brandului pe stările open, in_progress, closed și cancelled, cu numărătorile egale cu cele din brand_insights_summary. Cel mult 100 pe stare.';
revoke all on function public.brand_action_board(uuid, integer) from public, anon;
grant execute on function public.brand_action_board(uuid, integer) to authenticated, service_role;

-- 3. Adnotările ----------------------------------------------------------------------------------------------------------------

create table public.annotations (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  brand_id    uuid not null,
  -- Ziua evenimentului, în calendarul României.
  occurred_on date not null check (occurred_on between date '2000-01-01' and date '2100-12-31'),
  -- Eticheta scurtă de pe grafic.
  label       text not null check (label = btrim(label) and length(label) between 1 and 30 and label !~ '[[:cntrl:]]'),
  -- Modulele pe ale căror grafice apare; lista goală = toate graficele de evoluție.
  modules     text[] not null default '{}'
              check (modules <@ array['overview', 'ai', 'seo', 'traffic', 'ux', 'social', 'listening', 'paid', 'competition']::text[]),
  created_by  uuid not null references auth.users (id) on delete restrict,
  created_at  timestamptz not null default now(),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict
);
comment on table public.annotations is
  'Evenimentele notate de echipa agenției pentru un brand (decizia BB): apar ca linii verticale pe graficele de evoluție ale modulelor alese. O adnotare nu se modifică: se șterge și se adaugă alta.';

-- Aceeași etichetă în aceeași zi, o singură dată, oricum ar fi scrisă cu litere mari sau mici.
create unique index annotations_day_label_key on public.annotations (tenant_id, brand_id, occurred_on, lower(label));

-- Eticheta fără spații duble, modulele fără dubluri și în ordine: aceeași adnotare are o singură formă.
create function private.annotations_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.label := btrim(regexp_replace(new.label, '[[:space:]]+', ' ', 'g'));
  new.modules := coalesce((select array_agg(distinct m order by m) from unnest(new.modules) m), '{}');
  return new;
end;
$$;
revoke all on function private.annotations_before_insert() from public, anon, authenticated;
create trigger annotations_before_insert before insert on public.annotations
  for each row execute function private.annotations_before_insert();

alter table public.annotations enable row level security;
revoke all on public.annotations from public, anon, authenticated;
grant select on public.annotations to authenticated;
grant insert (tenant_id, brand_id, occurred_on, label, modules, created_by) on public.annotations to authenticated;
grant delete on public.annotations to authenticated;
grant all on public.annotations to service_role;

-- Citește oricine are acces la brand: adnotările sunt pe graficele pe care le vede și clientul. Scrie echipa agenției,
-- aceleași roluri care scriu acțiunile.
create policy annotations_select on public.annotations for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy annotations_insert on public.annotations for insert to authenticated
  with check (private.has_brand_role(brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]) and created_by = (select auth.uid()));
create policy annotations_update on public.annotations for update to authenticated using (false);
create policy annotations_delete on public.annotations for delete to authenticated
  using (private.has_brand_role(brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]));

-- 4. Lista -------------------------------------------------------------------------------------------------------------------------

-- Adnotările brandului, cele mai recente întâi, plus schimbările setului de competitori (fiecare versiune de după prima),
-- pe graficele care compară brandul cu competitorii. Schimbările de set nu sunt rânduri în tabelă: vin din `competitor_sets`.
create function public.brand_annotations(p_brand_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_limit  constant integer := 300;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return jsonb_build_object(
    'can_edit', private.has_brand_role(p_brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]),
    'limit', v_limit,
    'total', (select count(*) from public.annotations a where a.tenant_id = v_tenant and a.brand_id = p_brand_id),
    'annotations', coalesce((
      select jsonb_agg(x.item order by x.day desc, x.created_at desc, x.key)
      from (
        (select a.occurred_on as day, a.created_at, a.id::text as key, jsonb_build_object(
            'id', a.id, 'kind', 'note', 'date', a.occurred_on, 'label', a.label, 'modules', to_jsonb(a.modules),
            'author', jsonb_build_object('id', a.created_by, 'name', 'Utilizator ' || left(a.created_by::text, 8), 'role', 'Echipa agenției')) as item
         from public.annotations a
         where a.tenant_id = v_tenant and a.brand_id = p_brand_id
         order by a.occurred_on desc, a.created_at desc, a.id
         limit v_limit)
        union all
        select s.effective_from, s.created_at, 'set-' || s.version, jsonb_build_object(
            'id', 'set-' || s.version, 'kind', 'competitor_set', 'date', s.effective_from, 'label', 'Set de competitori v' || s.version,
            'modules', jsonb_build_array('competition', 'overview'), 'author', null)
        from public.competitor_sets s
        where s.tenant_id = v_tenant and s.brand_id = p_brand_id
          and exists (select 1 from public.competitor_sets p
                      where p.tenant_id = s.tenant_id and p.brand_id = s.brand_id and p.effective_from < s.effective_from)
      ) x), '[]'::jsonb));
end;
$$;
comment on function public.brand_annotations(uuid) is
  'Adnotările de pe grafice (decizia BB): cele scrise de echipă (kind = note) și schimbările setului de competitori (kind = competitor_set, din competitor_sets). `modules` gol = toate graficele de evoluție.';
revoke all on function public.brand_annotations(uuid) from public, anon;
grant execute on function public.brand_annotations(uuid) to authenticated, service_role;
