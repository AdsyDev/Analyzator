-- Etapa 6, punctul 1 din planul machetei (decizia BG): accesul roboților AI, din fișierul robots.txt al site-ului.
--
--   1. `ai_crawler_access`: ce spune robots.txt despre fiecare robot AI din lista de configurare, o citire pe zi, brand și
--      robot, scrisă doar de worker. Istoricul se păstrează;
--   2. `metrics.robots_rules_effect` și `metrics.ai_crawler_status`: starea, din regulile grupului care se aplică;
--   3. `brand_ai_crawler_access`: ultima citire a brandului, cu starea fiecărui robot și ultima ei schimbare.
-- Nu schimbă niciun tabel, nicio funcție și nicio permisiune existentă.

-- 1. Citirile ----------------------------------------------------------------------------------------------------------------

create table public.ai_crawler_access (
  id             bigint generated always as identity primary key,
  tenant_id      uuid not null,
  brand_id       uuid not null,
  -- Ziua citirii, în Europe/Bucharest. O citire pe zi, brand și robot; istoricul se păstrează.
  checked_on     date not null,
  -- Numele robotului din lista de configurare a colectorului (`connectors/robots/crawlers.json`), cu operatorul și, unde
  -- e cazul, la ce folosește. Stau pe rând, ca lista să se poată extinde fără migrație și fără cod în interfață.
  robot          text not null check (robot ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$'),
  operator       text not null check (length(btrim(operator)) between 1 and 80),
  purpose        text check (length(btrim(purpose)) between 1 and 160),
  position       smallint not null check (position between 1 and 200),
  -- Ce grup din fișier se aplică robotului: `robot` = un grup care îl numește; `general` = grupul `*`;
  -- `none` = niciun grup (sau site-ul nu are robots.txt).
  rule_scope     text not null check (rule_scope in ('robot', 'general', 'none')),
  -- Regulile grupului aplicat, cum sunt în fișier: `[{"type": "allow" | "disallow", "path": "…"}]`. Cel mult 100; când
  -- grupul are mai multe, `rules_total` spune câte.
  rules          jsonb not null check (jsonb_typeof(rules) = 'array' and jsonb_array_length(rules) <= 100),
  rules_total    integer not null check (rules_total >= 0),
  -- Adresa citită (după redirecționări) și răspunsul ei: 200 = fișier citit; 404 și 410 = site-ul nu are robots.txt.
  -- Orice alt răspuns e o eroare a citirii și nu scrie niciun rând (regula 8).
  robots_url     text not null check (robots_url ~ '^https?://' and length(robots_url) <= 2048),
  http_status    smallint not null check (http_status in (200, 404, 410)),

  sync_run_id    uuid references public.sync_runs (id) on delete set null,
  collected_at   timestamptz not null,
  payload_hash   text not null check (payload_hash ~ '^[0-9a-f]{64}$'),
  schema_version text not null,
  updated_at     timestamptz not null default now(),

  unique (tenant_id, brand_id, robot, checked_on),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict,
  -- Verificarea formei e în constrângerea coloanei; aici doar numărul, când e o listă.
  check (jsonb_typeof(rules) <> 'array' or rules_total >= jsonb_array_length(rules)),
  check (rule_scope <> 'none' or rules = '[]'::jsonb),
  check (http_status = 200 or rule_scope = 'none')
);
comment on table public.ai_crawler_access is
  'Ce spune robots.txt al site-ului despre roboții AI (decizia BG): o citire pe zi, brand și robot. Scris doar de worker. Starea se calculează din reguli (metrics.ai_crawler_status).';
create index ai_crawler_access_brand_day_idx on public.ai_crawler_access (tenant_id, brand_id, checked_on desc);
create trigger ai_crawler_access_updated_at before update on public.ai_crawler_access
  for each row execute function private.set_updated_at();

alter table public.ai_crawler_access enable row level security;
revoke all on public.ai_crawler_access from public, anon, authenticated;
grant select on public.ai_crawler_access to authenticated;
grant all on public.ai_crawler_access to service_role;

create policy ai_crawler_access_select on public.ai_crawler_access for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy ai_crawler_access_insert on public.ai_crawler_access for insert to authenticated
  with check (false);
create policy ai_crawler_access_update on public.ai_crawler_access for update to authenticated
  using (false);
create policy ai_crawler_access_delete on public.ai_crawler_access for delete to authenticated
  using (false);

-- 2. Starea, din reguli ------------------------------------------------------------------------------------------------------

-- Efectul unui grup de reguli asupra întregului site (RFC 9309): `allowed` = nicio restricție; `blocked` = tot site-ul e
-- interzis; `partial` = o parte e interzisă.
--   · o regulă fără cale nu restrânge nimic;
--   · `*` la sfârșitul căii nu schimbă potrivirea, iar `*` singur e totuna cu `/`;
--   · la reguli de aceeași lungime câștigă `Allow`, deci un `Disallow` cu un `Allow` identic nu interzice nimic;
--   · tot site-ul e interzis doar când există `Disallow: /` și niciun `Allow`; cu un `Allow` mai precis rămâne o parte
--     deschisă, deci `partial`.
create function metrics.robots_rules_effect(p_rules jsonb)
returns text language sql immutable set search_path = '' as $$
  with r as (
    select lower(e ->> 'type') as type,
           case when regexp_replace(e ->> 'path', '\*+$', '') = '' then '/' else regexp_replace(e ->> 'path', '\*+$', '') end as stem
    from jsonb_array_elements(case when jsonb_typeof(p_rules) = 'array' then p_rules else '[]'::jsonb end) e
    where jsonb_typeof(e) = 'object' and coalesce(btrim(e ->> 'path'), '') <> ''
  ), d as (
    select r.stem from r
    where r.type = 'disallow' and not exists (select 1 from r a where a.type = 'allow' and a.stem = r.stem)
  )
  select case
    when not exists (select 1 from d) then 'allowed'
    when exists (select 1 from d where d.stem = '/') and not exists (select 1 from r where r.type = 'allow') then 'blocked'
    else 'partial'
  end;
$$;
comment on function metrics.robots_rules_effect(jsonb) is
  'Efectul unui grup de reguli robots.txt asupra întregului site: allowed, partial sau blocked (decizia BG, RFC 9309).';

-- Starea unui robot: când fișierul îl numește, efectul regulilor lui; altfel `unspecified` (se aplică regula generală).
create function metrics.ai_crawler_status(p_rule_scope text, p_rules jsonb)
returns text language sql immutable set search_path = '' as $$
  select case when p_rule_scope = 'robot' then metrics.robots_rules_effect(p_rules) else 'unspecified' end;
$$;
comment on function metrics.ai_crawler_status(text, jsonb) is
  'Starea unui robot AI în robots.txt: allowed, partial, blocked sau unspecified (fișierul nu îl numește; decizia BG).';

-- Pentru un robot nenumit: ce îi permite regula generală. Fără niciun grup (sau fără fișier) nu există restricții.
create function metrics.ai_crawler_general_effect(p_rule_scope text, p_rules jsonb)
returns text language sql immutable set search_path = '' as $$
  select case p_rule_scope when 'general' then metrics.robots_rules_effect(p_rules) when 'none' then 'allowed' end;
$$;
comment on function metrics.ai_crawler_general_effect(text, jsonb) is
  'Pentru un robot AI nenumit în robots.txt: efectul regulii generale (allowed, partial, blocked). NULL când robotul e numit (decizia BG).';

revoke all on all functions in schema metrics from public, anon;
grant execute on all functions in schema metrics to authenticated, service_role;

-- 3. Ultima citire a brandului -----------------------------------------------------------------------------------------------

-- `checked_on` null = nicio citire încă (`domain_set` spune dacă brandul are măcar un domeniu configurat).
-- `previous` = starea de dinaintea ultimei schimbări a robotului și ziua citirii în care s-a văzut schimbarea; null când
-- starea nu s-a schimbat de la prima citire.
create function public.brand_ai_crawler_access(p_brand_id uuid)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_domain text;
  v_day    date;
  v_out    jsonb;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  select b.tenant_id, nullif(btrim(b.domain), '') into v_tenant, v_domain from public.brands b where b.id = p_brand_id;
  select max(a.checked_on) into v_day
  from public.ai_crawler_access a
  where a.tenant_id = v_tenant and a.brand_id = p_brand_id;
  if v_day is null then
    return jsonb_build_object('checked_on', null, 'domain_set', v_domain is not null);
  end if;

  with h as (
    select a.robot, a.checked_on,
           metrics.ai_crawler_status(a.rule_scope, a.rules) as status,
           metrics.ai_crawler_general_effect(a.rule_scope, a.rules) as general_effect
    from public.ai_crawler_access a
    where a.tenant_id = v_tenant and a.brand_id = p_brand_id
  ), w as (
    select h.robot, h.checked_on, h.status, h.general_effect,
           lag(h.status) over (partition by h.robot order by h.checked_on) as prev_status,
           lag(h.general_effect) over (partition by h.robot order by h.checked_on) as prev_general
    from h
  ), chg as (
    select distinct on (w.robot) w.robot, w.checked_on as changed_on, w.prev_status, w.prev_general
    from w
    where w.prev_status is not null
      and (w.prev_status <> w.status or coalesce(w.prev_general, '') <> coalesce(w.general_effect, ''))
    order by w.robot, w.checked_on desc
  )
  select jsonb_build_object(
           'checked_on', v_day,
           'domain_set', v_domain is not null,
           'robots_url', min(a.robots_url),
           'file_found', bool_and(a.http_status = 200),
           'robots', jsonb_agg(jsonb_build_object(
             'robot', a.robot, 'operator', a.operator, 'purpose', a.purpose,
             'status', metrics.ai_crawler_status(a.rule_scope, a.rules),
             'general_effect', metrics.ai_crawler_general_effect(a.rule_scope, a.rules),
             'rules', a.rules, 'rules_total', a.rules_total,
             'previous', case when c.robot is null then null else jsonb_build_object(
               'status', c.prev_status, 'general_effect', c.prev_general, 'changed_on', c.changed_on) end)
             order by a.position, a.robot))
    into v_out
  from public.ai_crawler_access a
  left join chg c on c.robot = a.robot
  where a.tenant_id = v_tenant and a.brand_id = p_brand_id and a.checked_on = v_day;

  return v_out;
end;
$$;
comment on function public.brand_ai_crawler_access(uuid) is
  'Ultima citire a fișierului robots.txt pentru roboții AI (decizia BG): starea fiecărui robot, regulile aplicate și ultima schimbare. SECURITY INVOKER; verifică has_brand_access (E8).';
revoke all on function public.brand_ai_crawler_access(uuid) from public, anon;
grant execute on function public.brand_ai_crawler_access(uuid) to authenticated, service_role;
