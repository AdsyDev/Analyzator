-- Etapa 5, punctul 2 (decizia BA): termenii de brand, cota de căutare și împărțirea brand și generic.
--
-- Macheta din decembrie 2026 cere, în „Căutări și SEO”, blocurile „Cota de căutare” și „Căutări de brand și căutări
-- generice”, coloana „Tip” în „Ce caută oamenii”, iar în „Competiție”, locul și cota de voce în căutări. Toate cer o
-- listă de termeni de brand, pentru brand și pentru fiecare competitor. Migrația adaugă:
--   1. `public.brand_terms`: termenii, pe brand; întreținuți de agenție;
--   2. două reguli pure în `metrics`: forma comparabilă a unui text căutat și potrivirea unei interogări cu termenii;
--   3. cota de căutare: volumele lunare ale termenilor, din cuvintele urmărite deja colectate (`keywords`);
--   4. `brand_search_split`: clickurile din interogările de brand, din cele generice și cele nespecificate;
--   5. `brand_search_queries` cu `is_brand` pe fiecare interogare; `brand_competition_channels` cu canalul „Căutări”;
--   6. `brand_terms_status`: lista de întreținut, doar pentru echipa agenției.
-- Nu adaugă surse sau conectori, nu schimbă nicio permisiune existentă și nu atinge datele colectate.

-- 1. Regulile (funcții pure) ---------------------------------------------------------------------------------------------------

-- Forma comparabilă a unui text căutat: litere mici, fără diacriticele românești, cu punctuația și spațiile repetate
-- reduse la un spațiu. „Urinal-Akut  PREȚ” devine „urinal akut pret”. Un text gol nu are formă (NULL).
create function metrics.search_text(p_text text)
returns text language sql immutable set search_path = '' as $$
  select nullif(btrim(regexp_replace(
    translate(lower(p_text), 'ăâîșşțţĂÂÎȘŞȚŢ', 'aaissttaaisstt'), '[[:space:][:punct:]]+', ' ', 'g')), '');
$$;

-- O interogare e „de brand” dacă un termen apare în ea la început de cuvânt („urinal” se potrivește cu „urinal akut” și cu
-- „urinalul”, nu cu „antiurinal”). Fără termeni, răspunsul e NULL: nu se poate spune, deci nu se ghicește.
create function metrics.query_has_term(p_query text, p_terms text[])
returns boolean language sql immutable set search_path = '' as $$
  select case
    when p_terms is null or cardinality(p_terms) = 0 or metrics.search_text(p_query) is null then null
    else exists (
      select 1 from unnest(p_terms) t
      where metrics.search_text(t) is not null and strpos(' ' || metrics.search_text(p_query), ' ' || metrics.search_text(t)) > 0)
  end;
$$;

revoke all on function metrics.search_text(text) from public, anon;
revoke all on function metrics.query_has_term(text, text[]) from public, anon;
grant execute on function metrics.search_text(text) to authenticated, service_role;
grant execute on function metrics.query_has_term(text, text[]) to authenticated, service_role;

-- 2. Termenii de brand ---------------------------------------------------------------------------------------------------------

create table public.brand_terms (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null,
  brand_id   uuid not null,
  -- NULL = termen al brandului. Altfel numele competitorului din set, cu litere mici și fără spații la capete: numele e
  -- singurul lucru pe care un competitor îl are sigur în fiecare versiune a setului (domeniul e opțional).
  competitor text check (competitor = lower(btrim(competitor)) and length(competitor) between 1 and 200),
  -- Termenul, în forma dată de metrics.search_text.
  term       text not null check (term = metrics.search_text(term) and length(term) between 2 and 80),
  created_by uuid not null references auth.users (id) on delete restrict,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict
);
create unique index brand_terms_unique on public.brand_terms (tenant_id, brand_id, coalesce(competitor, ''), term);
comment on table public.brand_terms is
  'Termenii de brand ai brandului (competitor NULL) și ai competitorilor lui, întreținuți de agenție (decizia BA). Din ei se calculează cota de căutare și se deosebesc interogările de brand de cele generice.';

-- Termenul și numele competitorului se aduc la forma comparabilă înainte de verificări: regula stă aici, nu în interfață.
create function private.brand_terms_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.term := metrics.search_text(new.term);
  new.competitor := nullif(lower(btrim(new.competitor)), '');
  return new;
end;
$$;
revoke all on function private.brand_terms_before_insert() from public, anon, authenticated;
create trigger brand_terms_before_insert before insert on public.brand_terms
  for each row execute function private.brand_terms_before_insert();

alter table public.brand_terms enable row level security;
revoke all on public.brand_terms from public, anon, authenticated;
grant select on public.brand_terms to authenticated;
grant insert (tenant_id, brand_id, competitor, term, created_by) on public.brand_terms to authenticated;
grant delete on public.brand_terms to authenticated;
grant all on public.brand_terms to service_role;

-- Citește oricine are acces la brand (din termeni rezultă „Tip” în „Ce caută oamenii”, pe care îl vede și clientul). Scriu
-- rolurile care întrețin setul de competitori. Un termen nu se modifică: se șterge și se adaugă altul.
create policy brand_terms_select on public.brand_terms for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy brand_terms_insert on public.brand_terms for insert to authenticated
  with check (private.has_brand_role(brand_id, array['agency_admin', 'strategist']::public.membership_role[]) and created_by = (select auth.uid()));
create policy brand_terms_update on public.brand_terms for update to authenticated using (false);
create policy brand_terms_delete on public.brand_terms for delete to authenticated
  using (private.has_brand_role(brand_id, array['agency_admin', 'strategist']::public.membership_role[]));

-- 3. Cota de căutare -----------------------------------------------------------------------------------------------------------

-- Volumul de căutare al fiecărei entități (brandul, apoi competitorii setului dat): suma volumelor lunare ale termenilor
-- ei. Volumul unui termen e al cuvântului urmărit activ cu același text; urmărit în mai multe campanii, se ia cel mai mare
-- (e același cuvânt, nu căutări în plus). Un termen care nu e urmărit sau nu are volum nu contează drept zero: `volume`
-- rămâne NULL când niciun termen al entității nu are volum. SECURITY INVOKER: citește prin RLS-ul cititorului.
create function private.search_share(p_brand_id uuid, p_tenant_id uuid, p_set_id uuid)
returns table (entity_id text, kind text, name text, ord integer, terms integer, tracked integer, volume numeric, as_of date)
language sql stable security invoker set search_path = '' as $$
  with ent as (
    select b.id::text as entity_id, 'brand'::text as kind, b.name, 0 as ord, null::text as key
    from public.brands b where b.id = p_brand_id and b.tenant_id = p_tenant_id
    union all
    select m.id::text, 'competitor', m.name, (row_number() over (order by m.sort_order, m.name))::integer, lower(btrim(m.name))
    from public.competitor_set_members m
    where m.tenant_id = p_tenant_id and m.brand_id = p_brand_id and m.competitor_set_id = p_set_id
  ), vol as (
    select t.id, t.competitor, max(k.search_volume) as volume,
           max((k.collected_at at time zone 'Europe/Bucharest')::date) filter (where k.search_volume is not null) as as_of
    from public.brand_terms t
    left join public.keywords k
      on k.tenant_id = t.tenant_id and k.brand_id = t.brand_id and k.status = 'active' and metrics.search_text(k.keyword) = t.term
    where t.tenant_id = p_tenant_id and t.brand_id = p_brand_id
    group by t.id, t.competitor
  )
  select e.entity_id, e.kind, e.name, e.ord, count(v.id)::integer, count(v.volume)::integer, sum(v.volume), max(v.as_of)
  from ent e left join vol v on v.competitor is not distinct from e.key
  group by e.entity_id, e.kind, e.name, e.ord;
$$;
revoke all on function private.search_share(uuid, uuid, uuid) from public, anon;
grant execute on function private.search_share(uuid, uuid, uuid) to authenticated, service_role;

-- Canalul „Căutări”, în forma canalelor din `brand_competition_channels`: valoarea e volumul lunar, cota e volumul
-- entității din suma volumelor entităților care au volum. Fără termeni ai brandului, fără volum al lor ori fără niciun
-- competitor cu volum, canalul e `unavailable` (o cotă de 100 % dintr-un singur brand nu spune nimic). Un competitor fără
-- volum rămâne pe dinafară (`included: false`) și canalul e `partial`: nu primește cotă zero.
create function private.search_share_channel(p_brand_id uuid, p_tenant_id uuid, p_set_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_rows    jsonb;
  v_own     record;
  v_with    integer;
  v_total   numeric;
  v_asof    date;
  v_missing text[];
  v_reason  text;
begin
  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb) into v_rows from private.search_share(p_brand_id, p_tenant_id, p_set_id) s;
  select r.terms, r.volume into v_own
  from jsonb_to_recordset(v_rows) as r (entity_id text, kind text, terms integer, volume numeric) where r.kind = 'brand';
  select count(*) filter (where r.kind = 'competitor' and r.volume is not null), sum(r.volume), max(r.as_of),
         array_agg(r.name order by r.ord) filter (where r.kind = 'competitor' and r.volume is null)
    into v_with, v_total, v_asof, v_missing
  from jsonb_to_recordset(v_rows) as r (kind text, name text, ord integer, volume numeric, as_of date);

  v_reason := case
    when coalesce(v_own.terms, 0) = 0 then 'Brandul nu are încă termeni de brand configurați.'
    when v_own.volume is null then 'Termenii de brand nu au volum de căutare: trebuie să fie printre cuvintele urmărite în căutări.'
    when v_with = 0 then 'Niciun competitor din set nu are termeni de brand cu volum de căutare.'
    when coalesce(v_total, 0) = 0 then 'Termenii de brand urmăriți au volum de căutare zero.'
  end;
  if v_reason is not null then
    return jsonb_build_object('key', 'search', 'data_as_of', null, 'total', null, 'min_sample', null, 'status', 'unavailable', 'reason', v_reason,
      'cells', (select jsonb_object_agg(r.entity_id, jsonb_build_object('value', null, 'share_pct', null, 'included', false, 'reason', null))
                from jsonb_to_recordset(v_rows) as r (entity_id text)),
      'rank', null);
  end if;

  return jsonb_build_object('key', 'search', 'data_as_of', v_asof, 'total', v_total, 'min_sample', null,
    'status', case when v_missing is null then 'ok' else 'partial' end,
    'reason', case when v_missing is not null then
      'Fără volum de căutare pentru ' || array_to_string(v_missing, ', ') || '. Cota e calculată între brandurile cu volum.' end,
    'cells', (select jsonb_object_agg(r.entity_id, jsonb_build_object(
        'value', r.volume, 'share_pct', metrics.ratio(r.volume, v_total, 100), 'included', r.volume is not null,
        'reason', case when r.volume is not null then null
                       when r.terms = 0 then 'Competitorul nu are termeni de brand configurați.'
                       else 'Termenii de brand ai competitorului nu au volum de căutare.' end))
      from jsonb_to_recordset(v_rows) as r (entity_id text, terms integer, volume numeric)),
    'rank', jsonb_build_object(
      'position', 1 + (select count(*) from jsonb_to_recordset(v_rows) as r (volume numeric) where r.volume > v_own.volume),
      'of', (select count(*) from jsonb_to_recordset(v_rows) as r (volume numeric) where r.volume is not null)));
end;
$$;
revoke all on function private.search_share_channel(uuid, uuid, uuid) from public, anon;
grant execute on function private.search_share_channel(uuid, uuid, uuid) to authenticated, service_role;

-- Blocul „Cota de căutare” din „Căutări și SEO”. Setul de competitori e cel în vigoare la `p_on` (sfârșitul perioadei
-- alese); volumele sunt cele de la ultima colectare a cuvintelor urmărite, deci blocul nu are perioadă de comparație.
create function public.brand_share_of_search(p_brand_id uuid, p_on date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_set    record;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'Dată invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  select cs.id, cs.version into v_set from public.competitor_sets cs
  where cs.tenant_id = v_tenant and cs.brand_id = p_brand_id and cs.effective_from <= p_on
  order by cs.effective_from desc limit 1;
  if v_set.id is null then
    return jsonb_build_object('connected', true, 'has_set', false);
  end if;
  return jsonb_build_object('connected', true, 'has_set', true, 'set_version', v_set.version,
    'entities', (select jsonb_agg(jsonb_build_object('id', s.entity_id, 'name', s.name, 'kind', s.kind) order by s.ord)
                 from private.search_share(p_brand_id, v_tenant, v_set.id) s),
    'channel', private.search_share_channel(p_brand_id, v_tenant, v_set.id));
end;
$$;
comment on function public.brand_share_of_search(uuid, date) is
  'Cota de căutare a brandului și a competitorilor din setul în vigoare: volumul lunar al termenilor de brand ai fiecăruia, din suma volumelor celor care au volum.';
revoke all on function public.brand_share_of_search(uuid, date) from public, anon;
grant execute on function public.brand_share_of_search(uuid, date) to authenticated, service_role;

-- 4. Căutări de brand și căutări generice -----------------------------------------------------------------------------------------
-- Clickurile interogărilor care conțin un termen al brandului față de restul interogărilor raportate. Totalul vine din
-- `search_daily` (aceleași rânduri ca indicatorul `gsc_clicks`), care include și interogările pe care Google nu le raportează:
-- diferența e „nespecificat” și nu se redistribuie. Dacă interogările raportate adună mai mult decât totalul (surse citite la
-- momente diferite), nespecificatul e zero și ponderile se raportează la suma interogărilor.
create function public.brand_search_split(p_brand_id uuid, p_start date, p_end date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant  uuid;
  v_terms   text[];
  v_total   numeric;
  v_brand   numeric;
  v_generic numeric;
  v_bq      integer;
  v_gq      integer;
  v_base    numeric;
  v_rest    numeric;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'gsc') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  select array_agg(t.term) into v_terms from public.brand_terms t
  where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.competitor is null;
  if v_terms is null then
    return jsonb_build_object('connected', true, 'configured', false);
  end if;

  select sum(s.clicks) into v_total from public.search_daily s
  where s.tenant_id = v_tenant and s.brand_id = p_brand_id and s.date between p_start and p_end and s.window_days = 1;
  -- O interogare fără clickuri raportate (NULL) nu contează drept zero; fără nicio interogare în perioadă, sumele rămân NULL.
  select sum(q.clicks) filter (where q.is_brand), sum(q.clicks) filter (where not q.is_brand),
         (count(*) filter (where q.is_brand))::integer, (count(*) filter (where not q.is_brand))::integer
    into v_brand, v_generic, v_bq, v_gq
  from (
    select metrics.query_has_term(s.query, v_terms) as is_brand, sum(s.clicks) as clicks
    from public.search_queries s
    where s.tenant_id = v_tenant and s.brand_id = p_brand_id and s.date between p_start and p_end
    group by s.query_md5, s.query
  ) q;
  if v_bq + v_gq > 0 then
    v_brand := coalesce(v_brand, 0);
    v_generic := coalesce(v_generic, 0);
  end if;
  v_base := greatest(v_total, v_brand + v_generic);
  v_rest := case when v_total is null or v_brand is null then null else greatest(v_total - v_brand - v_generic, 0) end;

  return jsonb_build_object('connected', true, 'configured', true, 'terms', cardinality(v_terms),
    'total_clicks', v_total,
    'brand', jsonb_build_object('clicks', v_brand, 'queries', v_bq, 'share', round(metrics.ratio(v_brand, v_base, 100), 2)),
    'generic', jsonb_build_object('clicks', v_generic, 'queries', v_gq, 'share', round(metrics.ratio(v_generic, v_base, 100), 2)),
    'unspecified', jsonb_build_object('clicks', v_rest, 'share', round(metrics.ratio(v_rest, v_base, 100), 2)));
end;
$$;
comment on function public.brand_search_split(uuid, date, date) is
  'Clickurile din căutări ale brandului, pe perioadă: din interogările care conțin un termen de brand, din celelalte interogări și cele pe care Google nu le raportează pe interogare.';
revoke all on function public.brand_search_split(uuid, date, date) from public, anon;
grant execute on function public.brand_search_split(uuid, date, date) to authenticated, service_role;

-- 5. „Ce caută oamenii” cu tipul interogării; „Competiție” cu canalul „Căutări” -------------------------------------------------
-- `brand_search_queries` primește `terms_configured` și, pe fiecare interogare, `is_brand` (NULL cât timp brandul nu are
-- termeni). Restul funcției e neschimbat.
create or replace function public.brand_search_queries(p_brand_id uuid, p_start date, p_end date, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_terms  text[];
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'Limită invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'gsc') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  select array_agg(t.term) into v_terms from public.brand_terms t
  where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.competitor is null;

  return jsonb_build_object(
    'connected', true,
    'terms_configured', v_terms is not null,
    'total_queries', (
      select count(distinct s.query_md5)
      from public.search_queries s
      where s.tenant_id = v_tenant and s.brand_id = p_brand_id and s.date between p_start and p_end
    ),
    'queries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'query', q.query, 'is_brand', metrics.query_has_term(q.query, v_terms), 'clicks', q.clicks, 'impressions', q.impressions,
        'ctr', metrics.ratio(q.clicks, q.impressions, 100),
        'position', metrics.ratio(q.weighted, q.weight_sum))
        order by q.clicks desc nulls last, q.impressions desc nulls last, q.query)
      from (
        select s.query, sum(s.clicks) as clicks, sum(s.impressions) as impressions,
               sum(s.position * s.impressions) filter (where s.position is not null) as weighted,
               sum(s.impressions) filter (where s.position is not null) as weight_sum
        from public.search_queries s
        where s.tenant_id = v_tenant and s.brand_id = p_brand_id and s.date between p_start and p_end
        group by s.query_md5, s.query
        order by sum(s.clicks) desc nulls last, sum(s.impressions) desc nulls last, s.query
        limit p_limit
      ) q
    ), '[]'::jsonb));
end;
$$;

-- `brand_competition_channels`: canalul `search` nu mai e mereu `unavailable`; restul funcției e neschimbat.
create or replace function public.brand_competition_channels(p_brand_id uuid, p_start date, p_end date)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_brand    record;
  v_set      record;
  v_first    date;
  v_entities jsonb;
  v_ids      text[];
  m          record;
  e          text;
  -- AI
  v_ai_connected boolean;
  v_ai_rows   jsonb;
  v_ai_values jsonb := '{}'::jsonb;
  v_ai_cells  jsonb := '{}'::jsonb;
  v_ai_total  numeric;
  v_ai_asof   date;
  v_ai_missing integer := 0;
  v_ai_min    integer;
  v_trend     jsonb;
  -- Conversații și social
  v_matrix    jsonb;
  v_count     jsonb;
  v_sov       jsonb;
  v_ipp       jsonb;
  v_cv_cells  jsonb := '{}'::jsonb;
  v_cv_ok     boolean;
  v_cs        jsonb;
  v_c         jsonb;
  v_so_values jsonb := '{}'::jsonb;
  v_so_reasons jsonb := '{}'::jsonb;
  v_so_cells  jsonb := '{}'::jsonb;
  v_so_total  numeric;
  v_so_n      integer;
  v_own_posts numeric;
  v_own_eng   numeric;
  v_has_social boolean;
  v_n         numeric;
  -- Căutări
  v_search    jsonb;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  select b.id, b.name, b.tenant_id into v_brand from public.brands b where b.id = p_brand_id;
  select cs.id, cs.version, cs.effective_from into v_set from public.competitor_sets cs
  where cs.tenant_id = v_brand.tenant_id and cs.brand_id = p_brand_id and cs.effective_from <= p_end
  order by cs.effective_from desc limit 1;
  if v_set.id is null then
    return jsonb_build_object('has_set', false);
  end if;
  select min(cs.effective_from) into v_first from public.competitor_sets cs
  where cs.tenant_id = v_brand.tenant_id and cs.brand_id = p_brand_id;

  -- Entitățile, în ordinea din matrice. „În set din”: începutul celui mai lung șir neîntrerupt de versiuni, până la cea
  -- în vigoare, în care apare un competitor cu același nume. Brandul: prima versiune a setului.
  select jsonb_build_array(jsonb_build_object('id', v_brand.id, 'name', v_brand.name, 'kind', 'brand', 'label', v_brand.name, 'domain', null, 'since', v_first))
         || coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'kind', 'competitor', 'label', 'C' || x.rn, 'domain', x.domain, 'since', x.since) order by x.rn), '[]'::jsonb)
    into v_entities
  from (
    select mm.id, mm.name, mm.domain, row_number() over (order by mm.sort_order, mm.name) as rn,
           (select min(h.effective_from) from public.competitor_sets h
            where h.tenant_id = v_brand.tenant_id and h.brand_id = p_brand_id and h.effective_from <= v_set.effective_from
              and h.effective_from > coalesce((
                select max(g.effective_from) from public.competitor_sets g
                where g.tenant_id = v_brand.tenant_id and g.brand_id = p_brand_id and g.effective_from < v_set.effective_from
                  and not exists (select 1 from public.competitor_set_members o
                                  where o.competitor_set_id = g.id and lower(btrim(o.name)) = lower(btrim(mm.name)))), '-infinity'::date)) as since
    from public.competitor_set_members mm
    where mm.tenant_id = v_brand.tenant_id and mm.brand_id = p_brand_id and mm.competitor_set_id = v_set.id
  ) x;
  select array_agg(x ->> 'id' order by ord) into v_ids from jsonb_array_elements(v_entities) with ordinality as t (x, ord);

  -- Căutări: cota de căutare din termenii de brand (decizia BA). Aceeași regulă ca în blocul din „Căutări și SEO”.
  v_search := private.search_share_channel(p_brand_id, v_brand.tenant_id, v_set.id);

  -- AI -------------------------------------------------------------------------------------------------------------------
  v_ai_connected := private.brand_source_connected(p_brand_id, 'seomonitor');
  select d.min_sample into v_ai_min from public.metric_definitions_current d where d.metric_key = 'ai_sov';
  -- Aparițiile pe entitate și pe zi de colectare: un rând {entity, crawl_at, n}.
  select coalesce(jsonb_agg(jsonb_build_object('entity', q.id, 'crawl_at', q.crawl_at, 'n', q.n)), '[]'::jsonb) into v_ai_rows
  from (
    select ent.id, o.crawl_at, count(distinct (o.engine, o.keyword_id, o.device)) as n
    from public.ai_brand_observations o
    join (select x ->> 'id' as id, x ->> 'kind' as kind, x ->> 'domain' as domain from jsonb_array_elements(v_entities) x) ent
      on (ent.kind = 'brand' and o.is_own_brand) or (ent.kind = 'competitor' and ent.domain is not null and o.observed_domain = ent.domain and not o.is_own_brand)
    where o.tenant_id = v_brand.tenant_id and o.brand_id = p_brand_id and o.crawl_at between p_start and p_end
      and o.status <> 'technical_error' and o.engine <> 'google_ai_overview' and o.present
    group by ent.id, o.crawl_at
  ) q;
  select max(o.crawl_at) into v_ai_asof
  from public.ai_brand_observations o
  where o.tenant_id = v_brand.tenant_id and o.brand_id = p_brand_id and o.crawl_at between p_start and p_end
    and o.status <> 'technical_error' and o.engine <> 'google_ai_overview';
  select sum(a.n) into v_ai_total from jsonb_to_recordset(v_ai_rows) as a (entity text, crawl_at date, n numeric);
  for m in select x ->> 'id' as id, x ->> 'kind' as kind, x ->> 'domain' as domain from jsonb_array_elements(v_entities) x loop
    if m.kind = 'competitor' and m.domain is null then
      v_ai_missing := v_ai_missing + 1;
      v_ai_cells := v_ai_cells || jsonb_build_object(m.id, jsonb_build_object('value', null, 'share_pct', null, 'included', false,
        'reason', 'Competitorul nu are domeniu în setul de competitori.'));
    else
      select coalesce(sum(a.n), 0) into v_n from jsonb_to_recordset(v_ai_rows) as a (entity text, crawl_at date, n numeric) where a.entity = m.id;
      v_ai_values := v_ai_values || jsonb_build_object(m.id, v_n);
      v_ai_cells := v_ai_cells || jsonb_build_object(m.id, jsonb_build_object(
        'value', case when v_ai_asof is not null then v_n end,
        'share_pct', case when v_ai_asof is not null then metrics.ratio(v_n, v_ai_total, 100) end,
        'included', v_ai_asof is not null and coalesce(v_ai_total, 0) > 0, 'reason', null));
    end if;
  end loop;

  -- Evoluția: aceeași regulă, pe fiecare zi de colectare. Fără nicio apariție în ziua respectivă, cota e null (nu 0).
  select jsonb_build_object(
    'collections', coalesce((select jsonb_agg(d.crawl_at order by d.crawl_at) from (
        select distinct o.crawl_at from public.ai_brand_observations o
        where o.tenant_id = v_brand.tenant_id and o.brand_id = p_brand_id and o.crawl_at between p_start and p_end
          and o.status <> 'technical_error' and o.engine <> 'google_ai_overview') d), '[]'::jsonb),
    'series', coalesce((
      select jsonb_agg(jsonb_build_object('entity_id', s.id, 'values', s.vals) order by s.ord)
      from (
        select t.id, t.ord, coalesce((
          select jsonb_agg(metrics.ratio(coalesce(a.n, 0), tot.n, 100) order by d.crawl_at)
          from (select distinct o.crawl_at from public.ai_brand_observations o
                where o.tenant_id = v_brand.tenant_id and o.brand_id = p_brand_id and o.crawl_at between p_start and p_end
                  and o.status <> 'technical_error' and o.engine <> 'google_ai_overview') d
          left join jsonb_to_recordset(v_ai_rows) as a (entity text, crawl_at date, n numeric) on a.entity = t.id and a.crawl_at = d.crawl_at
          left join (select z.crawl_at, sum(z.n) as n from jsonb_to_recordset(v_ai_rows) as z (entity text, crawl_at date, n numeric) group by z.crawl_at) tot on tot.crawl_at = d.crawl_at), '[]'::jsonb) as vals
        from unnest(v_ids) with ordinality as t (id, ord)
        where v_ai_values ? t.id
      ) s), '[]'::jsonb))
    into v_trend;

  -- Conversații: valorile și cota din matrice, neschimbate ----------------------------------------------------------------------
  v_matrix := public.brand_competition(p_brand_id, p_start, p_end, 'custom');
  select r -> 'cells' into v_count from jsonb_array_elements(v_matrix -> 'groups') g, jsonb_array_elements(g -> 'rows') r where r ->> 'key' = 'mentions_count';
  select r -> 'cells' into v_sov from jsonb_array_elements(v_matrix -> 'groups') g, jsonb_array_elements(g -> 'rows') r where r ->> 'key' = 'mentions_sov';
  select r -> 'cells' into v_ipp from jsonb_array_elements(v_matrix -> 'groups') g, jsonb_array_elements(g -> 'rows') r where r ->> 'key' = 'social_interactions_per_post';
  v_cv_ok := jsonb_typeof(v_sov -> p_brand_id::text -> 'value') = 'number';
  foreach e in array v_ids loop
    v_cv_cells := v_cv_cells || jsonb_build_object(e, jsonb_build_object(
      'value', case when v_cv_ok then v_count -> e -> 'value' end,
      'share_pct', case when v_cv_ok then v_sov -> e -> 'value' end,
      'included', v_cv_ok, 'reason', case when not v_cv_ok then v_count -> e ->> 'reason' end));
  end loop;

  -- Social: interacțiunile postărilor din perioadă --------------------------------------------------------------------------
  v_has_social := exists (select 1 from public.competitor_trackers t
                          where t.tenant_id = v_brand.tenant_id and t.brand_id = p_brand_id and t.source = 'planable_competitors');
  v_cs := private.competitor_social(p_brand_id, v_set.id, p_start, p_end);
  select sum(d.posts), sum(d.engagement) into v_own_posts, v_own_eng from public.competitor_social_daily d
  where d.tenant_id = v_brand.tenant_id and d.brand_id = p_brand_id and d.is_own and d.date between p_start and p_end;
  if v_has_social and v_own_eng is not null then
    v_so_values := jsonb_build_object(p_brand_id::text, v_own_eng);
  else
    v_so_reasons := jsonb_build_object(p_brand_id::text, case
      when not v_has_social then 'Comparația cu profilurile publice ale competitorilor nu a fost încă colectată.'
      else 'Pagina proprie nu are interacțiuni în comparația din perioadă.' end);
  end if;
  for m in select x ->> 'id' as id from jsonb_array_elements(v_entities) x where x ->> 'kind' = 'competitor' loop
    v_c := v_cs -> m.id;
    if v_c ->> 'status' = 'ok' and jsonb_typeof(v_c -> 'engagement') = 'number' then
      v_so_values := v_so_values || jsonb_build_object(m.id, v_c -> 'engagement');
    else
      v_so_reasons := v_so_reasons || jsonb_build_object(m.id, coalesce(v_c ->> 'reason', 'Profilurile competitorului nu au interacțiuni raportate în perioadă.'));
    end if;
  end loop;
  select sum(v.value::numeric), count(*) into v_so_total, v_so_n from jsonb_each_text(v_so_values) v;
  foreach e in array v_ids loop
    v_so_cells := v_so_cells || jsonb_build_object(e, case
      when v_so_values ? e and v_so_values ? p_brand_id::text and v_so_n >= 2 then jsonb_build_object(
        'value', v_so_values -> e, 'share_pct', metrics.ratio((v_so_values ->> e)::numeric, v_so_total, 100),
        'included', coalesce(v_so_total, 0) > 0, 'reason', null)
      else jsonb_build_object('value', null, 'share_pct', null, 'included', false, 'reason', v_so_reasons ->> e) end);
  end loop;

  return jsonb_build_object(
    'has_set', true, 'set_version', v_set.version, 'effective_from', v_set.effective_from,
    'set_changed_in_period', v_set.effective_from > p_start,
    'entities', (select jsonb_agg(x - 'domain' order by ord) from jsonb_array_elements(v_entities) with ordinality as t (x, ord)),
    'channels', jsonb_build_array(
      jsonb_build_object('key', 'ai', 'data_as_of', v_ai_asof, 'total', v_ai_total, 'min_sample', v_ai_min,
        'status', case
          when not v_ai_connected or v_ai_asof is null or coalesce(v_ai_total, 0) = 0 then 'unavailable'
          when v_ai_missing > 0 or v_ai_total < v_ai_min then 'partial' else 'ok' end,
        'reason', case
          when not v_ai_connected then 'Răspunsurile AI nu sunt colectate pentru acest brand.'
          when v_ai_asof is null then 'Nicio colectare de răspunsuri AI în perioada aleasă.'
          when coalesce(v_ai_total, 0) = 0 then 'Nicio apariție a brandului sau a competitorilor în răspunsurile din perioadă.'
          when v_ai_total < v_ai_min then 'Eșantion mic: sub ' || v_ai_min || ' de apariții în perioadă.'
          when v_ai_missing > 0 then 'Un competitor fără domeniu în set nu poate fi căutat în răspunsuri.' end,
        'cells', v_ai_cells,
        'rank', case when coalesce(v_ai_total, 0) > 0 and v_ai_connected then jsonb_build_object(
          'position', 1 + (select count(*) from jsonb_each_text(v_ai_values) v where v.value::numeric > (v_ai_values ->> p_brand_id::text)::numeric),
          'of', (select count(*) from jsonb_each_text(v_ai_values))) end),
      v_search,
      jsonb_build_object('key', 'conversations', 'data_as_of', null, 'total', null, 'min_sample', null,
        'status', case when not v_cv_ok then 'unavailable' when v_sov -> p_brand_id::text ->> 'status' = 'ok' then 'ok' else 'partial' end,
        'reason', v_sov -> p_brand_id::text ->> 'reason',
        'cells', v_cv_cells,
        'rank', case when v_cv_ok then jsonb_build_object(
          'position', 1 + (select count(*) from jsonb_each(v_count) c where (c.value ->> 'value')::numeric > (v_count -> p_brand_id::text ->> 'value')::numeric),
          'of', cardinality(v_ids)) end),
      jsonb_build_object('key', 'social', 'data_as_of', null, 'total', v_so_total, 'min_sample', null,
        'status', case
          when not (v_so_values ? p_brand_id::text) or v_so_n < 2 or coalesce(v_so_total, 0) = 0 then 'unavailable'
          when v_so_n < cardinality(v_ids) then 'partial' else 'ok' end,
        'reason', case
          when not (v_so_values ? p_brand_id::text) then v_so_reasons ->> p_brand_id::text
          when v_so_n < 2 then 'Niciun competitor nu are profilurile colectate pe toată perioada.'
          when coalesce(v_so_total, 0) = 0 then 'Nicio interacțiune în perioadă pentru brand și competitori.'
          when v_so_n < cardinality(v_ids) then 'Intră doar entitățile cu profilurile colectate pe toată perioada.' end,
        'cells', v_so_cells,
        -- Locul după interacțiunile pe postare, din rândul matricei: doar entitățile cu o valoare.
        'rank', case when jsonb_typeof(v_ipp -> p_brand_id::text -> 'value') = 'number' then jsonb_build_object(
          'position', 1 + (select count(*) from jsonb_each(v_ipp) c
                           where jsonb_typeof(c.value -> 'value') = 'number' and (c.value ->> 'value')::numeric > (v_ipp -> p_brand_id::text ->> 'value')::numeric),
          'of', (select count(*) from jsonb_each(v_ipp) c where jsonb_typeof(c.value -> 'value') = 'number')) end)),
    'ai_trend', v_trend);
end;
$$;

-- 6. Lista de întreținut -------------------------------------------------------------------------------------------------------
-- Termenii brandului și ai competitorilor din setul în vigoare azi, cu volumul fiecăruia, plus termenii rămași de la un
-- competitor care nu mai e în set (`in_set: false`), ca să poată fi șterși. Doar pentru echipa agenției.
create function public.brand_terms_status(p_brand_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_name   text;
  v_today  date := (now() at time zone 'Europe/Bucharest')::date;
  v_set    uuid;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if not private.has_brand_role(p_brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]) then
    raise exception 'Termenii de brand sunt disponibili doar echipei agenției' using errcode = '42501';
  end if;
  select b.tenant_id, b.name into v_tenant, v_name from public.brands b where b.id = p_brand_id;
  select cs.id into v_set from public.competitor_sets cs
  where cs.tenant_id = v_tenant and cs.brand_id = p_brand_id and cs.effective_from <= v_today
  order by cs.effective_from desc limit 1;

  return jsonb_build_object(
    'can_edit', private.has_brand_role(p_brand_id, array['agency_admin', 'strategist']::public.membership_role[]),
    'tracking_connected', private.brand_source_connected(p_brand_id, 'seomonitor'),
    'has_set', v_set is not null,
    'entities', (
      with ent as (
        select 0 as ord, null::text as key, v_name as name, 'brand'::text as kind, true as in_set
        union all
        select (row_number() over (order by m.sort_order, m.name))::integer, lower(btrim(m.name)), m.name, 'competitor', true
        from public.competitor_set_members m
        where m.tenant_id = v_tenant and m.brand_id = p_brand_id and m.competitor_set_id = v_set
        union all
        select 1000 + (row_number() over (order by o.competitor))::integer, o.competitor, o.competitor, 'competitor', false
        from (select distinct t.competitor from public.brand_terms t
              where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.competitor is not null
                and not exists (select 1 from public.competitor_set_members m
                                where m.tenant_id = v_tenant and m.brand_id = p_brand_id and m.competitor_set_id = v_set
                                  and lower(btrim(m.name)) = t.competitor)) o
      )
      select jsonb_agg(jsonb_build_object('key', e.key, 'name', e.name, 'kind', e.kind, 'in_set', e.in_set,
        'terms', coalesce((
          select jsonb_agg(jsonb_build_object('id', x.id, 'term', x.term, 'tracked', x.tracked, 'volume', x.volume) order by x.term)
          from (
            select t.id, t.term, count(k.id) > 0 as tracked, max(k.search_volume) as volume
            from public.brand_terms t
            left join public.keywords k
              on k.tenant_id = t.tenant_id and k.brand_id = t.brand_id and k.status = 'active' and metrics.search_text(k.keyword) = t.term
            where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.competitor is not distinct from e.key
            group by t.id, t.term
          ) x), '[]'::jsonb)) order by e.ord)
      from ent e));
end;
$$;
comment on function public.brand_terms_status(uuid) is
  'Termenii de brand ai brandului și ai competitorilor din setul în vigoare, cu volumul de căutare al fiecăruia. Doar pentru echipa agenției.';
revoke all on function public.brand_terms_status(uuid) from public, anon;
grant execute on function public.brand_terms_status(uuid) to authenticated, service_role;
