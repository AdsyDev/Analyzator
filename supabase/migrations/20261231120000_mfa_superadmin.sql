-- Autentificarea în doi pași pentru toți utilizatorii și resetările făcute de un superadmin (decizia CK, 31 dec. 2026).
--
-- 1. Poarta 2FA a API-ului de date. PostgREST apelează `api_gate.require_mfa()` înaintea fiecărei cereri (REST, RPC și
--    GraphQL): o sesiune de utilizator fără al doilea pas (`aal` diferit de `aal2`) primește 403 `mfa_required`, oricare ar fi
--    tabelul sau funcția. RLS rămâne neschimbat și se aplică după poartă. Funcțiile server verifică același lucru în
--    `_shared/mfa.ts`, pentru că lucrează cu service role. `anon` și `service_role` nu sunt atinse.
--    Funcția stă în schema ei, neexpusă: `anon` trebuie să o poată executa, iar în `private` nu execută nimic (garda A10).
create schema api_gate;
revoke all on schema api_gate from public;
grant usage on schema api_gate to anon, authenticated, service_role;

create function api_gate.require_mfa()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if current_user = 'authenticated'
     and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'aal', '') <> 'aal2' then
    raise sqlstate 'PT403' using
      message = 'mfa_required',
      detail = 'Sesiunea nu a trecut de autentificarea în doi pași.';
  end if;
end;
$$;

revoke all on function api_gate.require_mfa() from public;
grant execute on function api_gate.require_mfa() to anon, authenticated, service_role;

alter role authenticator set pgrst.db_pre_request = 'api_gate.require_mfa';
notify pgrst, 'reload config';

-- 2. Superadminii. `agency_admin` e un rol pe client; resetarea unui cont îi dă celui care o face acces la contul altcuiva,
--    inclusiv în alți clienți, deci cere un drept separat. Lista se scrie doar din SQL (docs/runbook.md): nicio cale din
--    aplicație nu poate adăuga un superadmin.
create table private.superadmins (
  user_id  uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table private.superadmins enable row level security;
revoke all on private.superadmins from public, anon, authenticated, service_role;

create function public.is_superadmin(p_user_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.assert_service_role();
  return exists (select 1 from private.superadmins s where s.user_id = p_user_id);
end;
$$;

revoke all on function public.is_superadmin(uuid) from public, anon, authenticated;
grant execute on function public.is_superadmin(uuid) to service_role;

-- Verifică dreptul la resetare și scrie auditul, atomic, ÎNAINTE de modificarea contului prin GoTrue: o resetare fără urmă
-- nu e posibilă; o urmă fără resetare (GoTrue a refuzat) da. Întoarce 'ok' sau motivul refuzului.
-- Superadminul lucrează doar în clienții în care e și agency_admin activ, pe persoane cu acces activ acolo.
create function public.authorize_account_reset(
  p_actor_user_id uuid,
  p_tenant_id     uuid,
  p_user_id       uuid,
  p_action        text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membership_id uuid;
begin
  perform private.assert_service_role();

  if p_action is null or p_action not in ('user_password_reset', 'user_mfa_reset') then
    raise exception 'Acțiune de audit necunoscută' using errcode = '22023';
  end if;

  if not exists (select 1 from private.superadmins s where s.user_id = p_actor_user_id)
     or not exists (
       select 1
       from public.memberships m
       join public.tenants t on t.id = m.tenant_id and t.status = 'active'
       where m.tenant_id = p_tenant_id
         and m.user_id = p_actor_user_id
         and m.revoked_at is null
         and m.role = 'agency_admin'
     ) then
    return 'forbidden';
  end if;

  if p_user_id = p_actor_user_id then
    return 'self';
  end if;

  select m.id into v_membership_id
  from public.memberships m
  where m.tenant_id = p_tenant_id and m.user_id = p_user_id and m.revoked_at is null;
  if v_membership_id is null then
    return 'not_found';
  end if;

  if p_action = 'user_password_reset'
     and not exists (select 1 from auth.users u where u.id = p_user_id and u.email_confirmed_at is not null) then
    return 'not_activated';
  end if;
  if p_action = 'user_mfa_reset'
     and not exists (select 1 from auth.mfa_factors f where f.user_id = p_user_id and f.status = 'verified') then
    return 'no_mfa';
  end if;

  insert into public.audit_events (tenant_id, brand_id, actor_user_id, actor_type, action, entity_type, entity_id, after)
  values (p_tenant_id, null, p_actor_user_id, 'user', p_action, 'memberships', v_membership_id::text, jsonb_build_object('user_id', p_user_id));

  return 'ok';
end;
$$;

revoke all on function public.authorize_account_reset(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.authorize_account_reset(uuid, uuid, uuid, text) to service_role;
