-- Etapa 3, felia 3 din planul machetei (decizia AO): Indexare și crawling, din date deja colectate.
--
-- `index_inspections.last_crawl_time` se colectează de la prima inspecție, dar nu era numărat nicăieri. De aici vin
-- cardul „Accesate recent” și blocul „Prospețimea accesării”.
--
-- 1. metrics.crawl_age_bucket: funcție pură, intervalul în care cade o pagină după zilele trecute de la ultima accesare.
-- 2. public.brand_index_status: aceeași funcție, aceeași semnătură, același regim de acces (E8). Răspunsul primește
--    `crawl` (numărul de pagini pe intervale) și, pe fiecare URL, `crawl_age_days` și `crawl_bucket`.
--
-- Niciun tabel, nicio politică și nicio permisiune existentă nu se schimbă.

-- 1. Intervalul de prospețime ------------------------------------------------------------------------------------
-- Zilele se numără între ziua accesării (în Europe/Bucharest, regula 9) și ziua inspecției acelei pagini, nu până azi:
-- inspecția e săptămânală, iar o pagină nu „îmbătrânește” între două inspecții doar pentru că a trecut timpul.
-- Fără dată de accesare (Google nu a raportat-o sau pagina nu a fost accesată niciodată): `unknown`, nu „peste 30”.
create function metrics.crawl_age_days(p_inspected_on date, p_last_crawl timestamptz)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_inspected_on is null or p_last_crawl is null then null
    -- O accesare din ziua inspecției, după ora ei, nu dă zile negative.
    else greatest(p_inspected_on - (p_last_crawl at time zone 'Europe/Bucharest')::date, 0)
  end;
$$;

create function metrics.crawl_age_bucket(p_inspected_on date, p_last_crawl timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when metrics.crawl_age_days(p_inspected_on, p_last_crawl) is null then 'unknown'
    when metrics.crawl_age_days(p_inspected_on, p_last_crawl) <= 7 then 'within_7'
    when metrics.crawl_age_days(p_inspected_on, p_last_crawl) <= 14 then 'within_14'
    when metrics.crawl_age_days(p_inspected_on, p_last_crawl) <= 30 then 'within_30'
    else 'older'
  end;
$$;
comment on function metrics.crawl_age_bucket(date, timestamptz) is
  'Intervalul de prospețime al unei pagini: zilele dintre ultima accesare Google și ziua inspecției (within_7, within_14 = 8-14, within_30 = 15-30, older, unknown fără dată).';

revoke all on function metrics.crawl_age_days(date, timestamptz) from public, anon;
revoke all on function metrics.crawl_age_bucket(date, timestamptz) from public, anon;
grant execute on function metrics.crawl_age_days(date, timestamptz) to authenticated, service_role;
grant execute on function metrics.crawl_age_bucket(date, timestamptz) to authenticated, service_role;

-- 2. Starea indexării, cu prospețimea accesării ---------------------------------------------------------------------
-- Față de versiunea din 20261111120000: filtrul explicit pe `tenant_id` lângă `brand_id` (regula 3), `crawl` în
-- răspuns și cele două câmpuri pe URL. Restul câmpurilor și ordinea lor sunt neschimbate.
-- `crawl.recent` = paginile accesate în cele 14 zile dinaintea inspecției = `within_7` + `within_14`.
-- Cele cinci numere din `crawl` (fără `recent`) se adună la `summary.total`.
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
      'inspected_on', l.inspected_on) order by l.url), '[]'::jsonb)
    into v_urls
  from latest l;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', u.id, 'url', u.url,
      'inspected', exists (select 1 from public.index_inspections i where i.tenant_id = v_tenant and i.brand_id = p_brand_id and i.url_md5 = u.url_md5)) order by u.url), '[]'::jsonb)
    into v_priority
  from public.index_urls u
  where u.tenant_id = v_tenant and u.brand_id = p_brand_id;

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
    'urls', v_urls,
    'priority_urls', v_priority);
end;
$$;
comment on function public.brand_index_status(uuid) is
  'Ultima inspecție URL Inspection a fiecărui URL al brandului, numărul lor pe stări și pe intervale de prospețime a accesării, și lista prioritară. SECURITY INVOKER; verifică has_brand_access (E8).';
