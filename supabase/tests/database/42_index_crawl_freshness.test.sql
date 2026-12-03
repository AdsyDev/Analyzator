-- Etapa 3, felia 3 din planul machetei (decizia AO): prospețimea accesării, din `index_inspections.last_crawl_time`.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · brand 2A = 2000…0021
-- strategist T1 (acces 1A) = 3000…0002 · account T1 (acces doar 1B) = …0003 · client T1 cu acces la 1A = …0004
-- client fără acces = …0005 · admin T2 = …0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.source_connections (tenant_id, brand_id, provider, external_account_id)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'gsc', 'sc-domain:brand1a.test'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'gsc', 'sc-domain:brand1b.test');

create function pg_temp.inspect(p_brand uuid, p_url text, p_day date, p_crawl timestamptz) returns void language sql as $$
  insert into public.index_inspections (tenant_id, brand_id, url, url_md5, inspected_on, origin, verdict, last_crawl_time,
                                        source_id, collected_at, payload_hash, schema_version)
  values ('10000000-0000-0000-0000-000000000001', p_brand, p_url, md5(p_url), p_day, 'top_page', 'PASS', p_crawl,
          (select id from public.source_connections where brand_id = p_brand and provider = 'gsc'), now(), repeat('a', 64), 't')
$$;
create function pg_temp.a(p_path text, p_day date, p_crawl timestamptz) returns void language sql as $$
  select pg_temp.inspect('20000000-0000-0000-0000-000000000011', 'https://brand1a.test' || p_path, p_day, p_crawl)
$$;

-- Inspecția din 24 nov. 2026. Zilele sunt numărate până la ziua inspecției fiecărei pagini.
select pg_temp.a('/a', '2026-11-17', '2026-10-01 09:00+02');  -- inspecția veche a lui /a: nu contează
select pg_temp.a('/a', '2026-11-24', '2026-11-24 10:00+02');  -- 0 zile
select pg_temp.a('/b', '2026-11-24', '2026-11-17 10:00+02');  -- 7 zile: încă „în ultimele 7”
select pg_temp.a('/c', '2026-11-24', '2026-11-16 10:00+02');  -- 8 zile
select pg_temp.a('/d', '2026-11-24', '2026-11-10 10:00+02');  -- 14 zile: încă „între 8 și 14”
select pg_temp.a('/e', '2026-11-24', '2026-11-09 10:00+02');  -- 15 zile
select pg_temp.a('/f', '2026-11-24', '2026-10-25 10:00+02');  -- 30 de zile: încă „între 15 și 30”
select pg_temp.a('/g', '2026-11-24', '2026-10-24 10:00+02');  -- 31 de zile
select pg_temp.a('/h', '2026-11-24', null);                   -- fără dată de accesare
select pg_temp.a('/i', '2026-11-10', '2026-11-08 10:00+02');  -- inspectată ultima dată pe 10 nov.: 2 zile față de inspecția ei
select pg_temp.a('/j', '2026-11-24', '2026-11-16 22:30+00');  -- 17 nov., 00:30 la București: 7 zile, nu 8
select pg_temp.a('/k', '2026-11-24', '2026-11-25 08:00+02');  -- accesată după inspecție: 0 zile, nu negativ
-- Alt brand al aceluiași client: o pagină veche, care nu are voie să apară la 1A.
select pg_temp.inspect('20000000-0000-0000-0000-000000000012', 'https://brand1b.test/x', '2026-11-24', '2026-09-01 10:00+02');

create function pg_temp.st() returns jsonb language sql as $$ select public.brand_index_status('20000000-0000-0000-0000-000000000011') $$;
create function pg_temp.url(p_path text) returns jsonb language sql as $$
  select u from jsonb_array_elements(pg_temp.st() -> 'urls') u where u ->> 'url' = 'https://brand1a.test' || p_path
$$;

-- F1. Funcțiile pure -------------------------------------------------------------------------------------------------
select is(metrics.crawl_age_days('2026-11-24', '2026-11-17 10:00+02'), 7, 'F1: zilele dintre accesare și inspecție');
select is(metrics.crawl_age_days('2026-11-24', '2026-11-16 22:30+00'), 7, 'F1: ziua accesării e cea din Europe/Bucharest');
select is(metrics.crawl_age_days('2026-11-24', '2026-11-25 08:00+02'), 0, 'F1: o accesare de după inspecție nu dă zile negative');
select is(metrics.crawl_age_days('2026-11-24', null), null, 'F1: fără dată de accesare nu există un număr de zile');
select is(metrics.crawl_age_days(null, '2026-11-17 10:00+02'), null, 'F1: fără ziua inspecției nu există un număr de zile');
select results_eq(
  $$ select d, metrics.crawl_age_bucket('2026-11-24', ('2026-11-24'::date - d)::timestamp at time zone 'Europe/Bucharest' + interval '12 hours')
     from unnest(array[0, 7, 8, 14, 15, 30, 31, 400]) d order by d $$,
  $$ values (0, 'within_7'), (7, 'within_7'), (8, 'within_14'), (14, 'within_14'), (15, 'within_30'), (30, 'within_30'), (31, 'older'), (400, 'older') $$,
  'F1: marginile intervalelor (7, 14 și 30 de zile intră în intervalul mai proaspăt)');
select is(metrics.crawl_age_bucket('2026-11-24', null), 'unknown', 'F1: fără dată = necunoscut, nu „peste 30 de zile”');

-- F2. Numărul de pagini pe intervale -------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is(pg_temp.st() -> 'crawl', '{"within_7": 5, "within_14": 2, "within_30": 2, "older": 1, "unknown": 1, "recent": 7}'::jsonb,
  'F2: paginile pe intervale de prospețime');
select is((pg_temp.st() -> 'summary' ->> 'total')::int, 11, 'F2: unsprezece pagini (ultima inspecție a fiecăreia)');
select is(
  (select sum((pg_temp.st() -> 'crawl' ->> k)::int)::int from unnest(array['within_7', 'within_14', 'within_30', 'older', 'unknown']) k),
  (pg_temp.st() -> 'summary' ->> 'total')::int, 'F2: intervalele, cu „necunoscut”, se adună la totalul inspectat');
select is((pg_temp.st() -> 'crawl' ->> 'recent')::int, (pg_temp.st() -> 'crawl' ->> 'within_7')::int + (pg_temp.st() -> 'crawl' ->> 'within_14')::int,
  'F2: „accesate recent” = primele două intervale (14 zile)');

-- F3. Pe fiecare pagină --------------------------------------------------------------------------------------------------
select is(pg_temp.url('/a') ->> 'crawl_bucket', 'within_7', 'F3: contează ultima inspecție a paginii, nu una mai veche');
select is((pg_temp.url('/a') ->> 'crawl_age_days')::int, 0, 'F3: accesată în ziua inspecției = 0 zile');
select is((pg_temp.url('/g') ->> 'crawl_age_days')::int, 31, 'F3: zilele pe pagină');
select is(pg_temp.url('/g') ->> 'crawl_bucket', 'older', 'F3: peste 30 de zile');
select is(pg_temp.url('/h') -> 'crawl_age_days', 'null'::jsonb, 'F3: fără dată de accesare, zilele sunt null, nu 0');
select is(pg_temp.url('/h') ->> 'crawl_bucket', 'unknown', 'F3: fără dată de accesare = necunoscut');
select is(pg_temp.url('/i') ->> 'crawl_bucket', 'within_7', 'F3: o pagină scoasă din listă se măsoară față de ultima ei inspecție');
select is(pg_temp.url('/j') ->> 'crawl_bucket', 'within_7', 'F3: ziua accesării se ia în Europe/Bucharest');
select is((pg_temp.url('/k') ->> 'crawl_age_days')::int, 0, 'F3: accesată după inspecție = 0 zile');
select ok(pg_temp.url('/a') ? 'last_crawl_time' and pg_temp.url('/a') ? 'canonical_matches' and pg_temp.url('/a') ? 'coverage_state',
  'F3: câmpurile dinainte ale paginii rămân în răspuns');

-- F4. Fără inspecții: zero pagini, nu lipsă ---------------------------------------------------------------------------------
reset role;
insert into public.source_connections (tenant_id, brand_id, provider, external_account_id)
values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'gsc', 'sc-domain:brand2a.test');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is(public.brand_index_status('20000000-0000-0000-0000-000000000021') -> 'crawl',
  '{"within_7": 0, "within_14": 0, "within_30": 0, "older": 0, "unknown": 0, "recent": 0}'::jsonb, 'F4: brand conectat, fără inspecții: toate intervalele 0');
select is(public.brand_index_status('20000000-0000-0000-0000-000000000021') -> 'inspected_on', 'null'::jsonb, 'F4: fără zi de inspecție');

-- S1. Acces ----------------------------------------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.st() $$, '42501', null, 'S1: alt client: refuzat');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select throws_ok($$ select pg_temp.st() $$, '42501', null, 'S1: alt brand al aceluiași client, fără acces la 1A: refuzat');
select is(public.brand_index_status('20000000-0000-0000-0000-000000000012') -> 'crawl',
  '{"within_7": 0, "within_14": 0, "within_30": 0, "older": 1, "unknown": 0, "recent": 0}'::jsonb, 'S1: brandul 1B își vede doar pagina lui');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((pg_temp.st() -> 'crawl' ->> 'older')::int, 1, 'S1: clientul cu acces la 1A vede intervalele, fără pagina brandului 1B');
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select pg_temp.st() $$, '42501', null, 'S1: client fără acces: refuzat');
select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_index_status('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'S1: fără autentificare: refuzat');
select throws_ok($$ select metrics.crawl_age_bucket('2026-11-24', now()) $$, '42501', null, 'S1: funcțiile din schema metrics nu sunt deschise pentru anon');

select * from finish();
rollback;
