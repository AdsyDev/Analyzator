-- Etapa 3, felia 6 din planul machetei (decizia AS): Competiție, din date deja colectate.
--
-- 1. private.competitor_social: aceeași funcție, aceeași semnătură; răspunsul fiecărui competitor primește două chei,
--    `posts` și `engagement` (totalurile perioadei), din care se calcula deja `interactions_per_post`.
-- 2. public.brand_competition_channels: „Locul în…”, „Cota de voce pe canale”, „Evoluția cotei de voce în AI” și
--    „Setul de competitori”.
--
-- SECURITY INVOKER: RLS-ul tabelelor se aplică cititorului, iar accesul la brand se verifică explicit.
-- Niciun tabel, nicio politică și nicio permisiune existentă nu se schimbă. `brand_competition` rămâne cum era.

-- 1. Totalurile sociale ale competitorilor ----------------------------------------------------------------------------
do $$
declare
  v_def text := pg_get_functiondef('private.competitor_social(uuid, uuid, date, date)'::regprocedure);
  v_old constant text := $t$'interactions_per_post', case when v_days > 0 and v_posts > 0 then metrics.ratio(v_eng, v_posts) end));$t$;
  v_new constant text := $t$'interactions_per_post', case when v_days > 0 and v_posts > 0 then metrics.ratio(v_eng, v_posts) end,
      'posts', case when v_days > 0 then v_posts end,
      'engagement', case when v_days > 0 then v_eng end));$t$;
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'private.competitor_social nu mai are forma așteptată';
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;

-- 2. Canalele ------------------------------------------------------------------------------------------------------------
-- Setul de competitori e cel în vigoare la sfârșitul perioadei, pentru toată perioada, ca în `brand_competition`.
--
-- Pe fiecare canal: valoarea entității / suma valorilor entităților care au date pe acel canal × 100. Entitățile fără
-- date nu intră în sumă și primesc `included: false`, cu motivul; rândul se adună la 100 doar între cele incluse.
--
--   ai            Aparițiile în răspunsurile asistenților AI, cel mult una pe răspuns și entitate, din
--                 `ai_brand_observations` (regula metricii `ai_sov`). Cu setul neschimbat în perioadă, cota brandului
--                 este exact `ai_sov`.
--   search        Cota de căutare nu există încă (cere cuvintele de brand ale fiecărei entități): rând fără date.
--   conversations Mențiunile și cota lor sunt cele din matrice (`mentions_count`, `mentions_sov`), neschimbate.
--   social        Interacțiunile postărilor din perioadă, din comparația profilurilor publice. Intră doar entitățile
--                 colectate pe toată perioada: un total pe jumătate de perioadă ar micșora cota fără motiv.
--
-- Locul brandului (`rank`): 1 + câte entități au o valoare strict mai mare; `of` = câte entități au fost comparate.
-- La social, locul e după interacțiunile pe postare (specificația), nu după totalul din rândul de cotă.
create function public.brand_competition_channels(p_brand_id uuid, p_start date, p_end date)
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
      jsonb_build_object('key', 'search', 'data_as_of', null, 'total', null, 'min_sample', null, 'status', 'unavailable',
        'reason', 'Cota de căutare se calculează din căutările după numele fiecărui brand, iar lista acestor cuvinte nu este încă configurată.',
        'cells', (select jsonb_object_agg(x, jsonb_build_object('value', null, 'share_pct', null, 'included', false, 'reason', null)) from unnest(v_ids) x),
        'rank', null),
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
comment on function public.brand_competition_channels(uuid, date, date) is
  'Cota de voce a brandului și a competitorilor din setul în vigoare, pe canale (AI, căutări, conversații, social), locul brandului pe fiecare, evoluția cotei în AI pe colectări și data intrării fiecărei entități în set.';

revoke all on function public.brand_competition_channels(uuid, date, date) from public, anon;
grant execute on function public.brand_competition_channels(uuid, date, date) to authenticated, service_role;
