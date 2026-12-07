-- Etapa 3, felia 6 (decizia AS): share of voice pe canale, locul brandului, evoluția în AI și setul de competitori.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 = 1000…0002 · brand 2A = 2000…0021
-- Seed: seomonitor T1 = 5000…0010; fiecare brand are setul v1 din 2026-10-01, cu Competitor 1..3 (competitor1..3.test).
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici. Perioada: ultimele 20 de zile.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create temporary table ctx (k text primary key, v text) on commit drop;
grant all on ctx to public;
insert into ctx select m.name, m.id::text from public.competitor_set_members m where m.competitor_set_id = '40000000-0000-0000-0000-000000000011';
create function pg_temp.c(p_name text) returns text language sql as $$ select v from ctx where k = p_name $$;
create function pg_temp.r(p_start date default current_date - 19, p_end date default current_date) returns jsonb language sql as $$
  select public.brand_competition_channels('20000000-0000-0000-0000-000000000011', p_start, p_end)
$$;
create function pg_temp.ch(p_key text, p_start date default current_date - 19, p_end date default current_date) returns jsonb language sql as $$
  select c from jsonb_array_elements(pg_temp.r(p_start, p_end) -> 'channels') c where c ->> 'key' = p_key
$$;
create function pg_temp.share(p_key text, p_entity text) returns numeric language sql as $$
  select round((pg_temp.ch(p_key) -> 'cells' -> p_entity ->> 'share_pct')::numeric, 2)
$$;
create function pg_temp.obs(p_domain text, p_keyword int, p_day date, p_own boolean default false, p_present boolean default true,
                            p_status text default 'brand_present', p_engine text default 'openai') returns void language sql as $$
  insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, keyword_id, crawl_at, observed_domain, is_own_brand, present, status,
                                            attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', p_engine, p_keyword::text, p_day,
          p_domain, p_own, p_present, p_status, '7', 1, now(), repeat('a', 64), 't')
$$;

-- G0. Înaintea oricărei colectări: toate canalele fără date, cu motiv; niciun zero ----------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((pg_temp.r() ->> 'has_set')::boolean, true, 'G0: brandul are set');
select is((pg_temp.r() ->> 'set_version')::int, 1, 'G0: versiunea setului');
select is(pg_temp.r() ->> 'effective_from', '2026-10-01', 'G0: data de la care e în vigoare');
select is((pg_temp.r() ->> 'set_changed_in_period')::boolean, false, 'G0: setul nu s-a schimbat în perioadă');
select results_eq(
  $$ select x ->> 'name', x ->> 'kind', x ->> 'label', x ->> 'since' from jsonb_array_elements(pg_temp.r() -> 'entities') x $$,
  $$ values ('Brand 1A', 'brand', 'Brand 1A', '2026-10-01'), ('Competitor 1', 'competitor', 'C1', '2026-10-01'),
            ('Competitor 2', 'competitor', 'C2', '2026-10-01'), ('Competitor 3', 'competitor', 'C3', '2026-10-01') $$,
  'G0: entitățile, în ordinea din matrice, cu data intrării în set');
select ok(not (pg_temp.r() -> 'entities' -> 1) ? 'domain', 'G0: domeniul competitorului nu e în răspuns');
select results_eq(
  $$ select c ->> 'key', c ->> 'status', jsonb_typeof(c -> 'rank'), (c ->> 'reason') is not null from jsonb_array_elements(pg_temp.r() -> 'channels') c $$,
  $$ values ('ai', 'unavailable', 'null', true), ('search', 'unavailable', 'null', true), ('conversations', 'unavailable', 'null', true), ('social', 'unavailable', 'null', true) $$,
  'G0: patru canale, toate fără date, fără loc, fiecare cu motivul lui');
select is_empty(
  $$ select 1 from jsonb_array_elements(pg_temp.r() -> 'channels') c, jsonb_each(c -> 'cells') x
     where jsonb_typeof(x.value -> 'share_pct') <> 'null' or jsonb_typeof(x.value -> 'value') <> 'null' or (x.value ->> 'included')::boolean $$,
  'G0: nicio celulă cu valoare sau cotă, nici măcar zero');
select is(pg_temp.r() -> 'ai_trend', '{"collections": [], "series": []}'::jsonb || jsonb_build_object('series', (
    select jsonb_agg(jsonb_build_object('entity_id', x ->> 'id', 'values', '[]'::jsonb)) from jsonb_array_elements(pg_temp.r() -> 'entities') x)),
  'G0: evoluția, fără colectări');
select is(pg_temp.r('2026-09-01', '2026-09-20'), '{"has_set": false}'::jsonb, 'G0: perioadă dinaintea primului set');
reset role;

-- A1. Răspunsuri AI ---------------------------------------------------------------------------------------------------------
-- Colectarea de acum 10 zile: brand pe 4 întrebări, C1 pe 2, C2 pe 2. Cea de acum 3 zile: brand pe 1, C1 pe 3.
select pg_temp.obs('1a.test', k, current_date - 10, true) from generate_series(1, 4) k;
select pg_temp.obs('competitor1.test', k, current_date - 10) from (values (1), (5)) v (k);
select pg_temp.obs('competitor2.test', k, current_date - 10) from (values (1), (2)) v (k);
select pg_temp.obs('1a.test', 1, current_date - 3, true);
select pg_temp.obs('competitor1.test', k, current_date - 3) from generate_series(1, 3) k;
-- Nu se numără: domeniu din afara setului, eroare tehnică, entitate absentă, AI Overviews, colectare din afara perioadei.
select pg_temp.obs('altul.test', k, current_date - 10) from generate_series(1, 3) k;
select pg_temp.obs('competitor3.test', 9, current_date - 10, false, true, 'technical_error');
select pg_temp.obs('competitor3.test', 8, current_date - 10, false, false, 'brand_absent');
select pg_temp.obs('competitor3.test', 7, current_date - 10, false, true, 'brand_present', 'google_ai_overview');
select pg_temp.obs('competitor3.test', 6, current_date - 30);

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select results_eq(
  $$ select e.name, (pg_temp.ch('ai') -> 'cells' -> e.id ->> 'value')::int, pg_temp.share('ai', e.id), (pg_temp.ch('ai') -> 'cells' -> e.id ->> 'included')::boolean
     from (values ('Brand 1A', '20000000-0000-0000-0000-000000000011'), ('Competitor 1', pg_temp.c('Competitor 1')), ('Competitor 2', pg_temp.c('Competitor 2')),
                  ('Competitor 3', pg_temp.c('Competitor 3'))) e (name, id) $$,
  $$ values ('Brand 1A', 5, 41.67, true), ('Competitor 1', 5, 41.67, true), ('Competitor 2', 2, 16.67, true), ('Competitor 3', 0, 0.00, true) $$,
  'A1: aparițiile și cota fiecărei entități; competitorul fără apariții are zero real');
select is((select round(sum((x.value ->> 'share_pct')::numeric), 2) from jsonb_each(pg_temp.ch('ai') -> 'cells') x), 100.00, 'A1: rândul se adună la 100');
select is((pg_temp.ch('ai') -> 'cells' -> '20000000-0000-0000-0000-000000000011' ->> 'share_pct')::numeric,
  (select metrics.ratio(sum(o.numerator), sum(o.denominator), 100) from public.ai_metric_observations o
   where o.brand_id = '20000000-0000-0000-0000-000000000011' and o.metric_key = 'ai_sov' and o.date between current_date - 19 and current_date),
  'A1: cota brandului este metrica ai_sov din registru, pe aceeași perioadă');
select is((pg_temp.ch('ai') ->> 'total')::int, 12, 'A1: numitorul rândului');
select is(pg_temp.ch('ai') ->> 'data_as_of', (current_date - 3)::text, 'A1: ultima colectare din perioadă');
select is(pg_temp.ch('ai') -> 'rank', '{"position": 1, "of": 4}'::jsonb, 'A1: la egalitate, brandul împarte locul 1');
select is(pg_temp.ch('ai') ->> 'status', 'partial', 'A1: sub pragul din registru, rândul e parțial');
select ok(pg_temp.ch('ai') ->> 'reason' like 'Eșantion mic: sub 50 %', 'A1: motivul spune pragul');
select is(pg_temp.r() -> 'ai_trend' -> 'collections', jsonb_build_array(current_date - 10, current_date - 3), 'A1: evoluția, zilele de colectare din perioadă');
select results_eq(
  $$ select e.name, (select jsonb_agg(round(v::numeric, 2)) from jsonb_array_elements_text(s -> 'values') v)
     from jsonb_array_elements(pg_temp.r() -> 'ai_trend' -> 'series') s
     join (values ('Brand 1A', '20000000-0000-0000-0000-000000000011'), ('Competitor 1', pg_temp.c('Competitor 1')), ('Competitor 2', pg_temp.c('Competitor 2')),
                  ('Competitor 3', pg_temp.c('Competitor 3'))) e (name, id) on e.id = s ->> 'entity_id' $$,
  $$ values ('Brand 1A', '[50.00, 25.00]'::jsonb), ('Competitor 1', '[25.00, 75.00]'::jsonb), ('Competitor 2', '[25.00, 0.00]'::jsonb), ('Competitor 3', '[0.00, 0.00]'::jsonb) $$,
  'A1: evoluția, cota fiecărei entități la fiecare colectare, în ordinea entităților');
select is(pg_temp.ch('ai', current_date - 5, current_date) -> 'rank', '{"position": 2, "of": 4}'::jsonb, 'A1: pe ultima colectare, brandul e pe locul 2');
reset role;

-- C1. Conversații: valorile și cota din matrice -----------------------------------------------------------------------------
insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id) values
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable', 'ws-as-1a');
insert into public.competitor_trackers (tenant_id, brand_id, source, external_id, label, covered_from, covered_to, complete, last_seen_at, source_id)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable_listening', 'k' || n, 'competitor ' || n, current_date - 40, current_date, true, now(),
       '50000000-0000-0000-0000-0000000000b1' from generate_series(1, 3) n;
insert into public.competitor_mentions (tenant_id, brand_id, keyword_id, native_id, platform, url, published_at, source_id, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', v.k, 'h:' || md5(v.k || v.d::text), 'instagram', 'https://instagram.test/' || md5(v.k || v.d::text), now() - (v.d || ' days')::interval,
       '50000000-0000-0000-0000-0000000000b1', now(), repeat('a', 64), 't'
from (values ('k1', 2), ('k1', 5), ('k2', 1)) v (k, d);
insert into public.sync_runs (id, tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, rows_written, started_at, finished_at)
values ('60000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-0000000000b1',
        'planable_listening', current_date - 40, current_date, 'succeeded', 3, now(), now());
insert into public.mentions (tenant_id, brand_id, native_id, url, published_at, collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'h:' || md5(g::text), 'https://brand1a.test/m/' || g, now() - (g || ' days')::interval,
       now(), 'api', repeat('c', 64), 'Europe/Bucharest', 't', '50000000-0000-0000-0000-0000000000b1', '60000000-0000-0000-0000-0000000000b1'
from generate_series(1, 3) g;

create function pg_temp.cell(p_row text, p_entity text) returns jsonb language sql as $$
  select r -> 'cells' -> p_entity
  from jsonb_array_elements(public.brand_competition('20000000-0000-0000-0000-000000000011', current_date - 19, current_date) -> 'groups') g, jsonb_array_elements(g -> 'rows') r
  where r ->> 'key' = p_row
$$;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select results_eq(
  $$ select e.name, (pg_temp.ch('conversations') -> 'cells' -> e.id ->> 'value')::int, pg_temp.share('conversations', e.id)
     from (values ('Brand 1A', '20000000-0000-0000-0000-000000000011'), ('Competitor 1', pg_temp.c('Competitor 1')), ('Competitor 2', pg_temp.c('Competitor 2')),
                  ('Competitor 3', pg_temp.c('Competitor 3'))) e (name, id) $$,
  $$ values ('Brand 1A', 3, 50.00), ('Competitor 1', 2, 33.33), ('Competitor 2', 1, 16.67), ('Competitor 3', 0, 0.00) $$,
  'C1: mențiunile și cota fiecărei entități');
select is_empty(
  $$ select x.key from jsonb_each(pg_temp.ch('conversations') -> 'cells') x
     where x.value -> 'share_pct' is distinct from pg_temp.cell('mentions_sov', x.key) -> 'value' or x.value -> 'value' is distinct from pg_temp.cell('mentions_count', x.key) -> 'value' $$,
  'C1: aceleași valori ca rândurile „Mențiuni” și „Share of voice (mențiuni)” din matrice');
select is(pg_temp.ch('conversations') ->> 'status', pg_temp.cell('mentions_sov', '20000000-0000-0000-0000-000000000011') ->> 'status', 'C1: starea rândului e a cotei brandului din matrice');
select is(pg_temp.ch('conversations') -> 'rank', '{"position": 1, "of": 4}'::jsonb, 'C1: locul după numărul de mențiuni');
reset role;
update public.competitor_trackers set complete = false where external_id = 'k3';
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.ch('conversations') ->> 'status', 'unavailable', 'C1: un competitor citit incomplet oprește rândul, ca în matrice');
select is(jsonb_typeof(pg_temp.ch('conversations') -> 'rank'), 'null', 'C1: fără cotă nu există nici loc');
select is(jsonb_typeof(pg_temp.ch('conversations') -> 'cells' -> '20000000-0000-0000-0000-000000000011' -> 'value'), 'null', 'C1: nici valoarea brandului nu se arată pe un rând incomparabil');
reset role;

-- S1. Social: interacțiunile din perioadă, doar entitățile colectate pe toată perioada --------------------------------------
insert into public.competitor_trackers (tenant_id, brand_id, source, external_id, label, display_name, covered_from, covered_to, complete, last_seen_at, source_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable_competitors', 'sp1', 'c1_official', 'Competitor 1', current_date - 40, current_date, true, now(), '50000000-0000-0000-0000-0000000000b1'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable_competitors', 'sp2', 'c2_official', 'Competitor 2', current_date - 9, current_date, true, now(), '50000000-0000-0000-0000-0000000000b1');
create function pg_temp.day(p_id text, p_own boolean, p_day date, p_posts numeric, p_eng numeric) returns void language sql as $$
  insert into public.competitor_social_daily (tenant_id, brand_id, platform, profile_id, is_own, handle, display_name, date, followers, posts, engagement,
                                              source_id, collected_at, payload_hash, schema_version)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'instagram', p_id, p_own, p_id, p_id, p_day, 1000, p_posts, p_eng,
          '50000000-0000-0000-0000-0000000000b1', now(), repeat('d', 64), 't')
$$;
select pg_temp.day('sp1', false, current_date - 2, 2, 50);
select pg_temp.day('sp1', false, current_date - 1, 1, 40);
select pg_temp.day('sp1', false, current_date - 30, 5, 500);
select pg_temp.day('sp2', false, current_date - 1, 1, 500);
select pg_temp.day('own1', true, current_date - 1, 4, 100);

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select results_eq(
  $$ select e.name, (pg_temp.ch('social') -> 'cells' -> e.id ->> 'value')::int, pg_temp.share('social', e.id), (pg_temp.ch('social') -> 'cells' -> e.id ->> 'included')::boolean,
            (pg_temp.ch('social') -> 'cells' -> e.id ->> 'reason') is not null
     from (values ('Brand 1A', '20000000-0000-0000-0000-000000000011'), ('Competitor 1', pg_temp.c('Competitor 1')), ('Competitor 2', pg_temp.c('Competitor 2')),
                  ('Competitor 3', pg_temp.c('Competitor 3'))) e (name, id) $$,
  $$ values ('Brand 1A', 100, 52.63, true, false), ('Competitor 1', 90, 47.37, true, false), ('Competitor 2', null::int, null::numeric, false, true),
            ('Competitor 3', null::int, null::numeric, false, true) $$,
  'S1: intră brandul și competitorul colectat complet; cel colectat de 10 zile și cel fără profil rămân pe dinafară, cu motiv');
select is(pg_temp.ch('social') ->> 'status', 'partial', 'S1: rândul e parțial');
select is((pg_temp.ch('social') ->> 'total')::int, 190, 'S1: numitorul rândului');
select is(pg_temp.ch('social') -> 'rank', '{"position": 3, "of": 3}'::jsonb, 'S1: locul după interacțiunile pe postare (25 față de 30 și 500), între entitățile cu valoare');
reset role;
delete from public.competitor_social_daily where profile_id = 'own1';
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.ch('social') ->> 'status', 'unavailable', 'S1: fără pagina proprie în comparație, rândul nu se calculează');
select is(jsonb_typeof(pg_temp.ch('social') -> 'cells' -> pg_temp.c('Competitor 1') -> 'share_pct'), 'null', 'S1: nici competitorii nu primesc cotă fără brand');
select is(jsonb_typeof(pg_temp.ch('social') -> 'rank'), 'null', 'S1: fără valoarea brandului nu există loc');
reset role;

-- V1. Setul se schimbă în perioadă ---------------------------------------------------------------------------------------
insert into public.competitor_sets (id, tenant_id, brand_id, version, effective_from) values
  ('40000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 2, current_date - 5);
insert into public.competitor_set_members (tenant_id, brand_id, competitor_set_id, name, domain, sort_order) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-0000000000c2', 'competitor 1', 'competitor1.test', 1),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-0000000000c2', 'Competitor 2', null, 2),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-0000000000c2', 'Competitor nou', 'nou.test', 3);
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((pg_temp.r() ->> 'set_version')::int, 2, 'V1: setul în vigoare la sfârșitul perioadei');
select is((pg_temp.r() ->> 'set_changed_in_period')::boolean, true, 'V1: schimbarea din perioadă e semnalată');
select results_eq(
  $$ select x ->> 'name', x ->> 'label', x ->> 'since' from jsonb_array_elements(pg_temp.r() -> 'entities') x $$,
  $$ values ('Brand 1A', 'Brand 1A', '2026-10-01'), ('competitor 1', 'C1', '2026-10-01'), ('Competitor 2', 'C2', '2026-10-01'), ('Competitor nou', 'C3', (current_date - 5)::text) $$,
  'V1: competitorul păstrat (și cu altă scriere a numelui) își ține data; cel nou are data versiunii lui');
select results_eq(
  $$ select x ->> 'name', (c.value ->> 'included')::boolean, round((c.value ->> 'share_pct')::numeric, 2), (c.value ->> 'reason') is not null
     from jsonb_array_elements(pg_temp.r() -> 'entities') with ordinality as t (x, ord) join jsonb_each(pg_temp.ch('ai') -> 'cells') c on c.key = x ->> 'id' order by ord $$,
  $$ values ('Brand 1A', true, 50.00, false), ('competitor 1', true, 50.00, false), ('Competitor 2', false, null::numeric, true), ('Competitor nou', true, 0.00, false) $$,
  'V1: competitorul fără domeniu nu intră în rândul de AI, cu motiv; restul se adună la 100');
select is(jsonb_array_length(pg_temp.r() -> 'ai_trend' -> 'series'), 3, 'V1: evoluția nu are linie pentru competitorul fără domeniu');
select is((pg_temp.r(current_date - 19, current_date - 6) ->> 'set_version')::int, 1, 'V1: o perioadă încheiată înaintea schimbării folosește setul vechi');
reset role;
-- Un competitor scos și readus: data e a revenirii, nu a primei apariții.
insert into public.competitor_sets (id, tenant_id, brand_id, version, effective_from) values
  ('40000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 3, current_date - 2);
insert into public.competitor_set_members (tenant_id, brand_id, competitor_set_id, name, domain, sort_order) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-0000000000c3', 'Competitor 3', 'competitor3.test', 1),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-0000000000c3', 'Competitor nou', 'nou.test', 2);
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select results_eq(
  $$ select x ->> 'name', x ->> 'since' from jsonb_array_elements(pg_temp.r() -> 'entities') x $$,
  $$ values ('Brand 1A', '2026-10-01'), ('Competitor 3', (current_date - 2)::text), ('Competitor nou', (current_date - 5)::text) $$,
  'V1: competitorul scos în versiunea 2 și readus în 3 are data revenirii');

-- P1. Parametri și acces ----------------------------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.r(current_date, current_date - 1) $$, '22023', null, 'P1: perioadă inversată');
select throws_ok($$ select public.brand_competition_channels('20000000-0000-0000-0000-000000000012', current_date - 19, current_date) $$, '42501', null, 'P1: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_competition_channels('20000000-0000-0000-0000-000000000021', current_date - 19, current_date) $$, '42501', null, 'P1: brandul altui client e refuzat');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select throws_ok($$ select public.brand_competition_channels('20000000-0000-0000-0000-000000000011', current_date - 19, current_date) $$, '42501', null, 'P1: account-ul cu acces doar la 1B nu vede 1A');
select results_eq(
  $$ select c ->> 'key', c ->> 'status', jsonb_typeof(c -> 'total') from jsonb_array_elements(public.brand_competition_channels('20000000-0000-0000-0000-000000000012', current_date - 19, current_date) -> 'channels') c $$,
  $$ values ('ai', 'unavailable', 'null'), ('search', 'unavailable', 'null'), ('conversations', 'unavailable', 'null'), ('social', 'unavailable', 'null') $$,
  'P1: brandul 1B, cu aceiași competitori după nume și domeniu, nu primește nimic din datele lui 1A');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_competition_channels('20000000-0000-0000-0000-000000000011', current_date - 19, current_date) $$, '42501', null, 'P1: clientul fără acces la brand e refuzat');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_competition_channels('20000000-0000-0000-0000-000000000011', current_date - 19, current_date) $$, '42501', null, 'P1: adminul altui client nu vede brandul 1A');
select is((select jsonb_typeof(c -> 'total') from jsonb_array_elements(public.brand_competition_channels('20000000-0000-0000-0000-000000000021', current_date - 19, current_date) -> 'channels') c where c ->> 'key' = 'ai'),
  'null', 'P1: adminul T2 nu primește aparițiile brandului 1A');
reset role;

select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_competition_channels('20000000-0000-0000-0000-000000000011', current_date - 19, current_date) $$, '42501', null, 'P1: anon nu poate executa funcția');
reset role;

-- Funcția ajutătoare înlocuită păstrează ce întorcea și adaugă totalurile.
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'private' and p.proname = 'competitor_social'), 1,
  'Z1: o singură funcție competitor_social');
select ok(not has_function_privilege('anon', 'private.competitor_social(uuid, uuid, date, date)', 'execute'), 'Z1: anon tot nu o poate executa');

select * from finish();
rollback;
