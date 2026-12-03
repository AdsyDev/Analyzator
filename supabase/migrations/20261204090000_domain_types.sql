-- Etapa 5, punctul 1 (decizia AZ): tipul domeniilor citate în răspunsurile AI.
--
-- Macheta din decembrie 2026 cere blocul „Cine este citat în răspunsuri” (ponderea citărilor pe tipuri de surse) și, în
-- tabelul „Surse citate”, coloanele „Tip”, „Pondere” și „Variație”. Până acum un domeniu citat era doar „propriu” sau
-- „terță parte”. Migrația adaugă:
--   1. `public.domain_types`: clasificarea întreținută de agenție, pe brand;
--   2. două reguli pure în `metrics`: domeniul unui URL citat și tipul rezultat al unui domeniu;
--   3. `brand_ai_cited_sources` cu tip, pondere, variație și totalurile pe tipuri (semnătura primește `p_kind`);
--   4. `brand_ai_domain_types`: lista de clasificat, doar pentru echipa agenției.
-- Nu schimbă nicio permisiune existentă și nu atinge datele colectate.

-- 1. Clasificarea ------------------------------------------------------------------------------------------------------------

create table public.domain_types (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  brand_id   uuid not null,
  -- Domeniul, în forma dată de metrics.citation_domain: litere mici, fără schemă, cale sau „www.”.
  domain     text not null check (domain = lower(domain) and domain !~ '^www\.' and domain ~ '^[^[:space:]/?#@]{1,253}$'),
  type       text not null check (type in ('own', 'competitor', 'retailer', 'publication', 'forum', 'other')),
  created_by uuid not null references auth.users (id) on delete restrict,
  updated_by uuid references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, brand_id, domain),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict
);
comment on table public.domain_types is
  'Tipul unui domeniu citat în răspunsurile AI, hotărât de agenție pentru un brand (decizia AZ). Site-ul propriu și competitorii din set se recunosc automat; un domeniu fără rând aici și nerecunoscut automat rămâne neclasificat.';

create function private.domain_types_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;
revoke all on function private.domain_types_before_update() from public, anon, authenticated;
create trigger domain_types_before_update before update on public.domain_types
  for each row execute function private.domain_types_before_update();

alter table public.domain_types enable row level security;
revoke all on public.domain_types from public, anon, authenticated;
grant select on public.domain_types to authenticated;
grant insert (tenant_id, brand_id, domain, type, created_by) on public.domain_types to authenticated;
grant update (type) on public.domain_types to authenticated;
grant delete on public.domain_types to authenticated;
grant all on public.domain_types to service_role;

-- Citește oricine are acces la brand: tipul apare în „Surse citate”, pe care îl vede și clientul. Scriu rolurile care
-- întrețin și setul de competitori (administratorul agenției și strategistul).
create policy domain_types_select on public.domain_types for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy domain_types_insert on public.domain_types for insert to authenticated
  with check (private.has_brand_role(brand_id, array['agency_admin', 'strategist']::public.membership_role[]) and created_by = (select auth.uid()));
create policy domain_types_update on public.domain_types for update to authenticated
  using (private.has_brand_role(brand_id, array['agency_admin', 'strategist']::public.membership_role[]))
  with check (private.has_brand_role(brand_id, array['agency_admin', 'strategist']::public.membership_role[]));
create policy domain_types_delete on public.domain_types for delete to authenticated
  using (private.has_brand_role(brand_id, array['agency_admin', 'strategist']::public.membership_role[]));

-- 2. Regulile (funcții pure) ---------------------------------------------------------------------------------------------------

-- Domeniul unui URL citat: gazda, cu litere mici, fără „www.”. Un text care nu e URL nu are domeniu.
create function metrics.citation_domain(p_url text)
returns text language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(lower(substring(p_url from '^[A-Za-z][A-Za-z0-9+.-]*://([^/?#]+)')), '^www\.', ''), '');
$$;

-- Un domeniu ține de altul dacă e același sau un subdomeniu al lui („blog.exemplu.ro” ține de „exemplu.ro”).
create function metrics.domain_within(p_domain text, p_parent text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when p_domain is null or p_parent is null or p_parent = '' then false
    else p_domain = p_parent or right(p_domain, length(p_parent) + 1) = '.' || p_parent
  end;
$$;

-- Tipul unui domeniu citat și de unde vine. Ordinea: site-ul propriu (marcat de sursă la colectare), apoi clasificarea
-- agenției, apoi setul de competitori. Fără niciuna, domeniul e neclasificat: `type` rămâne NULL, nu devine „altele”.
create function metrics.domain_type(p_owned boolean, p_manual text, p_competitor boolean)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_owned, false) then jsonb_build_object('type', 'own', 'origin', 'source')
    when p_manual is not null then jsonb_build_object('type', p_manual, 'origin', 'manual')
    when coalesce(p_competitor, false) then jsonb_build_object('type', 'competitor', 'origin', 'competitor_set')
    else jsonb_build_object('type', null, 'origin', null)
  end;
$$;

revoke all on function metrics.citation_domain(text) from public, anon;
revoke all on function metrics.domain_within(text, text) from public, anon;
revoke all on function metrics.domain_type(boolean, text, boolean) from public, anon;
grant execute on function metrics.citation_domain(text) to authenticated, service_role;
grant execute on function metrics.domain_within(text, text) to authenticated, service_role;
grant execute on function metrics.domain_type(boolean, text, boolean) to authenticated, service_role;

-- 3. Surse citate, cu tip, pondere și variație ------------------------------------------------------------------------------------

-- Domeniile citate într-un interval, cu tipul lor. Folosită de cele două funcții de mai jos; INVOKER, citește prin RLS.
create function private.ai_cited_domains(p_brand_id uuid, p_tenant_id uuid, p_start date, p_end date, p_engine text, p_group text, p_set_on date)
returns table (domain text, type text, origin text, manual_type text, answers bigint, citations bigint, last_cited_on date)
language sql stable set search_path = '' as $$
  with cited as (
    select metrics.citation_domain(c.url) as domain, bool_or(c.is_own_domain) as owned,
           count(distinct (c.engine, c.keyword_id, c.crawl_at, c.device)) as answers, count(*) as citations, max(c.crawl_at) as last_cited_on
    from public.ai_citations c
    join private.ai_scope(p_brand_id, p_start, p_end, p_engine, p_group) s
      on s.engine = c.engine and s.keyword_id = c.keyword_id and s.crawl_at = c.crawl_at and s.device = c.device
    where c.tenant_id = p_tenant_id and c.brand_id = p_brand_id and s.status <> 'technical_error'
    group by 1
  ), rivals as (
    -- Domeniile setului de competitori în vigoare la data cerută.
    select regexp_replace(lower(m.domain), '^www\.', '') as domain
    from public.competitor_set_members m
    where m.tenant_id = p_tenant_id and m.brand_id = p_brand_id and m.domain is not null
      and m.competitor_set_id = (select cs.id from public.competitor_sets cs
                                 where cs.tenant_id = p_tenant_id and cs.brand_id = p_brand_id and cs.effective_from <= p_set_on
                                 order by cs.effective_from desc limit 1)
  )
  select c.domain, t.j ->> 'type', t.j ->> 'origin', dt.type, c.answers, c.citations, c.last_cited_on
  from cited c
  left join public.domain_types dt on dt.tenant_id = p_tenant_id and dt.brand_id = p_brand_id and dt.domain = c.domain
  cross join lateral (select metrics.domain_type(c.owned, dt.type, exists (select 1 from rivals r where metrics.domain_within(c.domain, r.domain))) as j) t
  where c.domain is not null;
$$;
revoke all on function private.ai_cited_domains(uuid, uuid, date, date, text, text, date) from public, anon;
grant execute on function private.ai_cited_domains(uuid, uuid, date, date, text, text, date) to authenticated, service_role;

drop function public.brand_ai_cited_sources(uuid, date, date, text, text);

create function public.brand_ai_cited_sources(p_brand_id uuid, p_start date, p_end date, p_engine text default null, p_group text default null, p_kind text default 'custom')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_cmp jsonb;
  v_valid bigint;
  v_prev_valid bigint;
  v_sources jsonb;
  v_types jsonb;
  v_domains bigint;
  v_citations bigint;
begin
  perform private.ai_check(p_brand_id, p_start, p_end, p_engine, p_group);
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then return jsonb_build_object('connected', false); end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_cmp := metrics.comparison_period(p_start, p_end, coalesce(p_kind, 'custom'));

  select count(*) filter (where s.status <> 'technical_error') into v_valid
  from private.ai_scope(p_brand_id, p_start, p_end, p_engine, p_group) s;
  select count(*) filter (where s.status <> 'technical_error') into v_prev_valid
  from private.ai_scope(p_brand_id, (v_cmp ->> 'start')::date, (v_cmp ->> 'end')::date, p_engine, p_group) s;

  with cur as (
    select * from private.ai_cited_domains(p_brand_id, v_tenant, p_start, p_end, p_engine, p_group, p_end)
  ), prev as (
    select d.domain, d.answers from private.ai_cited_domains(p_brand_id, v_tenant, (v_cmp ->> 'start')::date, (v_cmp ->> 'end')::date, p_engine, p_group, p_end) d
  ), top as (
    select c.*, metrics.ratio(c.answers, v_valid, 100) as share,
           -- Ponderea din perioada de comparație: un domeniu necitat atunci are zero măsurat, dacă perioada are răspunsuri valide.
           metrics.ratio(coalesce(p.answers, 0), v_prev_valid, 100) as prev_share
    from cur c left join prev p on p.domain = c.domain
    order by c.answers desc, c.domain limit 200
  ), kinds (type, ord) as (
    values ('retailer', 1), ('publication', 2), ('forum', 3), ('competitor', 4), ('own', 5), ('other', 6), ('unclassified', 7)
  ), totals as (
    select coalesce(c.type, 'unclassified') as type, count(*) as domains, sum(c.citations) as citations from cur c group by 1
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object(
        'domain', t.domain, 'type', t.type, 'type_origin', t.origin,
        -- `kind` și `brand_id` rămân pentru versiunea anterioară a interfeței.
        'kind', case when t.type = 'own' then 'owned' else 'third_party' end, 'brand_id', case when t.type = 'own' then p_brand_id end,
        'count', t.answers, 'share', round(t.share, 2),
        'delta_pp', round((metrics.change(t.share, t.prev_share, 'percent') ->> 'absolute_change')::numeric, 2))
        order by t.answers desc, t.domain), '[]'::jsonb) from top t),
    (select jsonb_agg(jsonb_build_object(
        'type', k.type, 'domains', coalesce(x.domains, 0), 'citations', coalesce(x.citations, 0),
        'share', round(metrics.ratio(coalesce(x.citations, 0), (select sum(y.citations) from totals y), 100), 2)) order by k.ord)
     from kinds k left join totals x on x.type = k.type),
    (select count(*) from cur),
    (select coalesce(sum(c.citations), 0) from cur c)
  into v_sources, v_types, v_domains, v_citations;

  return jsonb_build_object(
    'connected', true,
    'valid_answers', v_valid,
    'comparison', jsonb_build_object('start', v_cmp -> 'start', 'end', v_cmp -> 'end', 'valid_answers', v_prev_valid),
    'domains_total', v_domains,
    'citations_total', v_citations,
    'sources', v_sources,
    'types', v_types);
end;
$$;
comment on function public.brand_ai_cited_sources(uuid, date, date, text, text, text) is
  'Domeniile citate în răspunsurile AI valide din perioadă: tip (metrics.domain_type), număr de răspunsuri, pondere din răspunsurile valide și variația ei față de perioada de comparație, plus citările pe tipuri de surse. Cel mult 200 de domenii; totalurile pe tipuri le numără pe toate. SECURITY INVOKER; verifică has_brand_access (decizia AZ).';
revoke all on function public.brand_ai_cited_sources(uuid, date, date, text, text, text) from public, anon;
grant execute on function public.brand_ai_cited_sources(uuid, date, date, text, text, text) to authenticated, service_role;

-- 4. Lista de clasificat (doar echipa agenției) -----------------------------------------------------------------------------------

create function public.brand_ai_domain_types(p_brand_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_today date := (now() at time zone 'Europe/Bucharest')::date;
  v_out jsonb;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if not private.has_brand_role(p_brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]) then
    raise exception 'Clasificarea domeniilor este disponibilă doar echipei agenției' using errcode = '42501';
  end if;
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then return jsonb_build_object('connected', false); end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  with d as (
    -- Toate citările brandului, din toate colectările; competitorii, după setul în vigoare azi.
    select * from private.ai_cited_domains(p_brand_id, v_tenant, '-infinity'::date, 'infinity'::date, null, null, v_today)
  ), listed as (
    select * from d order by (d.type is null) desc, d.citations desc, d.domain limit 500
  )
  select jsonb_build_object(
    'connected', true,
    'can_edit', private.has_brand_role(p_brand_id, array['agency_admin', 'strategist']::public.membership_role[]),
    'domains_total', (select count(*) from d),
    'domains_unclassified', (select count(*) from d where d.type is null),
    'citations_total', (select coalesce(sum(d.citations), 0) from d),
    'citations_unclassified', (select coalesce(sum(d.citations), 0) from d where d.type is null),
    'domains', coalesce((select jsonb_agg(jsonb_build_object(
        'domain', l.domain, 'type', l.type, 'type_origin', l.origin, 'manual_type', l.manual_type,
        'citations', l.citations, 'answers', l.answers, 'last_cited_on', l.last_cited_on)
        order by (l.type is null) desc, l.citations desc, l.domain) from listed l), '[]'::jsonb))
  into v_out;
  return v_out;
end;
$$;
comment on function public.brand_ai_domain_types(uuid) is
  'Domeniile citate vreodată în răspunsurile AI ale brandului, cu tipul lor și de unde vine (sursă, clasificarea agenției, setul de competitori); cele neclasificate primele, cel mult 500. Doar rolurile de agenție; SECURITY INVOKER (decizia AZ).';
revoke all on function public.brand_ai_domain_types(uuid) from public, anon;
grant execute on function public.brand_ai_domain_types(uuid) to authenticated, service_role;
