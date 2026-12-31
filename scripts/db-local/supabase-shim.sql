-- Strat minim care imită Supabase pe un Postgres simplu, doar pentru scripts/test-db-local.sh.
-- Conține ce folosesc migrațiile și testele pgTAP: rolurile (anon, authenticated, service_role), schema auth
-- (users, identities, uid, role, jwt), un Vault simplificat și tabelele storage. Nu e Supabase și nu îl înlocuiește:
-- GoTrue, PostgREST, Edge Functions și Vault-ul real se testează doar cu `npm run test:security`.
do $$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
  if not exists (select from pg_roles where rolname = 'authenticator') then create role authenticator noinherit login; end if;
  if not exists (select from pg_roles where rolname = 'supabase_admin') then create role supabase_admin superuser; end if;
end $$;
grant anon, authenticated, service_role to authenticator;
grant anon, authenticated, service_role to postgres;

create schema if not exists extensions;
grant usage on schema extensions to public;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
alter database :"DBNAME" set search_path to "$user", public, extensions;

grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

create schema if not exists auth;
grant usage on schema auth to anon, authenticated, service_role;
create table if not exists auth.users (
  instance_id uuid, id uuid primary key default gen_random_uuid(), aud text, role text, email text unique,
  encrypted_password text, email_confirmed_at timestamptz, invited_at timestamptz, confirmation_token text,
  recovery_token text, email_change_token_new text, email_change text, last_sign_in_at timestamptz,
  raw_app_meta_data jsonb, raw_user_meta_data jsonb, is_super_admin boolean, created_at timestamptz default now(),
  updated_at timestamptz default now(), phone text, email_change_token_current text, phone_change text, phone_change_token text, reauthentication_token text, banned_until timestamptz, deleted_at timestamptz, is_anonymous boolean default false
);
create table if not exists auth.identities (
  id uuid primary key default gen_random_uuid(), provider_id text not null, user_id uuid not null references auth.users (id) on delete cascade,
  identity_data jsonb not null, provider text not null, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz
);
create table if not exists auth.mfa_factors (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade,
  friendly_name text, factor_type text not null, status text not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), secret text
);
create or replace function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim', true), ''), nullif(current_setting('request.jwt.claims', true), ''))::jsonb
$$;
create or replace function auth.uid() returns uuid language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
$$;
create or replace function auth.role() returns text language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'))::text
$$;
grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role;

create schema if not exists vault;
-- Vault simplificat: secretul stă criptat (pgcrypto, cheie fixă de test), iar view-ul îl decriptează, ca la Supabase Vault.
create table if not exists vault.secrets (
  id uuid primary key default gen_random_uuid(), name text unique, description text default '', secret text not null,
  key_id uuid, nonce bytea, created_at timestamptz default now(), updated_at timestamptz default now()
);
create or replace view vault.decrypted_secrets as
  select id, name, description, secret,
         extensions.pgp_sym_decrypt(decode(secret, 'base64'), 'cheie-doar-pentru-teste-locale') as decrypted_secret,
         key_id, nonce, created_at, updated_at
  from vault.secrets;
create or replace function vault.create_secret(new_secret text, new_name text default null, new_description text default '', new_key_id uuid default null)
returns uuid language plpgsql as $$
declare v_id uuid; begin
  insert into vault.secrets (secret, name, description)
  values (encode(extensions.pgp_sym_encrypt(new_secret, 'cheie-doar-pentru-teste-locale'), 'base64'), new_name, new_description)
  returning id into v_id;
  return v_id;
end $$;
create or replace function vault.update_secret(secret_id uuid, new_secret text default null, new_name text default null, new_description text default null, new_key_id uuid default null)
returns void language plpgsql as $$
begin
  update vault.secrets
  set secret = case when new_secret is null then secret
                    else encode(extensions.pgp_sym_encrypt(new_secret, 'cheie-doar-pentru-teste-locale'), 'base64') end,
      name = coalesce(new_name, name), description = coalesce(new_description, description), updated_at = now()
  where id = secret_id;
end $$;

create schema if not exists storage;
create table if not exists storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[], created_at timestamptz default now(), updated_at timestamptz default now());
create table if not exists storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets (id), name text, owner uuid, metadata jsonb, created_at timestamptz default now());
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
