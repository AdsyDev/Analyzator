-- Poarta 2FA și resetările făcute de un superadmin (decizia CK).
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- K1. Poarta -------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ select api_gate.require_mfa() $$, 'PT403', 'mfa_required', 'K1: sesiune fără aal: refuz');
select set_config('request.jwt.claims', '{"role":"authenticated","aal":"aal1"}', true);
select throws_ok($$ select api_gate.require_mfa() $$, 'PT403', 'mfa_required', 'K1: aal1: refuz');
select set_config('request.jwt.claims', '{"role":"service_role","aal":"aal1"}', true);
select throws_ok($$ select api_gate.require_mfa() $$, 'PT403', 'mfa_required', 'K1: contează rolul bazei de date, nu câmpul role');
select set_config('request.jwt.claims', '{"role":"authenticated","aal":"aal2"}', true);
select lives_ok($$ select api_gate.require_mfa() $$, 'K1: aal2 trece');
reset role;
select tests.authenticate_as_anon();
select lives_ok($$ select api_gate.require_mfa() $$, 'K1: anon nu e atins');
reset role;
select tests.authenticate_as_service_role();
select lives_ok($$ select api_gate.require_mfa() $$, 'K1: service_role nu e atins');
select throws_ok($$ select * from private.superadmins $$, '42501', null, 'K2: service_role nu citește lista superadminilor');
select throws_ok($$ insert into private.superadmins (user_id) values ('30000000-0000-0000-0000-000000000001') $$, '42501', null,
  'K2: nici service_role nu adaugă un superadmin');

-- K2. Fără superadmin desemnat, un agency_admin nu resetează --------------------------------------------------------
create function pg_temp.verdict(p_user text, p_action text default 'user_password_reset', p_actor text default '01', p_tenant text default '1') returns text
language sql as $$
  select public.authorize_account_reset(('30000000-0000-0000-0000-0000000000' || p_actor)::uuid, ('10000000-0000-0000-0000-00000000000' || p_tenant)::uuid,
                                        ('30000000-0000-0000-0000-0000000000' || p_user)::uuid, p_action) $$;
select is(public.is_superadmin('30000000-0000-0000-0000-000000000001'), false, 'K2: agency_admin nu e implicit superadmin');
select is(pg_temp.verdict('02'), 'forbidden', 'K2: agency_admin fără drept: refuz');
reset role;

insert into private.superadmins (user_id) values ('30000000-0000-0000-0000-000000000001'), ('30000000-0000-0000-0000-000000000002');
insert into auth.mfa_factors (id, user_id, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), '30000000-0000-0000-0000-000000000002', 'totp', 'verified', now(), now()),
       (gen_random_uuid(), '30000000-0000-0000-0000-000000000004', 'totp', 'unverified', now(), now());

-- K3. Dreptul, ținta și auditul -------------------------------------------------------------------------------------
select tests.authenticate_as_service_role();
select is(public.is_superadmin('30000000-0000-0000-0000-000000000001'), true, 'K3: superadmin desemnat');
select is(pg_temp.verdict('02'), 'ok', 'K3: parola unui strateg din clientul lui');
select is(pg_temp.verdict('02', 'user_mfa_reset'), 'ok', 'K3: 2FA configurat');
select is(pg_temp.verdict('04', 'user_mfa_reset'), 'no_mfa', 'K3: un factor neconfirmat nu înseamnă 2FA configurat');
select is(pg_temp.verdict('01'), 'self', 'K3: nu propriul cont');
select is(pg_temp.verdict('11'), 'not_found', 'K3: o persoană din alt client');
select is(pg_temp.verdict('11', 'user_password_reset', '01', '2'), 'forbidden', 'K3: superadminul fără rol în T2 nu lucrează în T2');
select is(pg_temp.verdict('04', 'user_password_reset', '02'), 'forbidden', 'K3: superadmin fără rolul agency_admin în client');
select throws_ok($$ select pg_temp.verdict('02', 'altceva') $$, '22023', null, 'K3: acțiune necunoscută');
reset role;

update auth.users set email_confirmed_at = null where id = '30000000-0000-0000-0000-000000000003';
update public.memberships set revoked_at = now() where user_id = '30000000-0000-0000-0000-000000000004';
select tests.authenticate_as_service_role();
select is(pg_temp.verdict('03'), 'not_activated', 'K3: cont neactivat: se retrimite invitația');
select is(pg_temp.verdict('04'), 'not_found', 'K3: acces revocat');
reset role;

select results_eq(
  $$ select action collate "C", actor_user_id::text collate "C", tenant_id::text collate "C", after::text collate "C" from public.audit_events
     where action in ('user_password_reset', 'user_mfa_reset') order by id $$,
  $$ values ('user_password_reset' collate "C", '30000000-0000-0000-0000-000000000001' collate "C", '10000000-0000-0000-0000-000000000001' collate "C", '{"user_id": "30000000-0000-0000-0000-000000000002"}' collate "C"),
            ('user_mfa_reset', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '{"user_id": "30000000-0000-0000-0000-000000000002"}') $$,
  'K3: doar resetările permise lasă urmă, cu actorul real');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.is_superadmin('30000000-0000-0000-0000-000000000001') $$, '42501', null, 'K4: is_superadmin nu e apelabilă din client');
select throws_ok($$ select public.authorize_account_reset('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
  '30000000-0000-0000-0000-000000000002', 'user_password_reset') $$, '42501', null, 'K4: nici authorize_account_reset');
select throws_ok($$ select * from private.superadmins $$, '42501', null, 'K4: nici lista superadminilor');
reset role;

select * from finish();
rollback;
