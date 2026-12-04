-- Etapa 5, punctul 6 din planul machetei (decizia BC): sitemapurile și datele structurate din `brand_index_status`.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · brand 2A = 2000…0021
-- admin T1 = 3000…0001 · strategist T1 (acces 1A) = …0002 · account T1 (acces doar 1B) = …0003
-- client T1 cu acces la 1A = …0004 · client fără acces = …0005 · admin T2 = …0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.source_connections (tenant_id, brand_id, provider, external_account_id)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'gsc', 'sc-domain:brand1a.test'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'gsc', 'sc-domain:brand1b.test'),
       ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'gsc', 'sc-domain:brand2a.test');

create function pg_temp.src(p_brand uuid) returns uuid language sql as $$
  select id from public.source_connections where brand_id = p_brand and provider = 'gsc'
$$;
create function pg_temp.inspect(p_brand uuid, p_url text, p_day date, p_checked boolean, p_verdict text, p_types text[]) returns void language sql as $$
  insert into public.index_inspections (tenant_id, brand_id, url, url_md5, inspected_on, origin, verdict, rich_results_checked, rich_results_verdict, rich_results_types,
                                        source_id, collected_at, payload_hash, schema_version)
  select b.tenant_id, b.id, p_url, md5(p_url), p_day, 'top_page', 'PASS', p_checked, p_verdict, p_types, pg_temp.src(b.id), now(), repeat('a', 64), 't'
  from public.brands b where b.id = p_brand
$$;
create function pg_temp.a(p_path text, p_day date, p_checked boolean, p_verdict text, p_types text[]) returns void language sql as $$
  select pg_temp.inspect('20000000-0000-0000-0000-000000000011', 'https://brand1a.test' || p_path, p_day, p_checked, p_verdict, p_types)
$$;
create function pg_temp.sitemaps(p_brand uuid, p_day date, p_list jsonb) returns void language sql as $$
  insert into public.sitemap_checks (tenant_id, brand_id, checked_on, sitemaps, source_id, collected_at, payload_hash, schema_version)
  select b.tenant_id, b.id, p_day, p_list, pg_temp.src(b.id), now(), repeat('b', 64), 't' from public.brands b where b.id = p_brand
$$;

-- Brand 1A, ultima inspecție a fiecărui URL:
select pg_temp.a('/', '2026-11-17', true, 'FAIL', '{FAQ}');                       -- inspecția veche a paginii: nu contează
select pg_temp.a('/', '2026-11-24', true, 'PASS', '{Breadcrumbs,Organization}');  -- două tipuri, valide
select pg_temp.a('/produs', '2026-11-24', true, 'PASS', '{Breadcrumbs,Product snippets}');
select pg_temp.a('/blog', '2026-11-24', true, 'FAIL', '{FAQ}');                   -- detectat, cu erori
select pg_temp.a('/contact', '2026-11-24', true, null, '{}');                     -- citit, nimic detectat
select pg_temp.a('/vechi', '2026-11-10', false, null, '{}');                      -- inspecție dinaintea migrației: necunoscut
-- Alt brand al aceluiași client și brandul altui client: nu au voie să apară la 1A.
select pg_temp.inspect('20000000-0000-0000-0000-000000000012', 'https://brand1b.test/x', '2026-11-24', true, 'PASS', '{Recipe}');
select pg_temp.inspect('20000000-0000-0000-0000-000000000021', 'https://brand2a.test/y', '2026-11-24', true, 'PASS', '{Event}');

-- Sitemapurile lui 1A: o citire veche și una nouă; contează doar cea nouă.
select pg_temp.sitemaps('20000000-0000-0000-0000-000000000011', '2026-11-17', '[{"path": "https://brand1a.test/vechi.xml", "is_pending": false, "last_downloaded": "2026-11-01T08:00:00Z", "errors": 0, "warnings": 0, "urls_submitted": 3}]');
select pg_temp.sitemaps('20000000-0000-0000-0000-000000000011', '2026-11-24', '[
  {"path": "https://brand1a.test/sitemap.xml", "is_index": true, "is_pending": false, "type": "sitemap", "last_submitted": "2026-10-01T08:00:00Z", "last_downloaded": "2026-11-23T04:10:00Z", "errors": 0, "warnings": 0, "urls_submitted": 120},
  {"path": "https://brand1a.test/blog.xml", "is_index": false, "is_pending": false, "last_downloaded": "2026-11-20T04:10:00.123Z", "errors": 2, "warnings": 5, "urls_submitted": 40},
  {"path": "https://brand1a.test/nou.xml", "is_pending": true, "last_downloaded": null, "errors": null, "warnings": null, "urls_submitted": null},
  {"path": "https://brand1a.test/avertismente.xml", "is_pending": false, "last_downloaded": "2026-11-20T04:10:00Z", "errors": 0, "warnings": 1, "urls_submitted": 0},
  {"path": "https://brand1a.test/stricat.xml", "is_pending": "da", "last_downloaded": "ieri", "errors": -1, "warnings": "multe", "urls_submitted": 1.5},
  {"path": ""}, "text", {"fara": "cale"}
]');
-- 1B are o citire cu lista goală: proprietatea nu are niciun sitemap trimis.
select pg_temp.sitemaps('20000000-0000-0000-0000-000000000012', '2026-11-24', '[]');
select pg_temp.sitemaps('20000000-0000-0000-0000-000000000021', '2026-11-24', '[{"path": "https://brand2a.test/sitemap.xml", "is_pending": false, "last_downloaded": "2026-11-23T04:10:00Z", "errors": 0, "warnings": 0, "urls_submitted": 9}]');

create function pg_temp.st(p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$ select public.brand_index_status(p_brand) $$;
create function pg_temp.url(p_path text) returns jsonb language sql as $$
  select u from jsonb_array_elements(pg_temp.st() -> 'urls') u where u ->> 'url' = 'https://brand1a.test' || p_path
$$;
create function pg_temp.map(p_file text) returns jsonb language sql as $$
  select s from jsonb_array_elements(pg_temp.st() -> 'sitemaps' -> 'items') s where s ->> 'path' = 'https://brand1a.test/' || p_file
$$;

-- P1. Funcțiile pure ---------------------------------------------------------------------------------------------------
select is(metrics.sitemap_state(true, null, null, null), 'pending', 'P1: trimis și încă neprocesat');
select is(metrics.sitemap_state(true, '2026-11-01', 3, 0), 'pending', 'P1: în așteptare are întâietate față de o citire mai veche');
select is(metrics.sitemap_state(false, null, 0, 0), 'not_read', 'P1: fără nicio citire raportată');
select is(metrics.sitemap_state(null, null, null, null), 'not_read', 'P1: fără niciun câmp, tot necitit, nu „în regulă”');
select is(metrics.sitemap_state(false, '2026-11-01', 2, 5), 'errors', 'P1: erorile au întâietate față de avertismente');
select is(metrics.sitemap_state(false, '2026-11-01', 0, 1), 'warnings', 'P1: citit, doar cu avertismente');
select is(metrics.sitemap_state(false, '2026-11-01', 0, 0), 'ok', 'P1: citit, zero erori și zero avertismente raportate');
select is(metrics.sitemap_state(false, '2026-11-01', null, null), 'read', 'P1: citit, fără numere: nu se presupune zero');
select is(metrics.sitemap_state(false, '2026-11-01', 0, null), 'read', 'P1: un singur număr lipsă e tot „citit”, nu „în regulă”');
select is(metrics.sitemap_state(false, '2026-11-01', null, 4), 'warnings', 'P1: avertismentele raportate contează și fără numărul de erori');
select is(metrics.json_count('12'), 12::numeric, 'P1: număr întreg');
select is(metrics.json_count('0'), 0::numeric, 'P1: zero rămâne zero');
select is(metrics.json_count('-1'), null, 'P1: un număr negativ nu e o numărătoare');
select is(metrics.json_count('1.5'), null, 'P1: nici unul fracționar');
select is(metrics.json_count('"12"'), null, 'P1: nici un text');
select is(metrics.json_count('null'), null, 'P1: null rămâne null');
select is(metrics.json_count(null), null, 'P1: câmp absent');
select is(metrics.json_time('"2026-11-23T04:10:00Z"'), '2026-11-23 04:10:00+00'::timestamptz, 'P1: moment ISO în UTC');
select is(metrics.json_time('"2026-11-23T04:10:00.123Z"'), '2026-11-23 04:10:00.123+00'::timestamptz, 'P1: cu fracțiuni de secundă');
select is(metrics.json_time('"ieri"'), null, 'P1: un text care nu e un moment rămâne NULL, nu eroare');
select is(metrics.json_time('"2026-11-23"'), null, 'P1: o zi fără oră nu e un moment');
select is(metrics.json_time('1700000000'), null, 'P1: nici un număr');

-- P2. Datele structurate ---------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is(pg_temp.st() -> 'structured_data',
  '{"checked": 4, "detected": 3, "valid": 2, "types": [{"type": "Breadcrumbs", "urls": 2}, {"type": "FAQ", "urls": 1}, {"type": "Organization", "urls": 1}, {"type": "Product snippets", "urls": 1}]}'::jsonb,
  'P2: numărătorile sunt peste ultima inspecție a fiecărui URL; tipurile, de la cel mai des, apoi alfabetic');
select is((pg_temp.st() -> 'summary' ->> 'total')::int, 5, 'P2: cinci URL-uri inspectate; unul nu are rezultatele îmbogățite citite');
select is((pg_temp.url('/') - 'url') -> 'rich_types', '["Breadcrumbs", "Organization"]'::jsonb, 'P2: pe URL, tipurile ultimei inspecții, nu ale celei vechi');
select is(pg_temp.url('/') ->> 'rich_verdict', 'PASS', 'P2: verdictul ultimei inspecții');
select is(pg_temp.url('/blog') ->> 'rich_verdict', 'FAIL', 'P2: verdictul sursei, neschimbat');
select is(pg_temp.url('/') -> 'rich_valid', 'true'::jsonb, 'P2: PASS = valid');
select is(pg_temp.url('/blog') -> 'rich_valid', 'false'::jsonb, 'P2: alt verdict = cu probleme');
select is(pg_temp.url('/contact') -> 'rich_valid', 'null'::jsonb, 'P2: fără verdict nu e nici valid, nici invalid');
select is(pg_temp.url('/vechi') -> 'rich_valid', 'null'::jsonb, 'P2: la fel pentru o inspecție fără această citire');
select is(pg_temp.url('/contact') -> 'rich_checked', 'true'::jsonb, 'P2: citit');
select is(pg_temp.url('/contact') -> 'rich_types', '[]'::jsonb, 'P2: citit și nimic detectat = listă goală');
select is(pg_temp.url('/contact') -> 'rich_verdict', 'null'::jsonb, 'P2: fără verdict când sursa nu a detectat nimic');
select is(pg_temp.url('/vechi') -> 'rich_checked', 'false'::jsonb, 'P2: inspecția dinaintea migrației nu spune nimic despre date structurate');
select ok(not (pg_temp.st() -> 'structured_data' -> 'types') @> '[{"type": "Recipe"}]' and not (pg_temp.st() -> 'structured_data' -> 'types') @> '[{"type": "Event"}]',
  'P2: tipurile altui brand și ale altui client nu apar');

-- P3. Sitemapurile -------------------------------------------------------------------------------------------------------
select is(pg_temp.st() -> 'sitemaps' ->> 'checked_on', '2026-11-24', 'P3: ultima citire');
select is(jsonb_array_length(pg_temp.st() -> 'sitemaps' -> 'items'), 5, 'P3: cinci sitemapuri; elementele fără cale sau care nu sunt obiecte sunt lăsate afară');
select is((select jsonb_agg(s ->> 'path') from jsonb_array_elements(pg_temp.st() -> 'sitemaps' -> 'items') s),
  '["https://brand1a.test/avertismente.xml", "https://brand1a.test/blog.xml", "https://brand1a.test/nou.xml", "https://brand1a.test/sitemap.xml", "https://brand1a.test/stricat.xml"]'::jsonb,
  'P3: în ordinea adresei; sitemapul din citirea veche nu apare');
select is(pg_temp.map('sitemap.xml'),
  '{"path": "https://brand1a.test/sitemap.xml", "is_index": true, "type": "sitemap", "state": "ok", "last_submitted": "2026-10-01T08:00:00+00:00", "last_downloaded": "2026-11-23T04:10:00+00:00", "errors": 0, "warnings": 0, "urls_submitted": 120}'::jsonb,
  'P3: un sitemap citit, fără erori');
select is(pg_temp.map('blog.xml') ->> 'state', 'errors', 'P3: citit, cu erori');
select is((pg_temp.map('blog.xml') ->> 'errors')::int, 2, 'P3: numărul de erori al sursei');
select is(pg_temp.map('avertismente.xml') ->> 'state', 'warnings', 'P3: citit, cu avertismente');
select is((pg_temp.map('avertismente.xml') -> 'urls_submitted'), '0'::jsonb, 'P3: zero adrese raportate rămâne zero');
select is(pg_temp.map('nou.xml') ->> 'state', 'pending', 'P3: în așteptare');
select is(pg_temp.map('nou.xml') -> 'errors', 'null'::jsonb, 'P3: fără număr de erori = null, nu zero');
select is(pg_temp.map('nou.xml') -> 'urls_submitted', 'null'::jsonb, 'P3: fără număr de adrese = null, nu zero');
select is(pg_temp.map('nou.xml') -> 'is_index', 'null'::jsonb, 'P3: câmp absent = null');
select is(pg_temp.map('stricat.xml') - 'path', '{"is_index": null, "type": null, "state": "not_read", "last_submitted": null, "last_downloaded": null, "errors": null, "warnings": null, "urls_submitted": null}'::jsonb,
  'P3: valorile cu formă greșită devin null; funcția nu cade');

-- Lista goală e o constatare; nicio citire e o lipsă.
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(pg_temp.st('20000000-0000-0000-0000-000000000012') -> 'sitemaps', '{"checked_on": "2026-11-24", "items": []}'::jsonb, 'P3: citit, niciun sitemap trimis');
select is((pg_temp.st('20000000-0000-0000-0000-000000000012') -> 'structured_data' -> 'types'), '[{"type": "Recipe", "urls": 1}]'::jsonb, 'P3: 1B își vede doar tipurile lui');
reset role;
delete from public.sitemap_checks where brand_id = '20000000-0000-0000-0000-000000000012';
delete from public.index_inspections where brand_id = '20000000-0000-0000-0000-000000000012';
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(pg_temp.st('20000000-0000-0000-0000-000000000012') -> 'sitemaps', '{"checked_on": null, "items": []}'::jsonb, 'P3: fără nicio citire, ziua e null');
select is(pg_temp.st('20000000-0000-0000-0000-000000000012') -> 'structured_data', '{"checked": 0, "detected": 0, "valid": 0, "types": []}'::jsonb, 'P3: fără inspecții, zero verificate (interfața nu îl arată ca „niciun tip”)');
reset role;

-- P4. Compatibilitate: câmpurile de până acum rămân ---------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select ok(pg_temp.st() ?& array['connected', 'inspected_on', 'summary', 'crawl', 'urls', 'priority_urls', 'structured_data', 'sitemaps'], 'P4: toate câmpurile răspunsului');
select ok(pg_temp.url('/') ?& array['url', 'priority', 'state', 'verdict', 'coverage_state', 'last_crawl_time', 'crawl_age_days', 'crawl_bucket', 'google_canonical', 'user_canonical', 'canonical_matches', 'inspected_on', 'rich_checked', 'rich_verdict', 'rich_valid', 'rich_types'],
  'P4: toate câmpurile unui URL');
reset role;

-- P5. Acces --------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((pg_temp.st() -> 'structured_data' ->> 'checked')::int, 4, 'P5: clientul cu acces la brand vede aceleași numărători');
select is(jsonb_array_length(pg_temp.st() -> 'sitemaps' -> 'items'), 5, 'P5: și aceleași sitemapuri');
select is((select count(*)::int from public.sitemap_checks), 2, 'P5: clientul citește doar citirile brandului lui (două zile)');
select throws_ok($$ select public.brand_index_status('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P5: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_index_status('20000000-0000-0000-0000-000000000021') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P5: brandul altui client e refuzat');
select throws_ok($$ insert into public.sitemap_checks (tenant_id, brand_id, checked_on, sitemaps, source_id, collected_at, payload_hash, schema_version)
                    select tenant_id, brand_id, '2026-11-25', '[]', source_id, now(), payload_hash, 't' from public.sitemap_checks limit 1 $$, '42501', null, 'P5: clientul nu poate scrie o citire');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into public.sitemap_checks (tenant_id, brand_id, checked_on, sitemaps, source_id, collected_at, payload_hash, schema_version)
                    select tenant_id, brand_id, '2026-11-25', '[]', source_id, now(), payload_hash, 't' from public.sitemap_checks limit 1 $$, '42501', null, 'P5: nici administratorul agenției: scrie doar workerul');
select throws_ok($$ update public.sitemap_checks set sitemaps = '[]' $$, '42501', null, 'P5: nicio modificare din aplicație');
select throws_ok($$ delete from public.sitemap_checks $$, '42501', null, 'P5: nicio ștergere din aplicație');
select throws_ok($$ update public.index_inspections set rich_results_types = '{Fals}' $$, '42501', null, 'P5: nici inspecțiile nu se pot modifica din aplicație');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.sitemap_checks), 0, 'P5: clientul fără acces nu citește nimic');
select throws_ok($$ select public.brand_index_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P5: și funcția îl refuză');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select count(*)::int from public.sitemap_checks), 1, 'P5: adminul altui client vede doar citirea lui');
select is((select jsonb_agg(s ->> 'path') from jsonb_array_elements(pg_temp.st('20000000-0000-0000-0000-000000000021') -> 'sitemaps' -> 'items') s), '["https://brand2a.test/sitemap.xml"]'::jsonb, 'P5: și doar sitemapul lui');
select throws_ok($$ select public.brand_index_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P5: brandul altui client e refuzat');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select count(*) from public.sitemap_checks $$, '42501', null, 'P5: anonimul nu citește tabela');
select throws_ok($$ select public.brand_index_status('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'P5: și nu poate chema funcția');
reset role;

-- P6. Constrângeri și forma obiectelor ------------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.a('/x', '2026-11-25', false, 'PASS', '{}') $$, '23514', null, 'P6: un verdict fără citire e refuzat');
select throws_ok($$ select pg_temp.a('/x', '2026-11-25', false, null, '{FAQ}') $$, '23514', null, 'P6: tipuri fără citire, la fel');
select throws_ok($$ select pg_temp.a('/x', '2026-11-25', true, null, array[null]::text[]) $$, '23514', null, 'P6: un tip NULL în listă e refuzat');
select throws_ok($$ select pg_temp.sitemaps('20000000-0000-0000-0000-000000000012', '2026-11-26', '{"path": "x"}') $$, '23514', null, 'P6: lista de sitemapuri trebuie să fie o listă');
select throws_ok($$ select pg_temp.sitemaps('20000000-0000-0000-0000-000000000011', '2026-11-24', '[]') $$, '23505', null, 'P6: o singură citire pe zi și brand');
select throws_ok($$ insert into public.sitemap_checks (tenant_id, brand_id, checked_on, sitemaps, source_id, collected_at, payload_hash, schema_version)
                    values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', '2026-11-27', '[]', pg_temp.src('20000000-0000-0000-0000-000000000011'), now(), repeat('b', 64), 't') $$,
  '23503', null, 'P6: brandul trebuie să fie al clientului de pe rând');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'sitemap_checks'), 4, 'P6: politici explicite pe cele patru comenzi');
select ok((select relrowsecurity from pg_class where oid = 'public.sitemap_checks'::regclass), 'P6: RLS activ pe sitemap_checks');
select is((select prosecdef from pg_proc where oid = 'public.brand_index_status(uuid)'::regprocedure), false, 'P6: brand_index_status rămâne SECURITY INVOKER');
select is((select provolatile from pg_proc where oid = 'public.brand_index_status(uuid)'::regprocedure), 's', 'P6: și STABLE');

select * from finish();
rollback;
