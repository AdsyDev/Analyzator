-- Etapa 3, felia 1 (decizia AM): „Ce caută oamenii” și „Distribuția pozițiilor”.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · seomonitor T1 = 5000…0010
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create temporary table ctx (k text primary key, v uuid) on commit drop;
grant all on ctx to public;
insert into public.source_connections (tenant_id, brand_id, provider, external_account_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'gsc', 'sc-domain:1a.test'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'gsc', 'sc-domain:1b.test');
insert into ctx select 'gsc_a', id from public.source_connections where external_account_id = 'sc-domain:1a.test';
insert into ctx select 'gsc_b', id from public.source_connections where external_account_id = 'sc-domain:1b.test';

-- Zile fixe, ca săptămânile să fie aceleași la orice rulare: luni 2 noiembrie 2026 – duminică 22 noiembrie 2026.
create function pg_temp.q(p_brand text, p_src text, p_date date, p_device text, p_query text, p_page text, p_clicks numeric, p_impr numeric, p_pos numeric)
returns void language sql as $$
  insert into public.search_queries (tenant_id, brand_id, date, device, query, query_md5, page, page_md5, clicks, impressions, position, source_id, collected_at, payload_hash, source_timezone, data_state, schema_version, window_days)
  values ('10000000-0000-0000-0000-000000000001', p_brand::uuid, p_date, p_device, p_query, md5(p_query), p_page, md5(p_page), p_clicks, p_impr, p_pos,
          (select v from ctx where k = p_src), now(), repeat('a', 64), 'America/Los_Angeles', 'final', 't', 1)
$$;
select pg_temp.q('20000000-0000-0000-0000-000000000011', 'gsc_a', '2026-11-03', 'MOBILE',  'urinal',        'https://1a.test/',  10, 100, 2);
select pg_temp.q('20000000-0000-0000-0000-000000000011', 'gsc_a', '2026-11-03', 'DESKTOP', 'urinal',        'https://1a.test/',   5, 300, 6);
select pg_temp.q('20000000-0000-0000-0000-000000000011', 'gsc_a', '2026-11-04', 'MOBILE',  'urinal',        'https://1a.test/p',  5, 100, 4);
select pg_temp.q('20000000-0000-0000-0000-000000000011', 'gsc_a', '2026-11-04', 'MOBILE',  'cistita',       'https://1a.test/p',  7,  70, 3);
select pg_temp.q('20000000-0000-0000-0000-000000000011', 'gsc_a', '2026-11-04', 'MOBILE',  'fara clickuri', 'https://1a.test/p',  0,  40, null);
select pg_temp.q('20000000-0000-0000-0000-000000000011', 'gsc_a', '2026-10-20', 'MOBILE',  'in afara',      'https://1a.test/p', 99, 990, 1);
select pg_temp.q('20000000-0000-0000-0000-000000000012', 'gsc_b', '2026-11-04', 'MOBILE',  'alt brand',     'https://1b.test/',  50, 500, 1);

insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', id::text, 'kw ' || id, false, 100, 'active', now(), repeat('a', 64), 't'
from generate_series(201, 207) id;
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-000000000010', '2', '301', 'alt brand kw', false, 100, 'active', now(), repeat('a', 64), 't');

create function pg_temp.r(p_brand text, p_kw text, p_device text, p_date date, p_rank integer, p_status text)
returns void language sql as $$
  insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, rank, rank_status, keyword_status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version, window_days)
  values ('10000000-0000-0000-0000-000000000001', p_brand::uuid, '50000000-0000-0000-0000-000000000010', '1', p_kw, p_device, p_date, 'x.test', p_rank, p_status, 'active', '7', 1, now(), repeat('a', 64), 't', 1)
$$;
-- Săptămâna 2-8 nov.: două colectări (marți și vineri); contează vineri.
select pg_temp.r('20000000-0000-0000-0000-000000000011', '201', 'desktop', '2026-11-03', 1, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '202', 'desktop', '2026-11-03', 1, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '201', 'desktop', '2026-11-06', 2, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '202', 'desktop', '2026-11-06', 7, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '203', 'desktop', '2026-11-06', 10, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '204', 'desktop', '2026-11-06', 15, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '205', 'desktop', '2026-11-06', 44, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '206', 'desktop', '2026-11-06', null, 'not_ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '207', 'desktop', '2026-11-06', null, 'invalid');
-- Pe mobil, altă imagine: nu se amestecă cu desktop.
select pg_temp.r('20000000-0000-0000-0000-000000000011', '201', 'mobile', '2026-11-06', 30, 'ranked');
-- Săptămâna 9-15 nov.: nicio colectare. Săptămâna 16-22 nov.: o colectare, peste limita de urmărire.
select pg_temp.r('20000000-0000-0000-0000-000000000011', '201', 'desktop', '2026-11-18', 3, 'ranked');
select pg_temp.r('20000000-0000-0000-0000-000000000011', '202', 'desktop', '2026-11-18', null, 'at_tracking_limit');
-- Alt brand al aceluiași client.
select pg_temp.r('20000000-0000-0000-0000-000000000012', '301', 'desktop', '2026-11-06', 1, 'ranked');
insert into public.seomonitor_group_mappings (tenant_id, source_id, campaign_id, group_id, version, effective_from, mapping_kind, brand_id, brand_type)
values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000010', '1', '7', 1, '2026-10-01', 'brand', '20000000-0000-0000-0000-000000000011', 'nonbranded');

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');

-- Q1. Interogările: adunate pe perioadă, din totaluri ---------------------------------------------------------------
create temporary table q on commit drop as
  select public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') as r;
grant select on q to public;
select is((select (r ->> 'connected')::boolean from q), true, 'Q1: brandul are căutările Google colectate');
select is((select (r ->> 'total_queries')::int from q), 3, 'Q1: trei interogări distincte în perioadă (cea din afara perioadei și a altui brand nu intră)');
select results_eq(
  $$ select x ->> 'query', (x ->> 'clicks')::numeric, (x ->> 'impressions')::numeric from q, jsonb_array_elements(r -> 'queries') with ordinality t (x, n) order by n $$,
  $$ values ('urinal', 20::numeric, 500::numeric), ('cistita', 7, 70), ('fara clickuri', 0, 40) $$,
  'Q1: clickurile și afișările se adună pe zile, dispozitive și pagini; ordinea e după clickuri');
select is((select (r -> 'queries' -> 0 ->> 'ctr')::numeric from q), 4::numeric, 'Q1: rata de click din totaluri (20 / 500), nu media ratelor');
select is((select round((r -> 'queries' -> 0 ->> 'position')::numeric, 2) from q), 4.80::numeric, 'Q1: poziția ponderată cu afișările ((2×100 + 6×300 + 4×100) / 500)');
select is((select r -> 'queries' -> 2 -> 'position' from q), 'null'::jsonb, 'Q1: fără poziție raportată = null, nu 0');
select is((select (r -> 'queries' -> 2 ->> 'ctr')::numeric from q), 0::numeric, 'Q1: zero clickuri la 40 de afișări este 0 %, o valoare reală');

select is(jsonb_array_length(public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 2) -> 'queries'), 2, 'Q2: limita se aplică');
select is((public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 2) ->> 'total_queries')::int, 3, 'Q2: totalul de interogări nu depinde de limită');
select is(public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-12-01', '2026-12-02') -> 'queries', '[]'::jsonb, 'Q2: perioadă fără date = listă goală');
select throws_ok($$ select public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 0) $$, '22023', null, 'Q2: limita 0 e refuzată');
select throws_ok($$ select public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 201) $$, '22023', null, 'Q2: limita peste 200 e refuzată');
select throws_ok($$ select public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-22', '2026-11-02') $$, '22023', null, 'Q2: perioada inversată e refuzată');

-- D1. Distribuția pe desktop -----------------------------------------------------------------------------------------
create temporary table d on commit drop as
  select public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') as r;
grant select on d to public;
select is((select r ->> 'device' from d), 'desktop', 'D1: implicit desktop, ca la cardurile din registru');
select is((select jsonb_array_length(r -> 'weeks') from d), 3, 'D1: trei săptămâni în perioadă');
select is(
  (select (r -> 'weeks' -> 0) from d),
  '{"week_start": "2026-11-02", "week_end": "2026-11-08", "observed_on": "2026-11-06", "top3": 1, "top10": 2, "top20": 1, "beyond": 1, "unranked": 1, "unreadable": 1, "total": 7}'::jsonb,
  'D1: ultima colectare a săptămânii (vineri), fiecare cuvânt într-un singur interval; poziția necitită e separată');
select is(
  (select (r -> 'weeks' -> 1) from d),
  '{"week_start": "2026-11-09", "week_end": "2026-11-15", "observed_on": null, "top3": null, "top10": null, "top20": null, "beyond": null, "unranked": null, "unreadable": null, "total": null}'::jsonb,
  'D1: săptămâna fără colectare are null, nu zero');
select is(
  (select (r -> 'weeks' -> 2) from d),
  '{"week_start": "2026-11-16", "week_end": "2026-11-22", "observed_on": "2026-11-18", "top3": 1, "top10": 0, "top20": 0, "beyond": 0, "unranked": 1, "unreadable": 0, "total": 2}'::jsonb,
  'D1: peste limita de urmărire intră la „fără poziție”; un interval gol într-o săptămână colectată e 0');

-- Aceeași numărătoare ca la cardurile „Cuvinte în Top 3” și „Cuvinte în Top 10”.
select is(
  (select (r -> 'weeks' -> 0 ->> 'top3')::numeric from d),
  (select value from public.seomonitor_metric_observations where brand_id = '20000000-0000-0000-0000-000000000011' and metric_key = 'seomonitor_keywords_top3' and device = 'desktop' and date = '2026-11-06'),
  'D1: „Top 3” este valoarea cardului „Cuvinte în Top 3” din aceeași zi');
select is(
  (select (r -> 'weeks' -> 0 ->> 'top3')::numeric + (r -> 'weeks' -> 0 ->> 'top10')::numeric from d),
  (select value from public.seomonitor_metric_observations where brand_id = '20000000-0000-0000-0000-000000000011' and metric_key = 'seomonitor_keywords_top10' and device = 'desktop' and date = '2026-11-06'),
  'D1: „Top 3” plus „4-10” este valoarea cardului „Cuvinte în Top 10”');

-- D2. Mobil, capetele perioadei și parametrii -------------------------------------------------------------------------
select is(
  public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-08', 'mobile') -> 'weeks' -> 0,
  '{"week_start": "2026-11-02", "week_end": "2026-11-08", "observed_on": "2026-11-06", "top3": 0, "top10": 0, "top20": 0, "beyond": 1, "unranked": 0, "unreadable": 0, "total": 1}'::jsonb,
  'D2: mobilul se numără separat');
select is(
  public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-05') -> 'weeks',
  '[{"week_start": "2026-11-04", "week_end": "2026-11-05", "observed_on": null, "top3": null, "top10": null, "top20": null, "beyond": null, "unranked": null, "unreadable": null, "total": null}]'::jsonb,
  'D2: săptămâna e tăiată la capetele perioadei; colectările din afara perioadei nu se folosesc');
select is(
  public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04') -> 'weeks' -> 0 ->> 'observed_on', '2026-11-03',
  'D2: ultima colectare din perioadă, nu din toată săptămâna');
select throws_ok($$ select public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 'tablet') $$, '22023', null, 'D2: dispozitiv necunoscut refuzat');
select throws_ok($$ select public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2025-01-01', '2026-11-22') $$, '22023', null, 'D2: perioadă peste 400 de zile refuzată');

-- S1. Acces --------------------------------------------------------------------------------------------------------
-- Clientul cu acces doar la 1A nu poate cere 1B, nici măcar din același client.
select throws_ok($$ select public.brand_search_queries('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: interogările altui brand sunt refuzate');
select throws_ok($$ select public.brand_rank_distribution('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: distribuția altui brand e refuzată');
select throws_ok($$ select public.brand_search_queries('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: brandul altui client e refuzat');
select throws_ok($$ select public.brand_rank_distribution('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: distribuția altui client e refuzată');
select is_empty(
  $$ select 1 from q, jsonb_array_elements(r -> 'queries') x where x ->> 'query' in ('alt brand', 'in afara') $$,
  'S1: răspunsul nu conține interogările altui brand și nici pe cele din afara perioadei');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: clientul fără acces la brand e refuzat');
select throws_ok($$ select public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: clientul fără acces e refuzat și la distribuție');
reset role;

set local role anon;
select throws_ok($$ select public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: anon nu poate executa funcția');
select throws_ok($$ select public.brand_rank_distribution('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: anon nu poate executa distribuția');
reset role;

-- S2. Fără colectare: `connected: false`, nu liste goale ----------------------------------------------------------------
-- account T1 are acces doar la 1B: își vede interogările lui, nu pe ale lui 1A.
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_search_queries('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22') -> 'queries',
  '[{"query": "alt brand", "is_brand": null, "clicks": 50, "impressions": 500, "ctr": 10, "position": 1}]'::jsonb, 'S2: brandul 1B își vede doar interogările lui (fără termeni de brand, tipul rămâne null: decizia BA)');
select is((public.brand_rank_distribution('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-08') -> 'weeks' -> 0 ->> 'total')::int, 1,
  'S2: brandul 1B își numără doar cuvintele lui');
reset role;
delete from public.search_queries where brand_id = '20000000-0000-0000-0000-000000000012';
delete from public.source_connections where external_account_id = 'sc-domain:1b.test';
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_search_queries('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22'), '{"connected": false}'::jsonb, 'S2: fără conexiune, interogările spun „neconectat”');
reset role;

select * from finish();
rollback;
