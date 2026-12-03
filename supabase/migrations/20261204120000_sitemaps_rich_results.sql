-- Etapa 5, punctul 6 din planul machetei (decizia BC): sitemapurile și datele structurate din Search Console.
--
--   1. `index_inspections`: rezultatele îmbogățite (`richResultsResult`) ale fiecărei inspecții;
--   2. `sitemap_checks`: lista de sitemapuri a proprietății, o citire pe zi și brand, scrisă doar de worker;
--   3. `metrics.sitemap_state`: starea unui sitemap, din câmpurile raportate de sursă;
--   4. `brand_index_status`: aceleași câmpuri ca până acum, plus `structured_data`, `sitemaps` și patru câmpuri pe URL.
-- Nu schimbă nicio permisiune existentă.

-- 1. Rezultatele îmbogățite ale unei inspecții ---------------------------------------------------------------------------

alter table public.index_inspections
  -- Inspecția a citit și rezultatele îmbogățite? Rândurile dinaintea acestei migrații rămân `false`: pentru ele nu știm.
  add column rich_results_checked boolean not null default false,
  -- `richResultsResult.verdict`, neschimbat. NULL = absent din răspuns (sursa nu a detectat date structurate).
  add column rich_results_verdict text check (length(rich_results_verdict) <= 64),
  -- Tipurile detectate (`detectedItems[].richResultType`), fără dubluri, în ordine alfabetică.
  add column rich_results_types   text[] not null default '{}'
    check (cardinality(rich_results_types) <= 30 and array_position(rich_results_types, null) is null);
alter table public.index_inspections
  add constraint index_inspections_rich_results_check
  check (rich_results_checked or (rich_results_verdict is null and rich_results_types = '{}'));
comment on column public.index_inspections.rich_results_checked is
  'true = inspecția a citit richResultsResult. false = inspecție mai veche: lipsa tipurilor nu înseamnă „fără date structurate”.';

-- 2. Lista de sitemapuri ---------------------------------------------------------------------------------------------------

create table public.sitemap_checks (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null,
  brand_id       uuid not null,
  -- Ziua citirii, în Europe/Bucharest. O citire pe zi și brand; istoricul se păstrează.
  checked_on     date not null,
  -- Răspunsul `sitemaps.list`, normalizat de worker: câte un obiect pe sitemap, cu `path`, `is_index`, `is_pending`,
  -- `type`, `last_submitted`, `last_downloaded`, `errors`, `warnings`, `urls_submitted`. Câmpul absent din răspuns
  -- rămâne `null`. Lista goală = proprietatea nu are niciun sitemap trimis (o constatare, nu o lipsă de date).
  sitemaps       jsonb not null check (jsonb_typeof(sitemaps) = 'array' and jsonb_array_length(sitemaps) <= 200),

  source_id      uuid not null,
  sync_run_id    uuid references public.sync_runs (id) on delete set null,
  collected_at   timestamptz not null,
  payload_hash   text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  schema_version text not null,
  updated_at     timestamptz not null default now(),

  unique (tenant_id, brand_id, checked_on),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict,
  foreign key (tenant_id, source_id) references public.source_connections (tenant_id, id) on delete restrict
);
comment on table public.sitemap_checks is
  'Search Console sitemaps.list pe brand și zi (decizia BC). Scris doar de worker. Lista goală înseamnă că proprietatea nu are niciun sitemap trimis.';
create trigger sitemap_checks_updated_at before update on public.sitemap_checks
  for each row execute function private.set_updated_at();

alter table public.sitemap_checks enable row level security;
revoke all on public.sitemap_checks from public, anon, authenticated;
grant select on public.sitemap_checks to authenticated;
grant all on public.sitemap_checks to service_role;

create policy sitemap_checks_select on public.sitemap_checks for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy sitemap_checks_insert on public.sitemap_checks for insert to authenticated
  with check (false);
create policy sitemap_checks_update on public.sitemap_checks for update to authenticated
  using (false);
create policy sitemap_checks_delete on public.sitemap_checks for delete to authenticated
  using (false);

-- 3. Starea unui sitemap ---------------------------------------------------------------------------------------------------

-- `pending` = trimis, încă neprocesat; `not_read` = sursa nu raportează nicio citire; `errors` = citit, cu cel puțin o
-- eroare; `warnings` = citit, fără erori, cu avertismente; `ok` = citit, fără erori și fără avertismente raportate.
-- Erorile și avertismentele absente din răspuns nu se socotesc zero: un sitemap citit fără niciunul dintre numere e `read`.
create function metrics.sitemap_state(p_is_pending boolean, p_last_downloaded timestamptz, p_errors numeric, p_warnings numeric)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_is_pending then 'pending'
    when p_last_downloaded is null then 'not_read'
    when p_errors > 0 then 'errors'
    when p_warnings > 0 then 'warnings'
    when p_errors is null or p_warnings is null then 'read'
    else 'ok'
  end;
$$;

-- Un câmp JSON ca număr întreg nenegativ sau ca moment; orice altă formă e NULL, nu o eroare și nu zero.
create function metrics.json_count(p_value jsonb)
returns numeric language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'number' and (p_value #>> '{}')::numeric >= 0 and (p_value #>> '{}')::numeric = trunc((p_value #>> '{}')::numeric)
              then (p_value #>> '{}')::numeric end;
$$;
create function metrics.json_time(p_value jsonb)
returns timestamptz language sql stable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'string' and (p_value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$'
              then (p_value #>> '{}')::timestamptz end;
$$;

-- 4. Starea indexării, cu sitemapurile și datele structurate ------------------------------------------------------------
-- Față de versiunea din 20261203120000: `structured_data` și `sitemaps` în răspuns și patru câmpuri pe URL
-- (`rich_checked`, `rich_verdict`, `rich_valid`, `rich_types`). Restul câmpurilor și ordinea lor sunt neschimbate.
create or replace function public.brand_index_status(p_brand_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_urls jsonb;
  v_priority jsonb;
  v_sitemaps jsonb;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if not private.brand_source_connected(p_brand_id, 'gsc') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  -- Ultima inspecție a fiecărui URL. Un URL scos din lista prioritară își păstrează ultima stare cunoscută.
  with latest as (
    select distinct on (i.url_md5) i.*
    from public.index_inspections i
    where i.tenant_id = v_tenant and i.brand_id = p_brand_id
    order by i.url_md5, i.inspected_on desc
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'url', l.url,
      'priority', exists (select 1 from public.index_urls u where u.tenant_id = v_tenant and u.brand_id = p_brand_id and u.url_md5 = l.url_md5),
      'state', metrics.index_state(l.verdict),
      'verdict', l.verdict, 'coverage_state', l.coverage_state, 'indexing_state', l.indexing_state,
      'robots_txt_state', l.robots_txt_state, 'page_fetch_state', l.page_fetch_state, 'crawled_as', l.crawled_as,
      'last_crawl_time', l.last_crawl_time,
      'crawl_age_days', metrics.crawl_age_days(l.inspected_on, l.last_crawl_time),
      'crawl_bucket', metrics.crawl_age_bucket(l.inspected_on, l.last_crawl_time),
      'google_canonical', l.google_canonical, 'user_canonical', l.user_canonical,
      -- Canonicalul ales de Google față de cel declarat în pagină; NULL când lipsește unul dintre ele.
      'canonical_matches', case when l.google_canonical is null or l.user_canonical is null then null else l.google_canonical = l.user_canonical end,
      'rich_checked', l.rich_results_checked, 'rich_verdict', l.rich_results_verdict,
      -- Valid = verdictul PASS al sursei; NULL fără verdict (nimic detectat sau necitit), nu „invalid”.
      'rich_valid', case when l.rich_results_verdict is null then null else upper(l.rich_results_verdict) = 'PASS' end,
      'rich_types', to_jsonb(l.rich_results_types),
      'inspected_on', l.inspected_on) order by l.url), '[]'::jsonb)
    into v_urls
  from latest l;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', u.id, 'url', u.url,
      'inspected', exists (select 1 from public.index_inspections i where i.tenant_id = v_tenant and i.brand_id = p_brand_id and i.url_md5 = u.url_md5)) order by u.url), '[]'::jsonb)
    into v_priority
  from public.index_urls u
  where u.tenant_id = v_tenant and u.brand_id = p_brand_id;

  -- Ultima citire a listei de sitemapuri. Fără nicio citire, `checked_on` e NULL și lista e goală: lipsă, nu „niciun sitemap”.
  select jsonb_build_object(
      'checked_on', c.checked_on,
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
            'path', s.path, 'is_index', s.is_index, 'type', s.type,
            'state', metrics.sitemap_state(s.is_pending, s.last_downloaded, s.errors, s.warnings),
            'last_submitted', s.last_submitted, 'last_downloaded', s.last_downloaded,
            'errors', s.errors, 'warnings', s.warnings, 'urls_submitted', s.urls_submitted) order by s.path)
        from (
          select x ->> 'path' as path,
                 case when jsonb_typeof(x -> 'is_index') = 'boolean' then (x ->> 'is_index')::boolean end as is_index,
                 case when jsonb_typeof(x -> 'is_pending') = 'boolean' then (x ->> 'is_pending')::boolean end as is_pending,
                 case when jsonb_typeof(x -> 'type') = 'string' then x ->> 'type' end as type,
                 metrics.json_time(x -> 'last_submitted') as last_submitted,
                 metrics.json_time(x -> 'last_downloaded') as last_downloaded,
                 metrics.json_count(x -> 'errors') as errors,
                 metrics.json_count(x -> 'warnings') as warnings,
                 metrics.json_count(x -> 'urls_submitted') as urls_submitted
          from jsonb_array_elements(c.sitemaps) x
          where jsonb_typeof(x) = 'object' and jsonb_typeof(x -> 'path') = 'string' and x ->> 'path' <> ''
        ) s), '[]'::jsonb))
    into v_sitemaps
  from public.sitemap_checks c
  where c.tenant_id = v_tenant and c.brand_id = p_brand_id
  order by c.checked_on desc
  limit 1;

  return jsonb_build_object(
    'connected', true,
    'inspected_on', (select max(i.inspected_on) from public.index_inspections i where i.tenant_id = v_tenant and i.brand_id = p_brand_id),
    'summary', (
      select jsonb_build_object(
        'total', count(*),
        'indexed', count(*) filter (where x ->> 'state' = 'indexed'),
        'not_indexed', count(*) filter (where x ->> 'state' = 'not_indexed'),
        'unknown', count(*) filter (where x ->> 'state' = 'unknown'),
        'canonical_mismatch', count(*) filter (where x ->> 'canonical_matches' = 'false'))
      from jsonb_array_elements(v_urls) x),
    'crawl', (
      select jsonb_build_object(
        'within_7', count(*) filter (where x ->> 'crawl_bucket' = 'within_7'),
        'within_14', count(*) filter (where x ->> 'crawl_bucket' = 'within_14'),
        'within_30', count(*) filter (where x ->> 'crawl_bucket' = 'within_30'),
        'older', count(*) filter (where x ->> 'crawl_bucket' = 'older'),
        'unknown', count(*) filter (where x ->> 'crawl_bucket' = 'unknown'),
        'recent', count(*) filter (where x ->> 'crawl_bucket' in ('within_7', 'within_14')))
      from jsonb_array_elements(v_urls) x),
    -- Datele structurate, peste ultima inspecție a fiecărui URL. `checked` = câte inspecții au citit rezultatele îmbogățite;
    -- `detected` = câte au cel puțin un tip; `valid` = câte au verdictul PASS. Cu `checked` = 0 nu știm nimic, nu „zero”.
    'structured_data', (
      select jsonb_build_object(
        'checked', count(*) filter (where (x ->> 'rich_checked')::boolean),
        'detected', count(*) filter (where (x ->> 'rich_checked')::boolean and jsonb_array_length(x -> 'rich_types') > 0),
        'valid', count(*) filter (where (x ->> 'rich_checked')::boolean and (x ->> 'rich_valid')::boolean),
        'types', coalesce((
          select jsonb_agg(jsonb_build_object('type', t.type, 'urls', t.urls) order by t.urls desc, t.type)
          from (select ty as type, count(*) as urls
                from jsonb_array_elements(v_urls) u, jsonb_array_elements_text(u -> 'rich_types') ty
                where (u ->> 'rich_checked')::boolean
                group by ty) t), '[]'::jsonb))
      from jsonb_array_elements(v_urls) x),
    'sitemaps', coalesce(v_sitemaps, jsonb_build_object('checked_on', null, 'items', '[]'::jsonb)),
    'urls', v_urls,
    'priority_urls', v_priority);
end;
$$;
comment on function public.brand_index_status(uuid) is
  'Ultima inspecție URL Inspection a fiecărui URL al brandului, numărul lor pe stări și pe intervale de prospețime a accesării, datele structurate detectate, ultima citire a sitemapurilor și lista prioritară. SECURITY INVOKER; verifică has_brand_access (E8).';

revoke all on all functions in schema metrics from public, anon;
grant execute on all functions in schema metrics to authenticated, service_role;
