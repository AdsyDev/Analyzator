-- Etapa 3, felia 6 (decizia AR): costul pe platformă și pe campanie.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 (import Meta în seed, fără rânduri)
-- T2 = 1000…0002 · brand 2A = 2000…0021
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create temporary table ctx (k text primary key, conn uuid, run uuid) on commit drop;
grant all on ctx to public;
insert into public.source_connections (tenant_id, brand_id, provider, external_account_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'meta_ads', 'act-ar-1a-meta'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'google_ads', 'act-ar-1a-google'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'meta_ads', 'act-ar-2a-meta');
insert into public.sync_runs (tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, rows_written, started_at, finished_at)
select c.tenant_id, c.brand_id, c.id, c.provider, '2026-10-01', '2026-10-31', 'succeeded', 10, now() - interval '1 minute', now()
from public.source_connections c where c.external_account_id like 'act-ar-%';
insert into ctx
select replace(c.external_account_id, 'act-ar-', ''), c.id, r.id
from public.source_connections c join public.sync_runs r on r.source_connection_id = c.id where c.external_account_id like 'act-ar-%';

create function pg_temp.d(p_k text, p_campaign text, p_name text, p_date date, p_spend numeric, p_impressions bigint, p_clicks bigint,
                          p_currency text default 'RON', p_breakdown text default 'none')
returns void language sql as $$
  insert into public.paid_daily (tenant_id, brand_id, source, account_id, account_name, campaign_id, campaign_name, date, breakdown_signature, spend, impressions, clicks,
                                 currency, collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
  select c.tenant_id, c.brand_id, c.provider, 'acc', 'Cont test', p_campaign, p_name, p_date, p_breakdown, p_spend, p_impressions, p_clicks,
         p_currency, now(), 'api', repeat('a', 64), 'Europe/Bucharest', 't', x.conn, x.run
  from ctx x join public.source_connections c on c.id = x.conn where x.k = p_k
$$;

-- 1A, Meta: campania m1 (redenumită pe 3 oct.), campania m2 fără clickuri. Google: g1, cu o zi fără cost primit.
select pg_temp.d('1a-meta', 'm1', 'Nume vechi', '2026-10-01', 30, 1000, 10);
select pg_temp.d('1a-meta', 'm1', 'Nume vechi', '2026-10-02', 30, 1000, 20);
select pg_temp.d('1a-meta', 'm1', 'Nume nou', '2026-10-03', 40, 2000, 20);
select pg_temp.d('1a-meta', 'm2', 'Notorietate', '2026-10-02', 50, 5000, 0);
select pg_temp.d('1a-google', 'g1', 'Căutări', '2026-10-01', 50, 500, 25);
select pg_temp.d('1a-google', 'g1', 'Căutări', '2026-10-02', null, null, null);
-- Rândurile cu defalcare nu intră în totaluri (altfel costul s-ar număra de două ori).
select pg_temp.d('1a-meta', 'm1', 'Nume nou', '2026-10-03', 40, 2000, 20, 'RON', 'age');
-- În afara perioadei de test.
select pg_temp.d('1a-meta', 'm1', 'Nume nou', '2026-10-20', 999, 1, 1);
-- T2.
select pg_temp.d('2a-meta', 'x1', 'Campania altui client', '2026-10-02', 7000, 70000, 700);

create function pg_temp.b(p_start date default '2026-10-01', p_end date default '2026-10-07', p_platform text default null, p_limit integer default 200) returns jsonb language sql as $$
  select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000011', p_start, p_end, p_platform, p_limit)
$$;

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');

-- P1. Platformele --------------------------------------------------------------------------------------------------------
select is((pg_temp.b() ->> 'connected')::boolean, true, 'P1: brandul are Paid media');
select is(pg_temp.b() ->> 'currency', 'RON', 'P1: o singură monedă');
select is((pg_temp.b() ->> 'mixed_currency')::boolean, false, 'P1: fără monede amestecate');
select is((pg_temp.b() ->> 'total_spend')::numeric, 200::numeric, 'P1: costul total, fără rândurile cu defalcare și fără zilele din afara perioadei');
select results_eq(
  $$ select p ->> 'platform', (p ->> 'spend')::numeric, round((p ->> 'share_pct')::numeric, 2), (p ->> 'campaigns')::int from jsonb_array_elements(pg_temp.b() -> 'platforms') p $$,
  $$ values ('meta_ads', 150::numeric, 75.00, 2), ('google_ads', 50::numeric, 25.00, 1) $$,
  'P1: costul și ponderea pe platformă, în ordinea costului');
select is((select sum((p ->> 'share_pct')::numeric) from jsonb_array_elements(pg_temp.b() -> 'platforms') p), 100::numeric, 'P1: ponderile platformelor se adună la 100');

select is((pg_temp.b() ->> 'total_spend')::numeric,
  (select (k ->> 'value')::numeric from jsonb_array_elements(public.brand_paid('20000000-0000-0000-0000-000000000011', '2026-10-01', '2026-10-07') -> 'kpis') k where k ->> 'key' = 'spend'),
  'P1: costul total este cardul „Cost” din pagină, pe aceeași perioadă');

-- P2. Campaniile ---------------------------------------------------------------------------------------------------------
select is((pg_temp.b() ->> 'total_campaigns')::int, 3, 'P2: trei campanii în perioadă');
select results_eq(
  $$ select c ->> 'campaign', c ->> 'platform', c ->> 'account', (c ->> 'days')::int, (c ->> 'spend')::numeric, (c ->> 'impressions')::int, (c ->> 'clicks')::int,
            round((c ->> 'ctr')::numeric, 2), round((c ->> 'cpc')::numeric, 2), round((c ->> 'share_pct')::numeric, 2)
     from jsonb_array_elements(pg_temp.b() -> 'campaigns') c $$,
  $$ values ('Nume nou', 'meta_ads', 'Cont test', 3, 100::numeric, 4000, 50, 1.25, 2.00, 50.00),
            ('Căutări', 'google_ads', 'Cont test', 2, 50::numeric, 500, 25, 5.00, 2.00, 25.00),
            ('Notorietate', 'meta_ads', 'Cont test', 1, 50::numeric, 5000, 0, 0.00, null::numeric, 25.00) $$,
  'P2: totaluri pe campanie, rate din totaluri, numele cel mai recent; fără clickuri, costul pe click e null, nu zero');
select is((select jsonb_typeof(c -> 'cpc') from jsonb_array_elements(pg_temp.b() -> 'campaigns') c where c ->> 'campaign_id' = 'm2'), 'null',
  'P2: costul pe click al campaniei fără clickuri e null');
select is((select jsonb_array_length(pg_temp.b('2026-10-01', '2026-10-07', null, 2) -> 'campaigns')), 2, 'P2: limita taie lista');
select is((pg_temp.b('2026-10-01', '2026-10-07', null, 2) ->> 'total_campaigns')::int, 3, 'P2: numărul total rămâne cel real când lista e tăiată');

-- P3. Filtrul de platformă: ponderea e din costul filtrat ----------------------------------------------------------------
select results_eq(
  $$ select c ->> 'campaign_id', round((c ->> 'share_pct')::numeric, 2) from jsonb_array_elements(pg_temp.b('2026-10-01', '2026-10-07', 'meta_ads') -> 'campaigns') c $$,
  $$ values ('m1', 66.67), ('m2', 33.33) $$, 'P3: cu filtrul pe o platformă, ponderea e din costul acelei platforme');
select is((select jsonb_array_length(pg_temp.b('2026-10-01', '2026-10-07', 'meta_ads') -> 'platforms')), 1, 'P3: o singură platformă în răspuns');
select is(pg_temp.b('2026-10-01', '2026-10-07', 'tiktok_ads'), '{"connected": false}'::jsonb, 'P3: platformă fără colectare');

-- P4. Perioadă fără rânduri și zile fără cost ----------------------------------------------------------------------------
select is(pg_temp.b('2026-09-01', '2026-09-07') -> 'platforms', '[]'::jsonb, 'P4: fără rânduri în perioadă, nicio platformă');
select is(pg_temp.b('2026-09-01', '2026-09-07') -> 'campaigns', '[]'::jsonb, 'P4: fără rânduri în perioadă, nicio campanie');
select is(jsonb_typeof(pg_temp.b('2026-09-01', '2026-09-07') -> 'total_spend'), 'null', 'P4: costul total e null, nu zero');
select is(jsonb_typeof(pg_temp.b('2026-10-02', '2026-10-02', 'google_ads') -> 'total_spend'), 'null', 'P4: zi importată fără cost: null, nu zero');
select results_eq(
  $$ select c ->> 'campaign_id', jsonb_typeof(c -> 'spend'), jsonb_typeof(c -> 'share_pct'), (c ->> 'days')::int from jsonb_array_elements(pg_temp.b('2026-10-02', '2026-10-02', 'google_ads') -> 'campaigns') c $$,
  $$ values ('g1', 'null', 'null', 1) $$, 'P4: campania apare, cu cost și pondere null');

-- P5. Parametri invalizi --------------------------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.b('2026-10-07', '2026-10-01') $$, '22023', null, 'P5: perioadă inversată');
select throws_ok($$ select pg_temp.b('2026-10-01', '2026-10-07', 'altceva') $$, '22023', null, 'P5: platformă necunoscută');
select throws_ok($$ select pg_temp.b('2026-10-01', '2026-10-07', null, 0) $$, '22023', null, 'P5: limită zero');
select throws_ok($$ select pg_temp.b('2026-10-01', '2026-10-07', null, 501) $$, '22023', null, 'P5: limită prea mare');

-- S1. Accesul ------------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000012', '2026-10-01', '2026-10-07') $$, '42501', null, 'S1: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000021', '2026-10-01', '2026-10-07') $$, '42501', null, 'S1: brandul altui client e refuzat');
reset role;

-- P6. Monede diferite nu se adună ----------------------------------------------------------------------------------------
select pg_temp.d('1a-google', 'g2', 'În euro', '2026-10-03', 10, 100, 5, 'EUR');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((pg_temp.b() ->> 'mixed_currency')::boolean, true, 'P6: două monede în perioadă');
select is(jsonb_typeof(pg_temp.b() -> 'currency'), 'null', 'P6: fără monedă comună');
select is(jsonb_typeof(pg_temp.b() -> 'total_spend'), 'null', 'P6: costul total nu se calculează');
select results_eq(
  $$ select p ->> 'platform', (p ->> 'spend')::numeric, p ->> 'currency', jsonb_typeof(p -> 'share_pct') from jsonb_array_elements(pg_temp.b() -> 'platforms') p $$,
  $$ values ('meta_ads', 150::numeric, 'RON', 'null'), ('google_ads', null::numeric, null::text, 'null') $$,
  'P6: platforma cu o singură monedă își păstrează costul; cea cu două, nu; nicio pondere');
select results_eq(
  $$ select c ->> 'campaign_id', c ->> 'currency', (c ->> 'spend')::numeric, jsonb_typeof(c -> 'share_pct') from jsonb_array_elements(pg_temp.b() -> 'campaigns') c order by 1 $$,
  $$ values ('g1', 'RON', 50::numeric, 'null'), ('g2', 'EUR', 10::numeric, 'null'), ('m1', 'RON', 100::numeric, 'null'), ('m2', 'RON', 50::numeric, 'null') $$,
  'P6: fiecare campanie își păstrează costul și moneda, fără pondere');
select is((pg_temp.b('2026-10-01', '2026-10-07', 'meta_ads') ->> 'mixed_currency')::boolean, false, 'P6: filtrul pe platforma cu o singură monedă scoate amestecul');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is((select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000012', '2026-10-01', '2026-10-07') - 'connected'),
  '{"currency": null, "mixed_currency": false, "total_spend": null, "platforms": [], "total_campaigns": 0, "campaigns": []}'::jsonb,
  'S1: brandul 1B (import fără rânduri în perioadă) nu primește nimic din rândurile lui 1A');
select throws_ok($$ select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000011', '2026-10-01', '2026-10-07') $$, '42501', null, 'S1: account-ul cu acces doar la 1B nu vede 1A');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000011', '2026-10-01', '2026-10-07') $$, '42501', null, 'S1: clientul fără acces la brand e refuzat');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000011', '2026-10-01', '2026-10-07') $$, '42501', null, 'S1: adminul altui client nu vede brandul 1A');
select results_eq(
  $$ select c ->> 'campaign', (c ->> 'spend')::numeric from jsonb_array_elements(public.brand_paid_breakdown('20000000-0000-0000-0000-000000000021', '2026-10-01', '2026-10-07') -> 'campaigns') c $$,
  $$ values ('Campania altui client', 7000::numeric) $$, 'S1: adminul T2 vede doar campaniile brandului lui');
reset role;

select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_paid_breakdown('20000000-0000-0000-0000-000000000011', '2026-10-01', '2026-10-07') $$, '42501', null, 'S1: anon nu poate executa funcția');
reset role;

select * from finish();
rollback;
