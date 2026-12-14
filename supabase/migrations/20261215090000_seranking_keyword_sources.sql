-- Decizia CF, etapa 2: colectorul SE Ranking scrie în aceleași tabele ca arhiva SEOmonitor (`keywords`,
-- `rank_observations`, `seomonitor_group_visibility_daily`). Un brand ajunge astfel să aibă cuvinte din două surse: cele
-- vechi, din arhivă, și cele noi. Până acum paginile legau un cuvânt doar după numărul lui (`keyword_id`), iar numerele
-- celor două surse nu au nicio legătură între ele: același număr poate însemna alt cuvânt. Migrația leagă peste tot și
-- după sursă (conexiunea care a scris rândul):
--   1. `private.brand_keyword_source`: sursa curentă a cuvintelor unui brand (cea care le-a citit cel mai recent);
--   2. `private.ai_question`: textul întrebării unui răspuns AI, din cuvântul scris de aceeași conexiune ca răspunsul;
--   3. `brand_search_keywords`: lista de cuvinte a unei perioade vine dintr-o singură sursă, cea a ultimei zile observate
--      din perioadă; un cuvânt fără semn de brand de la sursă (SE Ranking nu îl dă) primește regula produsului pe termenii
--      de brand (`metrics.query_has_term`, decizia BA), aceeași ca la interogările din Search Console;
--   4. cota de căutare și starea termenilor de brand numără doar cuvintele sursei curente;
--   5. cele trei locuri care afișează întrebarea unui răspuns AI o iau prin `private.ai_question`.
-- Nu adaugă tabele sau coloane, nu schimbă nicio permisiune existentă și nu atinge datele colectate. Formulele metricilor
-- (Top 3, Top 10, vizibilitate) rămân neschimbate: colectorul scrie doar zile de după arhivă, deci o zi are o singură sursă.

-- 1. Sursa curentă a cuvintelor ----------------------------------------------------------------------------------------------

-- Conexiunea care a citit cel mai recent cuvintele brandului. Cât timp există doar arhiva, e conexiunea veche; după prima
-- colectare SE Ranking, e proiectul SE Ranking. NULL când brandul nu are niciun cuvânt.
create function private.brand_keyword_source(p_tenant_id uuid, p_brand_id uuid)
returns uuid language sql stable set search_path = '' as $$
  select k.source_id from public.keywords k
  where k.tenant_id = p_tenant_id and k.brand_id = p_brand_id
  order by k.collected_at desc, k.source_id
  limit 1;
$$;
comment on function private.brand_keyword_source(uuid, uuid) is
  'Sursa curentă a cuvintelor urmărite ale unui brand: conexiunea care le-a citit cel mai recent (decizia CF-17).';
revoke all on function private.brand_keyword_source(uuid, uuid) from public, anon;
grant execute on function private.brand_keyword_source(uuid, uuid) to authenticated, service_role;

-- 2. Întrebarea unui răspuns AI ----------------------------------------------------------------------------------------------

-- Textul cuvântului scris de aceeași conexiune ca răspunsul. Fără un asemenea cuvânt rămâne identificatorul, ca până acum.
create function private.ai_question(p_answer_id uuid)
returns text language sql stable set search_path = '' as $$
  select coalesce(
    (select k.keyword from public.keywords k
     where k.tenant_id = a.tenant_id and k.brand_id = a.brand_id and k.source_id = a.source_id and k.keyword_id = a.keyword_id),
    a.keyword_id)
  from public.ai_answers a
  where a.id = p_answer_id;
$$;
comment on function private.ai_question(uuid) is
  'Întrebarea unui răspuns AI: cuvântul cu același identificator, scris de aceeași conexiune ca răspunsul (decizia CF-17).';
revoke all on function private.ai_question(uuid) from public, anon;
grant execute on function private.ai_question(uuid) to authenticated, service_role;

-- 3. Lista de cuvinte a unei perioade -----------------------------------------------------------------------------------------

create or replace function public.brand_search_keywords(p_brand_id uuid, p_start date, p_end date, p_keyword_type text default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  v_tenant uuid;
  v_source uuid;
  v_terms  text[];
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_keyword_type is not null and p_keyword_type not in ('brand', 'nonbrand') then
    raise exception 'Tip de keyword necunoscut' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'seranking') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  -- Sursa perioadei: conexiunea care a scris ultima zi observată din perioadă. O perioadă care trece peste schimbarea
  -- sursei arată cuvintele sursei noi, cu pozițiile lor de când sunt urmărite acolo.
  select r.source_id into v_source from public.rank_observations r
  where r.tenant_id = v_tenant and r.brand_id = p_brand_id and r.date between p_start and p_end and r.device in ('desktop', 'mobile')
  order by r.date desc, r.source_id
  limit 1;
  -- Termenii proprii ai brandului, pentru cuvintele fără semn de brand de la sursă. Fără termeni, regula nu se aplică.
  select array_agg(t.term) into v_terms from public.brand_terms t
  where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.competitor is null;
  return jsonb_build_object('connected', true, 'keywords', coalesce((
    with obs as (
      select keyword_id, device, date, rank, url from public.rank_observations
      where brand_id = p_brand_id and source_id = v_source and date between p_start and p_end and device in ('desktop', 'mobile')
    ),
    last_rank as (select distinct on (keyword_id, device) keyword_id, device, rank, url from obs order by keyword_id, device, date desc),
    first_mobile as (select distinct on (keyword_id) keyword_id, rank from obs where device = 'mobile' order by keyword_id, date asc),
    other_urls as (
      select distinct r.url from public.rank_observations r
      where r.brand_id <> p_brand_id and r.url is not null and r.date between p_start and p_end
    ),
    kw as (
      select k.*, coalesce(k.is_branded, metrics.query_has_term(k.keyword, v_terms), false) as brand
      from public.keywords k
      where k.brand_id = p_brand_id and k.source_id = v_source and k.status = 'active'
        and exists (select 1 from obs o where o.keyword_id = k.keyword_id)
    )
    select jsonb_agg(jsonb_build_object(
      'id', k.keyword_id, 'keyword', k.keyword, 'url', coalesce(lm.url, ld.url, ''),
      'volume', k.search_volume, 'volume_as_of', (k.collected_at at time zone 'Europe/Bucharest')::date,
      'rank_mobile', lm.rank, 'rank_desktop', ld.rank,
      'change_mobile', case when fm.rank is not null and lm.rank is not null then fm.rank - lm.rank end,
      'is_brand', k.brand, 'competitor', null,
      'shared', coalesce(lm.url, ld.url) in (select url from other_urls))
      order by k.search_volume desc nulls last, k.keyword)
    from kw k
    left join last_rank lm on lm.keyword_id = k.keyword_id and lm.device = 'mobile'
    left join last_rank ld on ld.keyword_id = k.keyword_id and ld.device = 'desktop'
    left join first_mobile fm on fm.keyword_id = k.keyword_id
    where p_keyword_type is null or (p_keyword_type = 'brand') = k.brand
  ), '[]'::jsonb));
end;
$$;

-- 4 și 5. Cititorii care leagă cuvinte: aceeași funcție, cu legătura pe sursă ------------------------------------------------

-- Înlocuiește un fragment într-o funcție existentă. Fragmentul trebuie să apară exact o dată: altfel funcția nu mai e
-- cea pentru care a fost scrisă migrația, iar migrația se oprește.
create function pg_temp.swap_once(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn);
begin
  if (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old) <> 1 then
    raise exception '% nu are exact o apariție a fragmentului așteptat: %', p_fn, left(p_old, 90);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;

-- Cota de căutare și starea termenilor: un termen e „urmărit” dacă e printre cuvintele sursei curente.
select pg_temp.swap_once('private.search_share(uuid, uuid, uuid)',
  $q$k.status = 'active' and metrics.search_text(k.keyword) = t.term$q$,
  $q$k.status = 'active' and k.source_id = (select private.brand_keyword_source(p_tenant_id, p_brand_id)) and metrics.search_text(k.keyword) = t.term$q$);
select pg_temp.swap_once('public.brand_terms_status(uuid)',
  $q$k.status = 'active' and metrics.search_text(k.keyword) = t.term$q$,
  $q$k.status = 'active' and k.source_id = (select private.brand_keyword_source(v_tenant, p_brand_id)) and metrics.search_text(k.keyword) = t.term$q$);

-- Întrebarea unui răspuns AI, în lista de răspunsuri, în răspunsul deschis și în golurile față de competitori.
select pg_temp.swap_once('public.brand_ai_answers(uuid, date, date, text, text, integer, integer)',
  $q$coalesce((select k.keyword from public.keywords k where k.brand_id = p_brand_id and k.keyword_id = s.keyword_id limit 1), s.keyword_id)$q$,
  $q$private.ai_question(s.id)$q$);
select pg_temp.swap_once('public.brand_ai_answer(uuid, uuid)',
  $q$coalesce((select k.keyword from public.keywords k where k.brand_id = p_brand_id and k.keyword_id = a.keyword_id limit 1), a.keyword_id)$q$,
  $q$private.ai_question(a.id)$q$);
select pg_temp.swap_once('public.brand_competition_gaps(uuid, date, date)',
  $q$select distinct on (a.keyword_id, a.engine) a.keyword_id, a.engine, a.crawl_at, a.device, a.status$q$,
  $q$select distinct on (a.keyword_id, a.engine) a.keyword_id, a.engine, a.crawl_at, a.device, a.status, a.id as answer_id$q$);
select pg_temp.swap_once('public.brand_competition_gaps(uuid, date, date)',
  $q$select l.keyword_id, l.engine, l.status, mm.id as member_id, mm.name, 'C' || mm.rn as label$q$,
  $q$select l.keyword_id, l.engine, l.status, l.answer_id, mm.id as member_id, mm.name, 'C' || mm.rn as label$q$);
select pg_temp.swap_once('public.brand_competition_gaps(uuid, date, date)',
  $q$from (select keyword_id, engine, min(status) as status, jsonb_agg($q$,
  $q$from (select keyword_id, engine, min(status) as status, (array_agg(answer_id))[1] as answer_id, jsonb_agg($q$);
select pg_temp.swap_once('public.brand_competition_gaps(uuid, date, date)',
  $q$coalesce((select k.keyword from public.keywords k where k.brand_id = p_brand_id and k.keyword_id = p.keyword_id limit 1), p.keyword_id)$q$,
  $q$private.ai_question(p.answer_id)$q$);

drop function pg_temp.swap_once(regprocedure, text, text);

-- Nicio funcție nu mai leagă un cuvânt doar după numărul lui.
do $$
begin
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'private') and p.prokind = 'f'
      and pg_get_functiondef(p.oid) ~ 'from public\.keywords k where k\.brand_id = p_brand_id and k\.keyword_id = ') then
    raise exception 'O funcție mai leagă un cuvânt doar după numărul lui';
  end if;
end $$;
