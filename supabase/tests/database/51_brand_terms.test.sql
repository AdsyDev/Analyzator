-- Termenii de brand, cota de căutare și împărțirea brand și generic (decizia BA, migrația 20261204100000_brand_terms.sql).
-- Seed: seomonitor T1 = 5000…0010; set de competitori 1A și 1B: „Competitor 1..3”. Datele de mai jos sunt sintetice.
-- T1: admin 3000…0001 · strategist (1A) …0002 · account (1B) …0003 · client (1A) …0004 · client fără acces …0005 · admin T2 …0011
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- R. Regulile pure ---------------------------------------------------------------------------------------------------------
select is(metrics.search_text('  Urinal-Akut   PREȚ '), 'urinal akut pret', 'R1: litere mici, fără diacritice, punctuația și spațiile devin un spațiu');
select is(metrics.search_text('ȘAMPON Țară Înalt Âncă'), 'sampon tara inalt anca', 'R1: diacriticele mari se pliază la fel');
select is(metrics.search_text(' .,- '), null, 'R1: un text fără litere nu are formă');
select is(metrics.search_text(null), null, 'R1: NULL rămâne NULL');
select ok(metrics.query_has_term('Urinal akut preț', array['urinal']), 'R2: termenul apare ca un cuvânt');
select ok(metrics.query_has_term('cât costă urinalul', array['urinal']), 'R2: forma articulată se potrivește (început de cuvânt)');
select ok(metrics.query_has_term('pastile (urinal)', array['urinal']), 'R2: punctuația nu ascunde termenul');
select ok(not metrics.query_has_term('antiurinal', array['urinal']), 'R2: în interiorul altui cuvânt nu e termenul de brand');
select ok(metrics.query_has_term('urinal akut forte', array['altceva', 'urinal akut']), 'R2: ajunge un singur termen, și din mai multe cuvinte');
select ok(not metrics.query_has_term('cistita tratament', array['urinal', 'urinal akut']), 'R2: fără niciun termen, interogarea e generică');
select is(metrics.query_has_term('urinal', '{}'::text[]), null, 'R2: fără termeni nu se poate spune: NULL, nu „generic”');
select is(metrics.query_has_term('urinal', null), null, 'R2: la fel fără listă');
select is(metrics.query_has_term('???', array['urinal']), null, 'R2: o interogare fără litere nu se clasifică');

-- Date -----------------------------------------------------------------------------------------------------------------------
create temporary table ctx (k text primary key, v uuid) on commit drop;
grant all on ctx to public;
insert into public.source_connections (tenant_id, brand_id, provider, external_account_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'gsc', 'sc-domain:1a.test');
insert into ctx select 'gsc_a', id from public.source_connections where external_account_id = 'sc-domain:1a.test';

-- Cuvintele urmărite ale lui 1A. „urinal” e urmărit în două campanii (volumul nu se adună); „vechi” e arhivat.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, archived_detected_at, collected_at, payload_hash, schema_version) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '501', 'Urinal',         true,  1000, 'active',   null,  '2026-11-20 10:00+02', repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '2', '505', 'urinal',         true,   800, 'active',   null,  '2026-11-18 10:00+02', repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '502', 'Urinal  Akut',   true,   500, 'active',   null,  '2026-11-20 10:00+02', repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '503', 'Competitor Unu', false, 2000, 'active',   null,  '2026-11-21 10:00+02', repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '504', 'competitor doi', false, null, 'active',   null,  '2026-11-21 10:00+02', repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '506', 'vechi',          true,  9000, 'archived', now(), '2026-11-21 10:00+02', repeat('a', 64), 't'),
  -- Același text, pe alt brand: nu dă volum lui 1A.
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-000000000010', '3', '601', 'urinal',         true, 70000, 'active',   null,  '2026-11-21 10:00+02', repeat('a', 64), 't');

create function pg_temp.q(p_date date, p_device text, p_query text, p_page text, p_clicks numeric)
returns void language sql as $$
  insert into public.search_queries (tenant_id, brand_id, date, device, query, query_md5, page, page_md5, clicks, impressions, position, source_id, collected_at, payload_hash, source_timezone, data_state, schema_version, window_days)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', p_date, p_device, p_query, md5(p_query), p_page, md5(p_page), p_clicks, 100, 3,
          (select v from ctx where k = 'gsc_a'), now(), repeat('a', 64), 'America/Los_Angeles', 'final', 't', 1)
$$;
select pg_temp.q('2026-11-03', 'MOBILE',  'urinal',            'https://1a.test/',  12);
select pg_temp.q('2026-11-03', 'DESKTOP', 'urinal',            'https://1a.test/',   5);
select pg_temp.q('2026-11-04', 'MOBILE',  'urinal',            'https://1a.test/p',  3);
select pg_temp.q('2026-11-04', 'MOBILE',  'Urinal Akut preț',  'https://1a.test/',   4);
select pg_temp.q('2026-11-04', 'MOBILE',  'urinalul',          'https://1a.test/',   2);
select pg_temp.q('2026-11-04', 'MOBILE',  'cistita tratament', 'https://1a.test/c',  6);
select pg_temp.q('2026-11-05', 'MOBILE',  'antiurinal',        'https://1a.test/',   1);
select pg_temp.q('2026-11-05', 'MOBILE',  'fără clickuri',     'https://1a.test/',   null);
-- Altă perioadă, fără total pe zi: doar interogări.
select pg_temp.q('2026-11-20', 'MOBILE',  'urinal',            'https://1a.test/',   3);
select pg_temp.q('2026-11-20', 'MOBILE',  'cistita',           'https://1a.test/',   1);
insert into public.search_daily (tenant_id, brand_id, date, device, clicks, impressions, position, source_id, collected_at, payload_hash, source_timezone, data_state, schema_version, window_days)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', d, 'MOBILE', c, 1000, 3, (select v from ctx where k = 'gsc_a'), now(), repeat('a', 64), 'America/Los_Angeles', 'final', 't', 1
from (values ('2026-11-03'::date, 20), ('2026-11-04', 15), ('2026-11-05', 5)) x (d, c);
-- O zi în care interogările raportate adună mai mult decât totalul zilei.
select pg_temp.q('2026-11-10', 'MOBILE',  'urinal',            'https://1a.test/',   8);
select pg_temp.q('2026-11-10', 'MOBILE',  'cistita',           'https://1a.test/',   4);
insert into public.search_daily (tenant_id, brand_id, date, device, clicks, impressions, position, source_id, collected_at, payload_hash, source_timezone, data_state, schema_version, window_days)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-11-10', 'MOBILE', 10, 1000, 3, (select v from ctx where k = 'gsc_a'), now(), repeat('a', 64), 'America/Los_Angeles', 'final', 't', 1);

-- Înainte de orice termen ----------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05'), '{"connected": true, "configured": false}'::jsonb,
  'N1: fără termeni de brand, împărțirea nu se calculează');
select is(public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') -> 'channel' ->> 'status', 'unavailable', 'N2: fără termeni, cota de căutare lipsește');
select is(public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') -> 'channel' ->> 'reason', 'Brandul nu are încă termeni de brand configurați.', 'N2: cu motivul');
select is(public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05') -> 'terms_configured', 'false'::jsonb, 'N3: „Ce caută oamenii” spune că nu are termeni');
select is((select count(*)::int from jsonb_array_elements(public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05') -> 'queries') x where x -> 'is_brand' <> 'null'::jsonb), 0,
  'N3: și nu ghicește tipul niciunei interogări');
reset role;

-- W. Scrierile, prin RLS -----------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select lives_ok($$ insert into public.brand_terms (tenant_id, brand_id, competitor, term, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, '  URINAL ', '30000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, 'Urinal-Akut', '30000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, 'neurmărit', '30000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', ' Competitor 1 ', 'Competitor Unu', '30000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'Competitor 2', 'competitor doi', '30000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'Fost Competitor', 'fostul', '30000000-0000-0000-0000-000000000002') $$,
  'W1: strategistul adaugă termeni pe brandul lui');
select results_eq($$ select coalesce(competitor, '(brand)'), term from public.brand_terms order by 1, 2 $$,
  $$ values ('(brand)', 'neurmarit'), ('(brand)', 'urinal'), ('(brand)', 'urinal akut'), ('competitor 1', 'competitor unu'), ('competitor 2', 'competitor doi'), ('fost competitor', 'fostul') $$,
  'W1: termenul și numele competitorului se salvează în forma comparabilă');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'Urinal', '30000000-0000-0000-0000-000000000002') $$,
  '23505', null, 'W2: același termen o singură dată pe entitate, oricum ar fi scris');
select lives_ok($$ insert into public.brand_terms (tenant_id, brand_id, competitor, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'competitor 3', 'urinal', '30000000-0000-0000-0000-000000000002') $$,
  'W2: dar același text poate fi termenul altei entități');
select lives_ok($$ delete from public.brand_terms where competitor = 'competitor 3' $$, 'W2: și se poate șterge');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', ' a ', '30000000-0000-0000-0000-000000000002') $$,
  '23514', null, 'W3: un termen de o literă e respins');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', ' -- ', '30000000-0000-0000-0000-000000000002') $$,
  '23502', null, 'W3: un termen fără litere e respins');
select throws_ok($$ update public.brand_terms set term = 'altceva' where term = 'urinal' $$, '42501', null, 'W3: un termen nu se modifică');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'alt termen', '30000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'W4: nu poți scrie în numele altcuiva');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'alt termen', '30000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'W4: strategistul nu scrie pe un brand la care nu are acces');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'termen', '30000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'W5: account-ul nu adaugă termeni, nici pe brandul lui');
select is((select count(*)::int from public.brand_terms), 0, 'W5: și nu vede termenii altui brand');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.brand_terms), 6, 'W6: clientul citește termenii brandului lui');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'termen', '30000000-0000-0000-0000-000000000004') $$,
  '42501', null, 'W6: dar nu scrie');
delete from public.brand_terms;
select is((select count(*)::int from public.brand_terms), 6, 'W6: și nu șterge nimic');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.brand_terms), 0, 'W7: fără acces la brand, termenii nu se văd');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select count(*)::int from public.brand_terms), 0, 'W7: administratorul altui tenant nu vede nimic');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'termen', '30000000-0000-0000-0000-000000000011') $$,
  '42501', null, 'W7: și nu scrie în alt tenant');
select throws_ok($$ insert into public.brand_terms (tenant_id, brand_id, term, created_by) values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', 'termen', '30000000-0000-0000-0000-000000000011') $$,
  null, null, 'W7: nici cu tenantul lui pe brandul altuia');
reset role;
set local role anon;
select throws_ok($$ select count(*) from public.brand_terms $$, '42501', null, 'W8: anonim, fără drept pe tabelă');
reset role;

-- S. Cota de căutare -----------------------------------------------------------------------------------------------------------------
-- Brand: „urinal” 1000 (cel mai mare dintre cele două campanii, nu 1800) + „urinal akut” 500 = 1500; „neurmarit” nu contează.
-- Competitor 1: 2000. Competitor 2: termen urmărit, fără volum. Competitor 3: fără termeni. Total 3500.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
create temporary table sos on commit drop as
  select public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') as j;
create temporary table ent on commit drop as
  select e ->> 'id' as id, e ->> 'name' as name, e ->> 'kind' as kind from sos, jsonb_array_elements(j -> 'entities') e;
select is((select j - 'entities' - 'channel' from sos), '{"connected": true, "has_set": true, "set_version": 1}'::jsonb, 'S1: setul în vigoare la data cerută');
select results_eq($$ select name, kind from ent $$, $$ values ('Brand 1A', 'brand'), ('Competitor 1', 'competitor'), ('Competitor 2', 'competitor'), ('Competitor 3', 'competitor') $$,
  'S1: brandul, apoi competitorii în ordinea din set');
select is((select (j -> 'channel') - 'cells' - 'reason' from sos),
  '{"key": "search", "status": "partial", "total": 3500, "data_as_of": "2026-11-21", "min_sample": null, "rank": {"position": 2, "of": 2}}'::jsonb,
  'S2: totalul, data volumelor și locul brandului între entitățile cu volum');
select is((select j -> 'channel' ->> 'reason' from sos), 'Fără volum de căutare pentru Competitor 2, Competitor 3. Cota e calculată între brandurile cu volum.', 'S2: canalul spune cine lipsește');
select results_eq(
  $$ select e.name, (c.value ->> 'value')::numeric, round((c.value ->> 'share_pct')::numeric, 2), (c.value ->> 'included')::boolean, c.value ->> 'reason'
     from sos, jsonb_each(j -> 'channel' -> 'cells') c join ent e on e.id = c.key order by e.name $$,
  $$ values ('Brand 1A', 1500::numeric, 42.86, true, null),
            ('Competitor 1', 2000, 57.14, true, null),
            ('Competitor 2', null, null, false, 'Termenii de brand ai competitorului nu au volum de căutare.'),
            ('Competitor 3', null, null, false, 'Competitorul nu are termeni de brand configurați.') $$,
  'S3: volumul și cota fiecărei entități; fără volum, fără cotă (nu zero)');
select is(public.brand_competition_channels('20000000-0000-0000-0000-000000000011', '2026-11-01', '2026-11-30') -> 'channels' -> 1, (select j -> 'channel' from sos),
  'S4: canalul „Căutări” din Competiție e același calcul');
select is(public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-09-30'), '{"connected": true, "has_set": false}'::jsonb, 'S5: înaintea primului set, nu există cu cine compara');
select throws_ok($$ select public.brand_share_of_search('20000000-0000-0000-0000-000000000011', null) $$, '22023', null, 'S5: data e obligatorie');
reset role;
-- Fără niciun competitor cu volum, o cotă de 100 % nu spune nimic.
delete from public.brand_terms where competitor = 'competitor 1';
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') -> 'channel') - 'cells',
  '{"key": "search", "status": "unavailable", "total": null, "data_as_of": null, "min_sample": null, "rank": null, "reason": "Niciun competitor din set nu are termeni de brand cu volum de căutare."}'::jsonb,
  'S6: fără competitori cu volum, cota nu se calculează');
reset role;
insert into public.brand_terms (tenant_id, brand_id, competitor, term, created_by) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'competitor 1', 'competitor unu', '30000000-0000-0000-0000-000000000002');
-- Termenii brandului fără volum: canalul lipsește, chiar dacă un competitor are.
update public.keywords set search_volume = null where brand_id = '20000000-0000-0000-0000-000000000011' and keyword_id in ('501', '502', '505');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') -> 'channel' ->> 'reason', 'Termenii de brand nu au volum de căutare: trebuie să fie printre cuvintele urmărite în căutări.',
  'S7: fără volum pe termenii brandului, cota nu se calculează');
reset role;
update public.keywords set search_volume = 0 where brand_id = '20000000-0000-0000-0000-000000000011' and keyword_id in ('501', '502', '505');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select round((c.value ->> 'share_pct')::numeric, 2) from jsonb_each(public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') -> 'channel' -> 'cells') c
           where c.key = '20000000-0000-0000-0000-000000000011'), 0::numeric, 'S8: volum zero măsurat e cotă zero, nu lipsă');
reset role;
update public.keywords set search_volume = 1000 where brand_id = '20000000-0000-0000-0000-000000000011' and keyword_id = '501';
update public.keywords set search_volume = 800 where brand_id = '20000000-0000-0000-0000-000000000011' and keyword_id = '505';
update public.keywords set search_volume = 500 where brand_id = '20000000-0000-0000-0000-000000000011' and keyword_id = '502';

-- B. Brand și generic ------------------------------------------------------------------------------------------------------------------
-- 3–5 nov.: total 40. De brand: „urinal” 20, „Urinal Akut preț” 4, „urinalul” 2 = 26. Generice: „cistita tratament” 6, „antiurinal” 1 = 7.
-- Nespecificat: 40 − 33 = 7. Interogarea fără clickuri raportate e numărată ca interogare, nu ca zero clickuri în plus.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05'),
  '{"connected": true, "configured": true, "terms": 3, "total_clicks": 40,
    "brand": {"clicks": 26, "queries": 3, "share": 65.00}, "generic": {"clicks": 7, "queries": 3, "share": 17.50}, "unspecified": {"clicks": 7, "share": 17.50}}'::jsonb,
  'B1: clickurile de brand, generice și nespecificate, cu ponderile din total');
select is(public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-10', '2026-11-10'),
  '{"connected": true, "configured": true, "terms": 3, "total_clicks": 10,
    "brand": {"clicks": 8, "queries": 1, "share": 66.67}, "generic": {"clicks": 4, "queries": 1, "share": 33.33}, "unspecified": {"clicks": 0, "share": 0.00}}'::jsonb,
  'B2: când interogările adună mai mult decât totalul, nespecificatul e zero și ponderile se raportează la suma lor');
select is(public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-20', '2026-11-20'),
  '{"connected": true, "configured": true, "terms": 3, "total_clicks": null,
    "brand": {"clicks": 3, "queries": 1, "share": 75.00}, "generic": {"clicks": 1, "queries": 1, "share": 25.00}, "unspecified": {"clicks": null, "share": null}}'::jsonb,
  'B3: fără totalul zilei, nespecificatul rămâne necunoscut (null), nu zero');
select is(public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-08-01', '2026-08-31'),
  '{"connected": true, "configured": true, "terms": 3, "total_clicks": null,
    "brand": {"clicks": null, "queries": 0, "share": null}, "generic": {"clicks": null, "queries": 0, "share": null}, "unspecified": {"clicks": null, "share": null}}'::jsonb,
  'B4: o perioadă fără date nu are zerouri');
select throws_ok($$ select public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-05', '2026-11-03') $$, '22023', null, 'B5: perioadă inversată, respinsă');
select results_eq(
  $$ select x ->> 'query', (x ->> 'is_brand')::boolean from jsonb_array_elements(public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05') -> 'queries') x order by lower(x ->> 'query') collate "C" $$,
  $$ values ('antiurinal', false), ('cistita tratament', false), ('fără clickuri', false), ('urinal', true), ('Urinal Akut preț', true), ('urinalul', true) $$,
  'B6: „Ce caută oamenii” marchează fiecare interogare cu aceeași regulă');
select is(public.brand_search_queries('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05') -> 'terms_configured', 'true'::jsonb, 'B6: și spune că brandul are termeni');
reset role;

-- T. Lista de întreținut ---------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
create temporary table st on commit drop as select public.brand_terms_status('20000000-0000-0000-0000-000000000011') as j;
select is((select j - 'entities' from st), '{"can_edit": true, "tracking_connected": true, "has_set": true}'::jsonb, 'T1: strategistul poate edita');
select results_eq(
  $$ select e ->> 'name', e ->> 'key', e ->> 'kind', (e ->> 'in_set')::boolean, jsonb_array_length(e -> 'terms') from st, jsonb_array_elements(j -> 'entities') with ordinality as t (e, n) order by n $$,
  $$ values ('Brand 1A', null, 'brand', true, 3), ('Competitor 1', 'competitor 1', 'competitor', true, 1), ('Competitor 2', 'competitor 2', 'competitor', true, 1),
            ('Competitor 3', 'competitor 3', 'competitor', true, 0), ('fost competitor', 'fost competitor', 'competitor', false, 1) $$,
  'T2: brandul, competitorii din set și, la sfârșit, termenii rămași de la un competitor scos din set');
select results_eq(
  $$ select x ->> 'term', (x ->> 'tracked')::boolean, (x ->> 'volume')::numeric from st, jsonb_array_elements(j -> 'entities' -> 0 -> 'terms') x order by 1 $$,
  $$ values ('neurmarit', false, null::numeric), ('urinal', true, 1000), ('urinal akut', true, 500) $$,
  'T3: fiecare termen spune dacă e urmărit și ce volum are');
select is((select (j -> 'entities' -> 2 -> 'terms' -> 0) - 'id' from st), '{"term": "competitor doi", "tracked": true, "volume": null}'::jsonb, 'T3: urmărit, fără volum: volumul rămâne null');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_terms_status('20000000-0000-0000-0000-000000000012') -> 'can_edit', 'false'::jsonb, 'T4: account-ul vede lista brandului lui, fără drept de editare');
select throws_ok($$ select public.brand_terms_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'T4: nu și pe a altui brand');
select is(public.brand_search_split('20000000-0000-0000-0000-000000000012', '2026-11-03', '2026-11-05'), '{"connected": false}'::jsonb, 'T4: fără sursa de căutări conectată, împărțirea spune „neconectat”');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.brand_terms_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Termenii de brand sunt disponibili doar echipei agenției', 'T5: clientul nu are lista de întreținut');
reset role;

-- A. Acces și atribute -------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A1: fără acces la brand, cota e refuzată');
select throws_ok($$ select public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A1: la fel împărțirea');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A2: administratorul altui tenant e refuzat');
select throws_ok($$ select public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A2: la fel împărțirea');
select throws_ok($$ select public.brand_terms_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A2: și lista de întreținut');
select is((select count(*)::int from private.search_share('20000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000011') s where s.terms > 0 or s.kind = 'competitor'), 0,
  'A2: helperul apelat direct nu scoate nimic din alt tenant (RLS)');
reset role;
set local role anon;
select throws_ok($$ select public.brand_share_of_search('20000000-0000-0000-0000-000000000011', '2026-11-30') $$, '42501', null, 'A3: anonim, fără drept de execuție');
select throws_ok($$ select public.brand_search_split('20000000-0000-0000-0000-000000000011', '2026-11-03', '2026-11-05') $$, '42501', null, 'A3: la fel împărțirea');
select throws_ok($$ select public.brand_terms_status('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'A3: și lista');
reset role;
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('brand_share_of_search', 'brand_search_split', 'brand_terms_status') and not p.prosecdef and p.provolatile = 's'), 3,
  'A4: cele trei funcții sunt SECURITY INVOKER și STABLE');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'metrics' and p.proname in ('search_text', 'query_has_term') and p.provolatile = 'i'), 2, 'A4: regulile din metrics sunt funcții pure (IMMUTABLE)');

select * from finish();
rollback;
