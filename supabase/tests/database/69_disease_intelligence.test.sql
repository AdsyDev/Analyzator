-- Decizia CJ: tipul spațiului și rapoartele Disease intelligence (izolare, drepturi, idempotență).
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

select is((select count(*)::int from public.brands where intelligence_type <> 'brand'), 0, 'CJ1: brandurile existente rămân Brand intelligence');
select throws_ok($$ update public.brands set intelligence_type = 'altceva' where slug = 'brand-1a' $$, '23514', null, 'CJ1: doar brand sau disease');

insert into public.disease_reports (tenant_id, brand_id, period_start, period_end, report_date, title, content) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-09-01', '2026-11-30', '2026-12-29', 'Raport 1A', '{"sections":{}}'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '2026-09-01', '2026-11-30', '2026-12-29', 'Raport 1B', '{"sections":{}}'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '2026-09-01', '2026-11-30', '2026-12-29', 'Raport 2A', '{"sections":{}}');

select throws_ok($$ insert into public.disease_reports (tenant_id, brand_id, period_start, period_end, report_date, title, content) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000021', '2026-01-01', '2026-01-31', '2026-02-01', 'X', '{"sections":{}}') $$, '23503', null, 'CJ2: brandul altui client e refuzat de FK compus');
select throws_ok($$ insert into public.disease_reports (tenant_id, brand_id, period_start, period_end, report_date, title, content) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-09-01', '2026-11-30', '2026-12-29', 'Dublură', '{"sections":{}}') $$, '23505', null, 'CJ2: un singur raport pe perioadă');
select throws_ok($$ insert into public.disease_reports (tenant_id, brand_id, period_start, period_end, report_date, title, content) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-01-01', '2026-01-31', '2026-02-01', 'X', '{}') $$, '23514', null, 'CJ2: conținutul fără secțiuni e refuzat');
select is((select count(*)::int from public.audit_events where entity_type = 'disease_reports' and action = 'insert'), 3, 'CJ2: scrierile sunt în audit');

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select results_eq($$ select title from public.disease_reports $$, $$ values ('Raport 1A'::text) $$, 'CJ3: clientul vede doar raportul brandului lui');
select throws_ok($$ insert into public.disease_reports (tenant_id, brand_id, period_start, period_end, report_date, title, content) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-01-01', '2026-01-31', '2026-02-01', 'X', '{"sections":{}}') $$, '42501', null, 'CJ3: clientul nu scrie');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select is_empty($$ select 1 from public.disease_reports $$, 'CJ3: fără acces la brand, niciun raport');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.disease_reports), 2, 'CJ3: adminul vede rapoartele clientului lui, nu și pe ale altuia');
select throws_ok($$ update public.disease_reports set title = 'Y' $$, '42501', null, 'CJ3: nici adminul nu rescrie raportul');
select throws_ok($$ delete from public.disease_reports $$, '42501', null, 'CJ3: nici adminul nu șterge raportul');
select throws_ok($$ update public.brands set intelligence_type = 'disease' where slug = 'brand-1a' $$, '42501', null, 'CJ3: tipul unui spațiu existent nu se schimbă din aplicație');
reset role;

select * from finish();
rollback;
