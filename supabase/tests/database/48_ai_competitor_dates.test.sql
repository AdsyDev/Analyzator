-- Decizia AW: prezențele concurenților din răspunsurile AI stau în ziua în care a fost măsurat brandul, iar share of voice
-- are observație doar unde există ambele părți.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 = 1000…0002 · brand 2A = 2000…0021
-- Seed: seomonitor T1 = 5000…0010; fiecare brand are setul v1 din 2026-10-01, cu Competitor 1..3 (competitor1..3.test).
-- client T1 (acces 1A) = 3000…0004 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici. Ritmul din producție: brandul e măsurat marțea (D), colectarea rulează marțea
-- următoare și cere intervalul până luni (E = D + 6), cu o fereastră de 35 de zile.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id)
values ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000002', null, 'seomonitor', 'acc-t2-aw'),
       -- De la decizia CF, răspunsurile AI ale unui brand sunt conectate prin proiectul lui SE Visible (sau prin date deja
       -- colectate); conexiunea de mai sus rămâne doar proveniența observațiilor lui 2A.
       ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'sevisible', 'project-2a-aw');

create temporary table d (k text primary key, day date) on commit drop;
grant all on d to public;
insert into d values ('d1', current_date - 13), ('e1', current_date - 7), ('e1b', current_date - 8), ('d2', current_date - 6), ('e2', current_date), ('old', current_date - 60);
create function pg_temp.day(p text) returns date language sql as $$ select day from d where k = p $$;

create function pg_temp.o(p_brand uuid, p_domain text, p_keyword int, p_day date, p_own boolean default false, p_present boolean default true,
                          p_window int default 35, p_engine text default 'openai') returns void language sql as $$
  insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, device, keyword_id, crawl_at, observed_domain, is_own_brand, present, status,
                                            attributed_group_id, mapping_version, collected_at, payload_hash, schema_version, window_days)
  select b.tenant_id, b.id, case when b.tenant_id = '10000000-0000-0000-0000-000000000001' then '50000000-0000-0000-0000-000000000010'::uuid else '50000000-0000-0000-0000-0000000000a2'::uuid end,
         '1', p_engine, case when p_engine = 'google_ai_overview' then 'desktop' else 'none' end, p_keyword::text, p_day, p_domain, p_own, p_present,
         case when p_present then 'brand_present' else 'brand_absent' end, '7', 1, now(), repeat('a', 64), 't', case when p_own then 7 else p_window end
  from public.brands b where b.id = p_brand
$$;
create function pg_temp.days_of(p_brand uuid, p_domain text, p_engine text default 'openai') returns date[] language sql as $$
  select coalesce(array_agg(distinct o.crawl_at order by o.crawl_at), '{}') from public.ai_brand_observations o
  where o.brand_id = p_brand and o.observed_domain = p_domain and o.engine = p_engine
$$;
create function pg_temp.point(p_day date, p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$
  select p -> 'value' from jsonb_array_elements(public.brand_metric_trends(p_brand, array['ai_sov'], current_date - 19, current_date) -> 0 -> 'points') p
  where (p ->> 'date')::date = p_day
$$;
create function pg_temp.points(p_brand uuid default '20000000-0000-0000-0000-000000000011') returns int language sql as $$
  select count(*)::int from jsonb_array_elements(public.brand_metric_trends(p_brand, array['ai_sov'], current_date - 19, current_date) -> 0 -> 'points') p
  where p -> 'value' <> 'null'::jsonb
$$;
create function pg_temp.sov(p_field text, p_brand uuid default '20000000-0000-0000-0000-000000000011') returns text language sql as $$
  select public.brand_metrics(p_brand, array['ai_sov'], current_date - 19, current_date) -> 'data' -> 0 ->> p_field
$$;

-- 1A, măsurarea D1: brandul apare la 3 din 4 întrebări. Colectarea E1 aduce concurenții: Competitor 1 la o întrebare,
-- Competitor 2 la două, Competitor 3 nicăieri (rând cu `present = false`), un domeniu din afara setului la una.
select pg_temp.o('20000000-0000-0000-0000-000000000011', '1a.test', k, pg_temp.day('d1'), true, k <= 3) from generate_series(1, 4) k;
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor1.test', 1, pg_temp.day('e1'));
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor2.test', k, pg_temp.day('e1')) from generate_series(1, 2) k;
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor3.test', 1, pg_temp.day('e1'), false, false);
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'altul.test', 1, pg_temp.day('e1'));
-- O întrebare la care brandul nu are rang (9): se aliniază după motor.
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor3.test', 9, pg_temp.day('e1'), false, false);
-- O colectare mai veche a aceleiași măsurări (E1b): Competitor 1 nu apărea încă la întrebarea 1.
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor1.test', 1, pg_temp.day('e1b'), false, false);
-- Măsurarea D2: brandul la 1 din 4. Colectarea E2: Competitor 1 la trei întrebări.
select pg_temp.o('20000000-0000-0000-0000-000000000011', '1a.test', k, pg_temp.day('d2'), true, k <= 1) from generate_series(1, 4) k;
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor1.test', k, pg_temp.day('e2')) from generate_series(1, 3) k;
-- Ce nu are voie să se miște: un motor pe care brandul nu e măsurat, o colectare fără nicio măsurare în fereastră,
-- o observație cu ziua ei (`window_days = 1`) și rezumatele AI din căutare (au data lor).
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor1.test', 1, pg_temp.day('e1'), false, true, 35, 'gemini');
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor1.test', 1, pg_temp.day('old'));
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'zi.test', 1, pg_temp.day('e1'), false, true, 1);
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor1.test', 1, pg_temp.day('e1'), false, true, 35, 'google_ai_overview');
-- 1B: concurenți colectați, brandul nemăsurat. Nu împrumută zilele lui 1A (același client).
select pg_temp.o('20000000-0000-0000-0000-000000000012', 'competitor1.test', 1, pg_temp.day('e1'));
-- 2A (alt client): măsurat cu o zi după 1A. Concurenții lui merg pe ziua lui, nu pe a lui 1A.
select pg_temp.o('20000000-0000-0000-0000-000000000021', '2a.test', 1, pg_temp.day('d1') + 1, true, true);
select pg_temp.o('20000000-0000-0000-0000-000000000021', 'competitor1.test', 1, pg_temp.day('e1'));

-- B0. Înainte de realiniere: nicio zi nu are și brandul, și concurenții ---------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.points(), 0, 'B0: cu brandul și concurenții în zile diferite, share of voice nu are niciun punct');
select is(pg_temp.point(pg_temp.day('e1')), 'null'::jsonb, 'B0: ziua doar cu concurenți nu e 0 %');
select is(pg_temp.point(pg_temp.day('d1')), 'null'::jsonb, 'B0: ziua doar cu brandul nu e 100 %');
select is(pg_temp.sov('value'), null, 'B0: nici pe perioadă nu există valoare');
select isnt(pg_temp.sov('status'), 'ok', 'B0: starea pe perioadă nu e „ok”');
reset role;

-- R1. Realinierea -------------------------------------------------------------------------------------------------------
select is(private.ai_brand_measured_at('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'openai', '1', pg_temp.day('e1'), 35), pg_temp.day('d1'),
  'R1: ultima măsurare a brandului dinaintea colectării, pe același cuvânt-cheie');
select is(private.ai_brand_measured_at('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'openai', '9', pg_temp.day('e1'), 35), pg_temp.day('d1'),
  'R1: fără rang pe cuvântul-cheie, ultima măsurare pe același motor');
select is(private.ai_brand_measured_at('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'openai', '1', pg_temp.day('e2'), 35), pg_temp.day('d2'),
  'R1: colectarea următoare se leagă de măsurarea următoare');
select is(private.ai_brand_measured_at('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'openai', '1', pg_temp.day('e1'), 5), null,
  'R1: o măsurare din afara ferestrei colectării nu se folosește');
select is(private.ai_brand_measured_at('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'gemini', '1', pg_temp.day('e1'), 35), null,
  'R1: alt motor, fără măsurare: fără zi');
select is(private.ai_brand_measured_at('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', 'openai', '1', pg_temp.day('e1'), 35), null,
  'R1: brandul cerut cu alt client nu întoarce nimic');

create temporary table before_own on commit drop as
  select id, crawl_at from public.ai_brand_observations where is_own_brand;

-- 1A: 6 rânduri din E1 (cel din E1b e șters ca depășit, nu mutat) + 3 din E2; 2A: 1.
select is(private.ai_realign_competitor_dates(), 10, 'R1: zece prezențe mutate pe ziua măsurării brandului');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000011', 'competitor2.test'), array[pg_temp.day('d1')], 'R1: Competitor 2 stă în ziua primei măsurări');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000011', 'competitor1.test'), array[pg_temp.day('old'), pg_temp.day('d1'), pg_temp.day('d2')],
  'R1: Competitor 1 stă în zilele celor două măsurări; colectarea fără măsurare în fereastră rămâne unde era');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000011', 'altul.test'), array[pg_temp.day('d1')], 'R1: se mută și domeniile din afara setului (setul se poate schimba)');
select is((select count(*)::int from public.ai_brand_observations o where o.brand_id = '20000000-0000-0000-0000-000000000011' and o.observed_domain = 'competitor3.test' and o.keyword_id = '9'
            and o.crawl_at = pg_temp.day('d1')), 1, 'R1: întrebarea fără rang al brandului a mers pe ziua motorului');
select results_eq(
  $$ select o.present from public.ai_brand_observations o where o.brand_id = '20000000-0000-0000-0000-000000000011' and o.engine = 'openai'
       and o.observed_domain = 'competitor1.test' and o.keyword_id = '1' and o.crawl_at = pg_temp.day('d1') $$,
  $$ values (true) $$, 'R1: din două colectări ale aceleiași măsurări rămâne cea mai recentă, o singură dată');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000011', 'competitor1.test', 'gemini'), array[pg_temp.day('e1')], 'R1: motorul fără măsurare a brandului nu se mută');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000011', 'zi.test'), array[pg_temp.day('e1')], 'R1: o observație cu ziua ei (window_days = 1) nu se mută');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000011', 'competitor1.test', 'google_ai_overview'), array[pg_temp.day('e1')], 'R1: rezumatele AI din căutare nu se mută');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000012', 'competitor1.test'), array[pg_temp.day('e1')], 'R1: 1B nu împrumută zilele lui 1A');
select is(pg_temp.days_of('20000000-0000-0000-0000-000000000021', 'competitor1.test'), array[pg_temp.day('d1') + 1], 'R1: 2A merge pe ziua lui, nu pe a altui client');
select is_empty($$ select o.id from public.ai_brand_observations o join before_own b on b.id = o.id where o.crawl_at <> b.crawl_at $$, 'R1: rândurile brandului nu se ating');
select is((select count(*)::int from public.ai_brand_observations where is_own_brand), (select count(*)::int from before_own), 'R1: niciun rând al brandului șters');
select is((select max(window_days)::int from public.ai_brand_observations where brand_id = '20000000-0000-0000-0000-000000000011' and observed_domain = 'competitor2.test'), 35,
  'R1: fereastra cererii rămâne notată pe rând');
select is(private.ai_realign_competitor_dates(), 0, 'R1: a doua rulare nu mai mută nimic');

-- V1. Share of voice după realiniere ----------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.points(), 2, 'V1: un punct pe fiecare măsurare a brandului');
-- D1: brandul 3; Competitor 1 o dată, Competitor 2 de două ori; domeniul din afara setului nu intră. 3 din 6.
select is((pg_temp.point(pg_temp.day('d1')) #>> '{}')::numeric, 50::numeric, 'V1: prima măsurare: 3 din 6');
-- D2: brandul 1; Competitor 1 de trei ori. 1 din 4.
select is((pg_temp.point(pg_temp.day('d2')) #>> '{}')::numeric, 25::numeric, 'V1: a doua măsurare: 1 din 4');
select is(pg_temp.point(pg_temp.day('e1')), 'null'::jsonb, 'V1: ziua colectării nu mai are punct');
select is(pg_temp.point(pg_temp.day('e2')), 'null'::jsonb, 'V1: nici ziua ultimei colectări');
select is(pg_temp.sov('numerator')::int, 4, 'V1: pe perioadă, prezențele brandului din cele două măsurări');
select is(pg_temp.sov('denominator')::int, 10, 'V1: pe perioadă, brandul și concurenții din set, din aceleași două măsurări');
select is(pg_temp.sov('value')::numeric, 40::numeric, 'V1: valoarea pe perioadă e raportul totalurilor');
select is(pg_temp.sov('data_as_of'), pg_temp.day('d2')::text, 'V1: „date până la” e ultima măsurare a brandului, nu ziua colectării');
reset role;

-- V2. O măsurare a brandului fără concurenți colectați nu dă 100 % ---------------------------------------------------------------
select pg_temp.o('20000000-0000-0000-0000-000000000011', '1a.test', k, current_date - 1, true, true) from generate_series(1, 4) k;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.point(current_date - 1), 'null'::jsonb, 'V2: brandul măsurat, concurenții încă necolectați: lipsă, nu 100 %');
select is(pg_temp.sov('denominator')::int, 10, 'V2: măsurarea fără concurenți nu intră nici în totalul perioadei');
reset role;
-- Un concurent colectat, dar absent peste tot (`present = false`), e totuși o măsurare: cota brandului e 100 % pe drept.
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'competitor1.test', 1, current_date - 1, false, false);
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((pg_temp.point(current_date - 1) #>> '{}')::numeric, 100::numeric, 'V2: concurenții măsurați și absenți: 100 % e o valoare reală');
reset role;

-- V3. Izolare și permisiuni ----------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_metric_trends('20000000-0000-0000-0000-000000000011', array['ai_sov'], current_date - 19, current_date) $$, '42501', null,
  'V3: administratorul altui client nu citește seria lui 1A');
select is(pg_temp.points('20000000-0000-0000-0000-000000000021'), 1, 'V3: 2A are punctul lui, din datele lui');
reset role;
select ok(not has_function_privilege('authenticated', 'private.ai_realign_competitor_dates()', 'execute'), 'V3: authenticated nu poate rula realinierea');
select ok(not has_function_privilege('anon', 'private.ai_realign_competitor_dates()', 'execute'), 'V3: nici anon');
select ok(not has_function_privilege('authenticated', 'private.ai_brand_measured_at(uuid, uuid, text, text, date, integer)', 'execute'), 'V3: authenticated nu poate citi ziua măsurării direct');
select ok(not has_function_privilege('anon', 'private.ai_brand_measured_at(uuid, uuid, text, text, date, integer)', 'execute'), 'V3: nici anon');

select * from finish();
rollback;
