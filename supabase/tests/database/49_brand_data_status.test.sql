-- Decizia AY (etapa 4): `brand_data_status`, ecranul „Starea datelor”. Date SINTETICE, doar aici.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · 1B = …0012 · T2 = 1000…0002 · brand 2A = 2000…0021
-- admin T1 = 3000…01 · strategist T1 (acces 1A) = …02 · account T1 (acces 1B) = …03 · client T1 (acces 1A) = …04
-- client fără acces = …05 · admin T2 = …11
-- Seed: ga4 1A = 5000…0011, clarity 1A = …0031, seranking 1A = …0061, sevisible 1A = …0071; fără cheie și fără date.
-- 5000…0010 e conexiunea veche (SEOmonitor, oprit prin decizia CF): doar proveniența rândurilor de poziții și AI de mai jos.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Ziua de azi la București, ca în funcție (regula 9).
create function pg_temp.t(p_back integer default 0) returns date language sql as $$ select (now() at time zone 'Europe/Bucharest')::date - p_back $$;
create function pg_temp.s(p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$ select public.brand_data_status(p_brand) $$;
create function pg_temp.ch(p_key text, p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$
  select c from jsonb_array_elements(pg_temp.s(p_brand) -> 'channels') c where c ->> 'key' = p_key
$$;
create function pg_temp.issue(p_code text, p_key text default null, p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$
  select i from jsonb_array_elements(pg_temp.s(p_brand) -> 'issues') i where i ->> 'code' = p_code and (p_key is null or i ->> 'key' = p_key)
$$;
create function pg_temp.run(p_source text, p_status text, p_minutes_ago integer, p_errors jsonb default '[]', p_brand uuid default '20000000-0000-0000-0000-000000000011') returns void language sql as $$
  insert into public.sync_runs (tenant_id, brand_id, source, period_start, period_end, status, rows_written, errors, started_at, finished_at, created_at)
  select b.tenant_id, b.id, p_source, pg_temp.t(35), pg_temp.t(1), p_status::public.sync_status, 1, p_errors,
         now() - make_interval(mins => p_minutes_ago), now() - make_interval(mins => p_minutes_ago), now() - make_interval(mins => p_minutes_ago)
  from public.brands b where b.id = p_brand
$$;

-- Seed-ul are câte o rulare GA4 reușită pe fiecare brand, cu momentul încărcării lui. O mutăm cu 40 de zile în urmă, ca ordinea
-- rulărilor din acest test să nu depindă de ceas.
update public.sync_runs set started_at = now() - interval '40 days', finished_at = now() - interval '40 days', created_at = now() - interval '40 days';

-- ===== Starea din seed: nimic conectat, nimic inventat ================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(jsonb_array_length(pg_temp.s() -> 'channels'), 10, 'S1: zece rânduri, câte unul pe canal și sursă');
select is(pg_temp.s() -> 'summary' ->> 'tracked', '0', 'S1: fără surse conectate, niciun canal urmărit');
select is(pg_temp.s() -> 'summary' -> 'coverage_mean', 'null'::jsonb, 'S1: fără canale urmărite, acoperirea medie e null, nu zero');
select is(pg_temp.ch('ga4') ->> 'state', 'not_connected', 'S1: GA4 fără cheie → not_connected');
select is(pg_temp.ch('ga4') -> 'coverage', 'null'::jsonb, 'S1: un canal neconectat nu are acoperire (null, nu zero)');
select is(jsonb_array_length(pg_temp.s() -> 'issues'), 1, 'S1: canalele neconectate stau într-un singur element');
select is(jsonb_array_length(pg_temp.issue('not_connected') -> 'items'), 10, 'S1: elementul le numește pe toate zece');
select is((select i ->> 'reason' from jsonb_array_elements(pg_temp.issue('not_connected') -> 'items') i where i ->> 'key' = 'gsc'), 'no_connection', 'S1: cu motivul fiecăruia');
select is((pg_temp.s() -> 'window' ->> 'to')::date, pg_temp.t(1), 'S1: fereastra se încheie ieri');
select is((pg_temp.s() -> 'window' ->> 'from')::date, pg_temp.t(28), 'S1: și are 28 de zile');
select is((pg_temp.s() -> 'summary' ->> 'definitions_total')::int, (select count(*)::int from public.metric_definitions_current), 'S1: numărul definițiilor curente din registru');
select is((pg_temp.s() -> 'summary' ->> 'definitions_draft')::int, (select count(*)::int from public.metric_definitions_current where lifecycle = 'draft'),
  'S1: dintre care provizorii (lifecycle = draft)');
select ok((pg_temp.s() -> 'summary' ->> 'definitions_draft')::int > 0, 'S1: registrul chiar are definiții provizorii (sanity)');
reset role;

-- ===== Date sintetice pe 1A ==========================================================================================================

insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id, credential_status, vault_secret_id) values
  ('50000000-0000-0000-0000-0000000000e9', '10000000-0000-0000-0000-000000000001', null, 'google_service_account', 'sa-ay', 'valid', gen_random_uuid()),
  -- Cheia SE Ranking a clientului: una singură, pentru poziții și pentru răspunsurile AI (SE Visible).
  ('50000000-0000-0000-0000-0000000000ea', '10000000-0000-0000-0000-000000000001', null, 'seranking_account', 'sr-ay', 'valid', gen_random_uuid());
update public.source_connections set credential_status = 'valid', vault_secret_id = gen_random_uuid()
where id = '50000000-0000-0000-0000-000000000031';

-- Trafic pe site: zilele −20 … −1, fără două. 18 zile din 28; o rulare reușită acum două ore.
insert into public.web_daily (tenant_id, brand_id, date, channel_group, source_medium, landing_page, landing_page_md5, sessions, source_id, collected_at, payload_hash, source_timezone, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', d::date, 'Direct', '(direct) / (none)', '/', md5('/'), 10,
       '50000000-0000-0000-0000-000000000011', now(), repeat('a', 64), 'Europe/Bucharest', 'test'
from generate_series(pg_temp.t(20), pg_temp.t(1), interval '1 day') d
where d::date not in (pg_temp.t(5), pg_temp.t(6));
select pg_temp.run('ga4', 'succeeded', 120);

-- Comportament pe site: zilele −15 … −10 (toleranță de o zi) → întârziat. 6 zile din 28.
insert into public.clarity_daily (tenant_id, brand_id, date, dimension, dimension_value, sessions, source_id, collected_at, payload_hash, window_days, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', d::date, 'all', 'all', 5, '50000000-0000-0000-0000-000000000031', now(), repeat('a', 64), 1, 't'
from generate_series(pg_temp.t(15), pg_temp.t(10), interval '1 day') d;
select pg_temp.run('clarity', 'succeeded', 60 * 24 * 9);

-- Poziții în căutări: zilele −3 … −1. 3 zile din 28.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '101', 'cuvânt sintetic', false, 900, 'active', now(), repeat('a', 64), 't');
insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, url, rank, rank_status, keyword_status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version, window_days)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '101', 'mobile', d::date, '1a.test', null, 4, 'ranked', 'active', '7', 1, now(), repeat('a', 64), 't', 1
from generate_series(pg_temp.t(3), pg_temp.t(1), interval '1 day') d;

-- Răspunsuri AI: ChatGPT măsurat în zilele −2 și −9 (două săptămâni din patru), Gemini în −2; o eroare tehnică în −16 nu contează.
insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, keyword_id, crawl_at, my_brand_present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'openai', 'ai_search', 'k1', pg_temp.t(2), true, 'brand_present', '7', 1, now(), repeat('c', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'openai', 'ai_search', 'k1', pg_temp.t(9), false, 'brand_absent', '7', 1, now(), repeat('c', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'gemini', 'ai_search', 'k1', pg_temp.t(2), false, 'brand_absent', '7', 1, now(), repeat('c', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'perplexity', 'ai_search', 'k1', pg_temp.t(16), null, 'technical_error', '7', 1, now(), repeat('c', 64), 't');
-- Ultima rulare a colectării: parțială, cu un cod de eroare și un mesaj al furnizorului care nu are voie să iasă.
select pg_temp.run('sevisible', 'partial', 30, '[{"code":"ai_engines_unknown","dimension":"ais","message":"text de la furnizor"},{"code":"parser_unknown_field"}]');
-- Pozițiile au colectarea lor, separată (decizia CF): și ea parțială.
select pg_temp.run('seranking', 'partial', 31, '[{"code":"keywords_truncated"}]');

-- Publicitate, Meta Ads: fișier importat ieri, zilele −10 … −4. 7 zile din 28, toleranță 14 → la zi.
insert into public.import_batches (id, tenant_id, brand_id, source, file_sha256, status, rows_accepted, uploaded_by, confirmed_by, confirmed_at, currency, timezone) values
  ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'meta_ads', repeat('4', 64), 'imported', 7,
   '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000001', now() - interval '1 day', 'RON', 'Europe/Bucharest');
insert into public.paid_daily (tenant_id, brand_id, source, campaign_id, date, spend, currency, import_batch_id, row_number, collected_at, payload_hash, source_timezone, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'meta_ads', 'C1', d::date, 10, 'RON', '60000000-0000-0000-0000-0000000000c1', 1, now(), repeat('a', 64), 'UTC', 'csv-1'
from generate_series(pg_temp.t(10), pg_temp.t(4), interval '1 day') d;

-- Publicitate, Google Ads: nicio dată, dar colectarea a eșuat de două ori la rând.
select pg_temp.run('google_ads', 'failed', 200, '[{"code":"access_denied"}]');
select pg_temp.run('google_ads', 'failed', 100, '[{"code":"access_denied"}]');

-- Mențiuni: fișier importat acum 20 de zile (toleranță 14), cu o mențiune de atunci.
insert into public.import_batches (id, tenant_id, brand_id, source, file_sha256, status, rows_accepted, uploaded_by, confirmed_by, confirmed_at) values
  ('60000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable_listening', repeat('5', 64), 'imported', 1,
   '30000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000001', now() - interval '20 days');
insert into public.mentions (tenant_id, brand_id, native_id, url, published_at, import_batch_id, row_number, collected_at, payload_hash, source_timezone, schema_version) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'ay-1', 'https://exemplu.test/1', now() - interval '21 days', '60000000-0000-0000-0000-0000000000c2', 1, now(), repeat('b', 64), 'UTC', 'csv-1');

-- ===== Canalele ======================================================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');

select is(pg_temp.ch('ga4') ->> 'state', 'current', 'C1: trafic cu date până ieri → la zi');
select is((pg_temp.ch('ga4') ->> 'data_as_of')::date, pg_temp.t(1), 'C1: date până la = ultima zi cu date');
select is((pg_temp.ch('ga4') ->> 'covered')::int, 18, 'C1: 18 zile cu date în fereastră (două lipsesc)');
select is((pg_temp.ch('ga4') ->> 'expected')::int, 28, 'C1: din 28');
select is((pg_temp.ch('ga4') ->> 'coverage')::numeric, round(18 / 28.0, 4), 'C1: acoperire = zile cu date / 28');
select is(pg_temp.ch('ga4') ->> 'coverage_unit', 'day', 'C1: în zile');
select is(pg_temp.ch('ga4') ->> 'last_import_method', 'api', 'C1: ultimul import a venit prin colectare');
select isnt(pg_temp.ch('ga4') -> 'last_import_at', 'null'::jsonb, 'C1: cu momentul lui');

select is(pg_temp.ch('clarity') ->> 'state', 'delayed', 'C2: date mai vechi decât ieri minus toleranța → întârziat');
select is((pg_temp.ch('clarity') ->> 'data_as_of')::date, pg_temp.t(10), 'C2: date până la');
select is((pg_temp.ch('clarity') ->> 'covered')::int, 6, 'C2: 6 zile în fereastră');
select is((pg_temp.issue('delayed', 'clarity') ->> 'grace_days')::int, 1, 'C2: problema „întârziat” poartă toleranța canalului');

select is(pg_temp.ch('rank') ->> 'state', 'current', 'C3: poziții la zi');
select is((pg_temp.ch('rank') ->> 'covered')::int, 3, 'C3: 3 zile cu poziții');
select is(pg_temp.ch('rank') ->> 'source', 'seranking', 'C3: sursa pozițiilor e SE Ranking');
select is(pg_temp.ch('ai') ->> 'source', 'sevisible', 'C4: sursa răspunsurilor AI e SE Visible');

select is(pg_temp.ch('ai') ->> 'state', 'current', 'C4: răspunsuri AI măsurate acum două zile → la zi');
select is((pg_temp.ch('ai') ->> 'data_as_of')::date, pg_temp.t(2), 'C4: date până la = ultima măsurare validă, nu ultima zi cu poziții');
select is(pg_temp.ch('ai') ->> 'coverage_unit', 'week', 'C4: acoperirea se numără în săptămâni');
select is((pg_temp.ch('ai') ->> 'covered')::int, 2, 'C4: două săptămâni cu măsurare (eroarea tehnică nu contează)');
select is((pg_temp.ch('ai') ->> 'expected')::int, 4, 'C4: din patru');
select is((pg_temp.ch('ai') ->> 'coverage')::numeric, 0.5, 'C4: 50 %');
select is(pg_temp.issue('ai_engines_missing') -> 'engines', '["perplexity", "google_ai_overview"]'::jsonb,
  'C4: platformele AI fără niciun răspuns valid în fereastră sunt numite');

select is(pg_temp.ch('ai') ->> 'last_run_status', 'partial', 'C5: ultima rulare parțială rămâne vizibilă');
select is(pg_temp.ch('ai') -> 'last_run_errors', '[{"code": "ai_engines_unknown", "dimension": "ais"}, {"code": "parser_unknown_field", "dimension": null}]'::jsonb,
  'C5: codurile de eroare, fără mesajul furnizorului');
select isnt(pg_temp.issue('last_run_partial', 'ai'), null, 'C5: și apare ca problemă deschisă pe răspunsurile AI');
select isnt(pg_temp.issue('last_run_partial', 'rank'), null, 'C5: și pe poziții, din colectarea lor');

select is(pg_temp.ch('meta_ads') ->> 'state', 'current', 'C6: fișier importat, date în toleranță → la zi');
select is(pg_temp.ch('meta_ads') ->> 'last_import_method', 'csv', 'C6: ultimul import a fost un fișier');
select is((pg_temp.ch('meta_ads') ->> 'coverage')::numeric, 0.25, 'C6: 7 zile din 28');

select is(pg_temp.ch('google_ads') ->> 'state', 'failing', 'C7: două rulări eșuate la rând → nu răspunde, chiar fără niciun import');
select is((pg_temp.ch('google_ads') ->> 'consecutive_failures')::int, 2, 'C7: numărul de eșecuri la rând');
select is(pg_temp.issue('failing', 'google_ads') ->> 'cause', 'runs_failed', 'C7: cauza: rulările');
select is((pg_temp.ch('google_ads') ->> 'covered')::int, 0, 'C7: urmărit și fără zile cu date: zero real');
select is(pg_temp.ch('google_ads') -> 'data_as_of', 'null'::jsonb, 'C7: fără „date până la”');

select is(pg_temp.ch('mentions') ->> 'state', 'delayed', 'C8: mențiunile se judecă după ultimul import (acum 20 de zile, toleranță 14)');
select is(pg_temp.ch('mentions') -> 'coverage', 'null'::jsonb, 'C8: fără acoperire pe zile (o zi fără mențiuni e legitimă)');
select is(pg_temp.ch('mentions') -> 'coverage_unit', 'null'::jsonb, 'C8: și fără unitate');
select is((pg_temp.ch('mentions') ->> 'data_as_of')::date, ((now() - interval '21 days') at time zone 'Europe/Bucharest')::date, 'C8: date până la = ziua ultimei mențiuni');

select is(pg_temp.ch('tiktok_ads') ->> 'state', 'not_connected', 'C9: fără import și fără rulări → neconectat');
select is(pg_temp.ch('gsc') ->> 'reason', 'no_connection', 'C9: cu motivul');
select is(pg_temp.ch('ga4') -> 'reason', 'null'::jsonb, 'C9: un canal la zi nu poartă motiv');
select is((select jsonb_agg(i ->> 'key') from jsonb_array_elements(pg_temp.issue('not_connected') -> 'items') i), '["gsc", "social", "tiktok_ads"]'::jsonb,
  'C9: lista canalelor neconectate, în ordinea tabelului');

-- ===== Cardurile =====================================================================================================================

select is((pg_temp.s() -> 'summary' ->> 'tracked')::int, 7, 'K1: canale urmărite = cele care nu sunt neconectate');
select is((pg_temp.s() -> 'summary' ->> 'current')::int, 4, 'K1: dintre care la zi');
select is((pg_temp.s() -> 'summary' ->> 'coverage_mean')::numeric,
  round((0.5 + round(3 / 28.0, 4) + round(18 / 28.0, 4) + round(6 / 28.0, 4) + 0.25 + 0) / 6, 4),
  'K2: media acoperirii pe canalele urmărite care au acoperire (mențiunile nu intră; Google Ads intră cu zero)');
select is((pg_temp.s() -> 'summary' ->> 'last_import_at')::timestamptz, (select max(finished_at) from public.sync_runs where brand_id = '20000000-0000-0000-0000-000000000011' and status in ('succeeded', 'partial')),
  'K4: ultima actualizare = cel mai recent import, pe orice canal');
select is((select jsonb_agg(i ->> 'code') from jsonb_array_elements(pg_temp.s() -> 'issues') i),
  '["failing", "delayed", "delayed", "last_run_partial", "last_run_partial", "ai_engines_missing", "not_connected"]'::jsonb,
  'K5: problemele, în ordinea gravității');
reset role;

-- ===== O rulare eșuată nu e „nu răspunde”; două, da ===================================================================================

select pg_temp.run('ga4', 'failed', 20, '[{"code":"access_denied"}]');
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.ch('ga4') ->> 'state', 'current', 'F1: un singur eșec nu schimbă starea cât timp datele sunt la zi');
select isnt(pg_temp.issue('last_run_failed', 'ga4'), null, 'F1: dar apare ca problemă deschisă');
select is(pg_temp.ch('ga4') -> 'last_run_errors', '[{"code": "access_denied", "dimension": null}]'::jsonb, 'F1: cu codul de eroare al ultimei rulări');
reset role;
select pg_temp.run('ga4', 'failed', 10, '[{"code":"access_denied"}]');
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.ch('ga4') ->> 'state', 'failing', 'F2: al doilea eșec la rând → nu răspunde');
select is(pg_temp.issue('last_run_failed', 'ga4'), null, 'F2: fără să apară de două ori în listă');
select is((pg_temp.ch('ga4') ->> 'data_as_of')::date, pg_temp.t(1), 'F2: datele deja importate rămân');
reset role;
select pg_temp.run('ga4', 'succeeded', 5);
update public.source_connections set credential_status = 'invalid' where id = '50000000-0000-0000-0000-000000000031';
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.ch('ga4') ->> 'state', 'current', 'F3: o rulare reușită întrerupe șirul de eșecuri');
select is(pg_temp.ch('clarity') ->> 'state', 'failing', 'F4: cheie refuzată de furnizor → nu răspunde');
select is(pg_temp.issue('failing', 'clarity') ->> 'cause', 'credential_invalid', 'F4: cauza: cheia');
reset role;

-- ===== Accesul: doar echipa agenției cu acces la brand ================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000011') $$, 'A1: strategistul cu acces la 1A vede starea datelor');
select throws_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A1: dar nu a brandului 1B');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select lives_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000012') $$, 'A2: account-ul cu acces la 1B o vede pe a lui 1B');
-- Cheia Google a clientului e acum validă, deci și GA4 al lui 1B e conectat; date nu are.
select is((select jsonb_agg(c ->> 'key') from jsonb_array_elements(public.brand_data_status('20000000-0000-0000-0000-000000000012') -> 'channels') c where c ->> 'state' <> 'not_connected'),
  '["ai", "rank", "ga4"]'::jsonb, 'A2: 1B are urmărit doar ce e al lui: traficul și, prin cheia clientului, proiectele lui de poziții și de răspunsuri AI');
select is((select jsonb_agg(c ->> 'state' order by c ->> 'key') from jsonb_array_elements(public.brand_data_status('20000000-0000-0000-0000-000000000012') -> 'channels') c where c ->> 'key' in ('ai', 'rank')),
  '["no_data", "no_data"]'::jsonb, 'A2: pozițiile și răspunsurile AI ale lui 1A (același client) nu sunt ale lui 1B');
select is((select c ->> 'state' from jsonb_array_elements(public.brand_data_status('20000000-0000-0000-0000-000000000012') -> 'channels') c where c ->> 'key' = 'ga4'), 'no_data',
  'A2: conectat, fără nicio zi cu date → fără date; zilele lui 1A (același client) nu sunt ale lui');
select ok((public.brand_data_status('20000000-0000-0000-0000-000000000012') -> 'summary' ->> 'last_import_at')::timestamptz < now() - interval '30 days',
  'A2: ultima actualizare e a lui 1B (rularea din seed), nu importurile recente ale lui 1A');
select throws_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A2: și nu pe a lui 1A');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Starea datelor este disponibilă doar echipei agenției',
  'A3: clientul cu acces la brand este refuzat (deciziile AH, AV, AY)');
select is((select count(*)::int from public.source_status where brand_id = '20000000-0000-0000-0000-000000000011'), 0, 'A3: iar vederea de dedesubt îi întoarce o listă goală');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A4: clientul fără acces la brand');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A5: administratorul altui client');
select is((public.brand_data_status('20000000-0000-0000-0000-000000000021') -> 'summary' ->> 'tracked')::int, 0, 'A5: iar brandul lui nu vede datele T1');
select ok((public.brand_data_status('20000000-0000-0000-0000-000000000021') -> 'summary' ->> 'last_import_at')::timestamptz < now() - interval '30 days', 'A5: nici importurile T1');
reset role;
select throws_ok($$ select public.brand_data_status('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A6: fără utilizator autentificat');

select is((select prosecdef from pg_proc where proname = 'brand_data_status'), false, 'A7: SECURITY INVOKER');
select is(has_function_privilege('anon', 'public.brand_data_status(uuid)', 'execute'), false, 'A7: anon nu o poate executa');
select is((select provolatile from pg_proc where proname = 'brand_data_status'), 's', 'A7: stable (nu scrie nimic)');

select * from finish();
rollback;
