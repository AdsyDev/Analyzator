-- Decizia CE: un cont de client existent primește acces de citire la clientul demonstrativ (`private.demo_grant_viewer`).
-- Ce se verifică: accesul se scrie doar în clientul demonstrativ, doar pentru contul cerut, cu rol de citire; nu se creează
-- conturi; o persoană deja membră își păstrează rolul; un acces revocat nu se restabilește; nimeni din aplicație nu o poate chema.
-- T1 = 1000…0001 · admin T1 = 3000…0001 · client T1 = 3000…0004 (client.t1@test.local) · strategist T2 = 3000…0012
begin;
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.t() returns uuid language sql as $$ select nullif(current_setting('test.demo_tenant', true), '')::uuid $$;
create function pg_temp.b() returns uuid language sql as $$ select nullif(current_setting('test.demo_brand', true), '')::uuid $$;
-- Accesul din afara clientului demonstrativ (membri și branduri), ca amprentă.
create function pg_temp.real_access(p_demo uuid) returns text language sql as $$
  select (select count(*) || ':' || coalesce(md5(string_agg(m::text, '' order by m.id)), '') from public.memberships m where m.tenant_id is distinct from p_demo)
      || '|' || (select count(*) || ':' || coalesce(md5(string_agg(a::text, '' order by a.id)), '') from public.brand_access a where a.tenant_id is distinct from p_demo)
$$;

select is(private.demo_grant_viewer('client.t1@test.local') ->> 'status', 'no_demo', 'V0: fără client demonstrativ, nu se acordă nimic');

select tests.authenticate_as_service_role();
create temporary table setup1 on commit drop as select public.demo_setup() as r;
reset role;
select set_config('test.demo_tenant', (select r ->> 'tenant_id' from setup1), false) is not null as tenant_set;
select set_config('test.demo_brand', (select r ->> 'brand_id' from setup1), false) is not null as brand_set;
create temporary table before_real on commit drop as select pg_temp.real_access(pg_temp.t()) as fp, (select count(*) from auth.users) as users;

select tests.authenticate_as_service_role();
select throws_ok($$ select private.demo_grant_viewer('client.t1@test.local') $$, '42501', null, 'V1: workerul nu o poate chema');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.demo_grant_viewer('client.t1@test.local') $$, '42501', null, 'V1: nici un administrator');
reset role;
-- Migrarea rulează fără niciun utilizator autentificat.
select set_config('request.jwt.claims', '', true) is not null as claims_cleared;
select set_config('request.jwt.claim.sub', '', true) is not null as sub_cleared;
select set_config('request.jwt.claim.role', '', true) is not null as role_cleared;

select is(private.demo_grant_viewer('nimeni@test.local') ->> 'status', 'no_user', 'V2: o adresă fără cont nu primește nimic');
select is((select count(*) from auth.users), (select users from before_real), 'V2: … și nu se creează niciun cont');

select is(private.demo_grant_viewer('  Client.T1@test.local ') ->> 'status', 'ok', 'V3: contul existent primește accesul');
select is((select role::text from public.memberships where tenant_id = pg_temp.t() and user_id = '30000000-0000-0000-0000-000000000004' and revoked_at is null),
  'client_viewer', 'V3: … ca cititor în clientul demonstrativ');
select is((select array_agg(brand_id) from public.brand_access where tenant_id = pg_temp.t() and user_id = '30000000-0000-0000-0000-000000000004' and revoked_at is null),
  array[pg_temp.b()], 'V3: … doar la brandul demonstrativ');
select is(pg_temp.real_access(pg_temp.t()), (select fp from before_real), 'V4: accesul din clienții reali nu s-a schimbat');
select is((select count(*) from public.memberships where tenant_id = pg_temp.t() and role = 'client_viewer'), 1::bigint, 'V4: un singur cititor adăugat');
select ok((select count(*) from public.audit_events where tenant_id = pg_temp.t() and entity_type in ('memberships', 'brand_access') and actor_type = 'system'
           and after::text like '%30000000-0000-0000-0000-000000000004%') >= 2, 'V5: jurnalul de audit are acordarea, cu actor „system”');

select is(private.demo_grant_viewer('client.t1@test.local') ->> 'status', 'ok', 'V6: a doua oară nu strică nimic');
select is((select count(*) from public.memberships where tenant_id = pg_temp.t() and user_id = '30000000-0000-0000-0000-000000000004'), 1::bigint, 'V6: … și nu dublează rândul');

-- Clientul vede brandul demonstrativ și, ca înainte, doar brandul lui real.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(*) from public.brands where id = pg_temp.b()), 1::bigint, 'V7: clientul vede brandul demonstrativ');
select is((select count(*) from public.brands where tenant_id is distinct from pg_temp.t()), 1::bigint, 'V7: … și în rest doar brandul lui');
reset role;

-- O persoană deja membră își păstrează rolul.
select is(private.demo_grant_viewer('admin.t1@test.local') ->> 'status', 'ok', 'V8: un administrator al clientului demonstrativ rămâne cum era');
select is((select role::text from public.memberships where tenant_id = pg_temp.t() and user_id = '30000000-0000-0000-0000-000000000001'), 'agency_admin', 'V8: … cu rolul lui');

-- Un acces revocat nu se restabilește.
update public.memberships set revoked_at = now() where tenant_id = pg_temp.t() and user_id = '30000000-0000-0000-0000-000000000004';
select is(private.demo_grant_viewer('client.t1@test.local') ->> 'status', 'revoked', 'V9: un acces revocat nu se restabilește');
select ok((select revoked_at is not null from public.memberships where tenant_id = pg_temp.t() and user_id = '30000000-0000-0000-0000-000000000004'), 'V9: … rămâne revocat');

select * from finish();
rollback;
