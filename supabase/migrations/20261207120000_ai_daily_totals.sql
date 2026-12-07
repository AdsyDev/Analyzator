-- BM: totaluri zilnice pregătite pentru pagina „Vizibilitate în AI”.
--
-- Cererea proprietarului produsului (7 dec. 2026): paginile să nu mai recalculeze totul din rândurile brute la fiecare
-- deschidere. Răspunsurile AI se schimbă doar când se termină o colectare, dar fiecare cerere a paginii le renumăra:
-- cardurile, platformele, evoluția, sursele citate (cu extragerea domeniului din fiecare adresă citată) și tipurile de
-- domenii (din tot istoricul).
--
--   1. `ai_answer_daily`: răspunsurile pe zi, platformă, suprafață și grup (total, valide, cu brandul, cu citare proprie);
--   2. `ai_cited_domain_daily`: domeniile citate pe zi, platformă și grup (răspunsuri, citări, dacă e site-ul propriu);
--   3. `ai_daily_pending`: zilele ale căror rânduri brute s-au schimbat de la ultima pregătire. Le marchează triggere pe
--      `ai_answers` și `ai_citations`, în aceeași tranzacție cu scrierea; o reimportare identică nu marchează nimic;
--   4. `refresh_ai_daily`: pregătește zilele marcate ale unui brand. O cheamă workerul după colectare (doar service_role);
--   5. vederile `*_current`: totalurile pregătite, iar pentru zilele marcate, numărătoarea din rândurile brute. Cititorii
--      trec prin ele, deci rezultatul e mereu cel al rândurilor brute, oricât ar întârzia pregătirea;
--   6. cititorii: `ai_metric_observations` (cardurile și tendințele), `brand_ai_engines`, `brand_ai_trends` și
--      `private.ai_cited_domains` (sursele citate și tipurile de domenii).
--
-- O singură definiție a fiecărei numărători: funcțiile `private.ai_*_daily_live`, folosite și la pregătire, și pentru
-- zilele marcate. Regulile de numărare sunt cele dinainte (răspuns valid = orice stare în afară de eroare tehnică).
-- Formulele și definițiile din registru nu se schimbă: nicio versiune nouă de metrică.
-- Lista răspunsurilor, matricea pe teme și matricea de Concurență citesc în continuare rândurile brute.
-- Decizia: docs/decisions.md, BM. Contract: docs/contracts/ai-daily.md.

-- 1. Tabelele ------------------------------------------------------------------------------------------------------------------

create table public.ai_answer_daily (
  tenant_id      uuid not null,
  brand_id       uuid not null,
  crawl_at       date not null,
  engine         text not null,
  surface        text not null,
  -- `ai_answers.attributed_group_id`. Numele grupului se citește la cerere din `keyword_groups`, ca o redenumire să nu
  -- ceară o pregătire nouă.
  group_id       text not null,
  total          integer not null check (total > 0),
  -- Orice stare în afară de eroare tehnică.
  valid          integer not null check (valid between 0 and total),
  present        integer not null check (present between 0 and valid),
  -- Răspunsuri valide cu cel puțin o citare a site-ului propriu.
  owned_citation integer not null check (owned_citation between 0 and valid),
  refreshed_at   timestamptz not null default now(),
  primary key (tenant_id, brand_id, crawl_at, engine, surface, group_id),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict
);
comment on table public.ai_answer_daily is
  'Totaluri pregătite ale răspunsurilor AI pe zi, platformă, suprafață și grup (decizia BM). Scrise doar de refresh_ai_daily; cititorii trec prin ai_answer_daily_current.';

create table public.ai_cited_domain_daily (
  tenant_id    uuid not null,
  brand_id     uuid not null,
  crawl_at     date not null,
  engine       text not null,
  group_id     text not null,
  -- `metrics.citation_domain(url)`: gazda, cu litere mici, fără „www.”.
  domain       text not null check (domain <> ''),
  -- Răspunsuri valide care citează domeniul; un răspuns cu două citări ale aceluiași domeniu se numără o dată.
  answers      integer not null check (answers > 0),
  citations    integer not null check (citations >= answers),
  owned        boolean not null,
  refreshed_at timestamptz not null default now(),
  primary key (tenant_id, brand_id, crawl_at, engine, group_id, domain),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict
);
comment on table public.ai_cited_domain_daily is
  'Totaluri pregătite ale domeniilor citate în răspunsurile AI valide, pe zi, platformă și grup (decizia BM). Scrise doar de refresh_ai_daily; cititorii trec prin ai_cited_domain_daily_current.';

create table public.ai_daily_pending (
  tenant_id uuid not null,
  brand_id  uuid not null,
  crawl_at  date not null,
  marked_at timestamptz not null default now(),
  primary key (tenant_id, brand_id, crawl_at),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict
);
comment on table public.ai_daily_pending is
  'Zilele ale căror răspunsuri AI sau citări s-au schimbat de la ultima pregătire a totalurilor (decizia BM). Cât o zi e aici, cititorii o numără din rândurile brute.';

do $$
declare
  t text;
begin
  foreach t in array array['ai_answer_daily', 'ai_cited_domain_daily', 'ai_daily_pending'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy %I on public.%I for select to authenticated using (brand_id in (select private.accessible_brand_ids()))', t || '_select', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (false)', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (false)', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (false)', t || '_delete', t);
  end loop;
end;
$$;

-- 2. Marcarea zilelor schimbate ------------------------------------------------------------------------------------------------
-- Triggere pe instrucțiune, cu tabelele de tranziție: o scriere de o mie de rânduri marchează zilele o singură dată.
-- `on conflict do update` (nu `do nothing`) blochează rândul marcajului: o pregătire pornită în același timp așteaptă
-- sfârșitul scrierii și abia apoi numără, deci nu poate șterge un marcaj al unor rânduri pe care nu le-a văzut.
-- Ordinea (ziua, descrescător) e aceeași ca în `refresh_ai_daily`, ca două tranzacții să nu se blocheze reciproc.
-- La actualizare se compară doar coloanele din care se numără: colectarea reimportă ultimele 35 de zile în fiecare
-- dimineață, iar rândurile neschimbate nu trebuie să ceară o pregătire nouă.

create function private.ai_answers_mark_daily() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at)
    select d.tenant_id, d.brand_id, d.crawl_at from (select distinct n.tenant_id, n.brand_id, n.crawl_at from new_rows n) d
    order by d.crawl_at desc, d.tenant_id, d.brand_id
    on conflict (tenant_id, brand_id, crawl_at) do update set marked_at = now();
  elsif tg_op = 'DELETE' then
    insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at)
    select d.tenant_id, d.brand_id, d.crawl_at from (select distinct o.tenant_id, o.brand_id, o.crawl_at from old_rows o) d
    order by d.crawl_at desc, d.tenant_id, d.brand_id
    on conflict (tenant_id, brand_id, crawl_at) do update set marked_at = now();
  else
    insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at)
    select d.tenant_id, d.brand_id, d.crawl_at from (
      select o.tenant_id, o.brand_id, o.crawl_at from old_rows o join new_rows n on n.id = o.id
      where (o.tenant_id, o.brand_id, o.crawl_at, o.engine, o.surface, o.device, o.keyword_id, o.status, o.attributed_group_id)
            is distinct from (n.tenant_id, n.brand_id, n.crawl_at, n.engine, n.surface, n.device, n.keyword_id, n.status, n.attributed_group_id)
      union
      select n.tenant_id, n.brand_id, n.crawl_at from old_rows o join new_rows n on n.id = o.id
      where (o.tenant_id, o.brand_id, o.crawl_at, o.engine, o.surface, o.device, o.keyword_id, o.status, o.attributed_group_id)
            is distinct from (n.tenant_id, n.brand_id, n.crawl_at, n.engine, n.surface, n.device, n.keyword_id, n.status, n.attributed_group_id)
    ) d
    order by d.crawl_at desc, d.tenant_id, d.brand_id
    on conflict (tenant_id, brand_id, crawl_at) do update set marked_at = now();
  end if;
  return null;
end;
$$;

create function private.ai_citations_mark_daily() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at)
    select d.tenant_id, d.brand_id, d.crawl_at from (select distinct n.tenant_id, n.brand_id, n.crawl_at from new_rows n) d
    order by d.crawl_at desc, d.tenant_id, d.brand_id
    on conflict (tenant_id, brand_id, crawl_at) do update set marked_at = now();
  elsif tg_op = 'DELETE' then
    insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at)
    select d.tenant_id, d.brand_id, d.crawl_at from (select distinct o.tenant_id, o.brand_id, o.crawl_at from old_rows o) d
    order by d.crawl_at desc, d.tenant_id, d.brand_id
    on conflict (tenant_id, brand_id, crawl_at) do update set marked_at = now();
  else
    insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at)
    select d.tenant_id, d.brand_id, d.crawl_at from (
      select o.tenant_id, o.brand_id, o.crawl_at from old_rows o join new_rows n on n.id = o.id
      where (o.tenant_id, o.brand_id, o.crawl_at, o.engine, o.device, o.keyword_id, o.url, o.is_own_domain)
            is distinct from (n.tenant_id, n.brand_id, n.crawl_at, n.engine, n.device, n.keyword_id, n.url, n.is_own_domain)
      union
      select n.tenant_id, n.brand_id, n.crawl_at from old_rows o join new_rows n on n.id = o.id
      where (o.tenant_id, o.brand_id, o.crawl_at, o.engine, o.device, o.keyword_id, o.url, o.is_own_domain)
            is distinct from (n.tenant_id, n.brand_id, n.crawl_at, n.engine, n.device, n.keyword_id, n.url, n.is_own_domain)
    ) d
    order by d.crawl_at desc, d.tenant_id, d.brand_id
    on conflict (tenant_id, brand_id, crawl_at) do update set marked_at = now();
  end if;
  return null;
end;
$$;

revoke all on function private.ai_answers_mark_daily() from public, anon, authenticated;
revoke all on function private.ai_citations_mark_daily() from public, anon, authenticated;

create trigger ai_answers_mark_daily_insert after insert on public.ai_answers
  referencing new table as new_rows for each statement execute function private.ai_answers_mark_daily();
create trigger ai_answers_mark_daily_update after update on public.ai_answers
  referencing old table as old_rows new table as new_rows for each statement execute function private.ai_answers_mark_daily();
create trigger ai_answers_mark_daily_delete after delete on public.ai_answers
  referencing old table as old_rows for each statement execute function private.ai_answers_mark_daily();
create trigger ai_citations_mark_daily_insert after insert on public.ai_citations
  referencing new table as new_rows for each statement execute function private.ai_citations_mark_daily();
create trigger ai_citations_mark_daily_update after update on public.ai_citations
  referencing old table as old_rows new table as new_rows for each statement execute function private.ai_citations_mark_daily();
create trigger ai_citations_mark_daily_delete after delete on public.ai_citations
  referencing old table as old_rows for each statement execute function private.ai_citations_mark_daily();

-- 3. Numărătoarea din rândurile brute, pe o zi a unui brand ------------------------------------------------------------------
-- Singura definiție a totalurilor. INVOKER: un utilizator autentificat citește prin RLS (zilele marcate), workerul cu
-- service role primește clientul și brandul explicit.

create function private.ai_answer_daily_live(p_tenant_id uuid, p_brand_id uuid, p_day date)
returns table (engine text, surface text, group_id text, total integer, valid integer, present integer, owned_citation integer)
language sql stable set search_path = '' as $$
  select a.engine, a.surface, a.attributed_group_id,
         count(*)::integer,
         (count(*) filter (where a.status <> 'technical_error'))::integer,
         (count(*) filter (where a.status = 'brand_present'))::integer,
         (count(*) filter (where a.status <> 'technical_error' and exists (
            select 1 from public.ai_citations c
            where c.tenant_id = a.tenant_id and c.brand_id = a.brand_id and c.engine = a.engine and c.keyword_id = a.keyword_id
              and c.crawl_at = a.crawl_at and c.device = a.device and c.is_own_domain)))::integer
  from public.ai_answers a
  where a.tenant_id = p_tenant_id and a.brand_id = p_brand_id and a.crawl_at = p_day
  group by a.engine, a.surface, a.attributed_group_id;
$$;

create function private.ai_cited_domain_daily_live(p_tenant_id uuid, p_brand_id uuid, p_day date)
returns table (engine text, group_id text, domain text, answers integer, citations integer, owned boolean)
language sql stable set search_path = '' as $$
  select x.engine, x.group_id, x.domain, count(distinct (x.keyword_id, x.device))::integer, count(*)::integer, bool_or(x.is_own_domain)
  from (
    select a.engine, a.attributed_group_id as group_id, metrics.citation_domain(c.url) as domain, c.keyword_id, c.device, c.is_own_domain
    from public.ai_citations c
    join public.ai_answers a
      on a.tenant_id = c.tenant_id and a.brand_id = c.brand_id and a.engine = c.engine and a.keyword_id = c.keyword_id
     and a.crawl_at = c.crawl_at and a.device = c.device
    where c.tenant_id = p_tenant_id and c.brand_id = p_brand_id and c.crawl_at = p_day and a.status <> 'technical_error'
  ) x
  where x.domain is not null
  group by x.engine, x.group_id, x.domain;
$$;

revoke all on function private.ai_answer_daily_live(uuid, uuid, date) from public, anon;
revoke all on function private.ai_cited_domain_daily_live(uuid, uuid, date) from public, anon;
grant execute on function private.ai_answer_daily_live(uuid, uuid, date) to authenticated, service_role;
grant execute on function private.ai_cited_domain_daily_live(uuid, uuid, date) to authenticated, service_role;

-- 4. Pregătirea ----------------------------------------------------------------------------------------------------------------

create function public.refresh_ai_daily(p_tenant_id uuid, p_brand_id uuid, p_max_days integer default 14)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_days date[];
  v_left integer;
begin
  if p_tenant_id is null or p_brand_id is null or p_max_days is null or p_max_days not between 1 and 5000 then
    raise exception 'Parametri invalizi' using errcode = '22023';
  end if;
  -- Regula 3: brandul trebuie să fie al clientului primit; toate interogările de mai jos filtrează pe amândouă.
  if not exists (select 1 from public.brands b where b.id = p_brand_id and b.tenant_id = p_tenant_id) then
    raise exception 'Brandul nu aparține acestui client' using errcode = '22023';
  end if;

  -- Cele mai noi zile întâi: sunt cele pe care le deschide pagina. Blocarea marcajelor ține pe loc scrierile aceleiași
  -- zile până la sfârșitul pregătirii și așteaptă scrierile deja pornite (vezi triggerele).
  select array_agg(x.crawl_at) into v_days from (
    select p.crawl_at from public.ai_daily_pending p
    where p.tenant_id = p_tenant_id and p.brand_id = p_brand_id
    order by p.crawl_at desc limit p_max_days for update
  ) x;
  if v_days is null then
    return jsonb_build_object('refreshed', 0, 'remaining', 0);
  end if;

  delete from public.ai_answer_daily d where d.tenant_id = p_tenant_id and d.brand_id = p_brand_id and d.crawl_at = any (v_days);
  insert into public.ai_answer_daily (tenant_id, brand_id, crawl_at, engine, surface, group_id, total, valid, present, owned_citation)
  select p_tenant_id, p_brand_id, d.day, l.engine, l.surface, l.group_id, l.total, l.valid, l.present, l.owned_citation
  from unnest(v_days) d (day) cross join lateral private.ai_answer_daily_live(p_tenant_id, p_brand_id, d.day) l;

  delete from public.ai_cited_domain_daily d where d.tenant_id = p_tenant_id and d.brand_id = p_brand_id and d.crawl_at = any (v_days);
  insert into public.ai_cited_domain_daily (tenant_id, brand_id, crawl_at, engine, group_id, domain, answers, citations, owned)
  select p_tenant_id, p_brand_id, d.day, l.engine, l.group_id, l.domain, l.answers, l.citations, l.owned
  from unnest(v_days) d (day) cross join lateral private.ai_cited_domain_daily_live(p_tenant_id, p_brand_id, d.day) l;

  delete from public.ai_daily_pending p where p.tenant_id = p_tenant_id and p.brand_id = p_brand_id and p.crawl_at = any (v_days);
  select count(*)::integer into v_left from public.ai_daily_pending p where p.tenant_id = p_tenant_id and p.brand_id = p_brand_id;
  return jsonb_build_object('refreshed', cardinality(v_days), 'remaining', v_left);
end;
$$;
comment on function public.refresh_ai_daily(uuid, uuid, integer) is
  'Pregătește totalurile AI ale unui brand pentru cel mult p_max_days zile marcate, cele mai noi întâi, și întoarce câte au rămas (decizia BM). Doar service_role: o cheamă workerul după colectare. Verifică și filtrează explicit clientul și brandul.';
revoke all on function public.refresh_ai_daily(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.refresh_ai_daily(uuid, uuid, integer) to service_role;

-- 5. Ce citesc cititorii: pregătit, iar pentru zilele marcate, din rândurile brute -------------------------------------------------

create view public.ai_answer_daily_current
with (security_invoker = true) as
select d.tenant_id, d.brand_id, d.crawl_at, d.engine, d.surface, d.group_id, d.total, d.valid, d.present, d.owned_citation
from public.ai_answer_daily d
where not exists (select 1 from public.ai_daily_pending p
                  where p.tenant_id = d.tenant_id and p.brand_id = d.brand_id and p.crawl_at = d.crawl_at)
union all
select p.tenant_id, p.brand_id, p.crawl_at, l.engine, l.surface, l.group_id, l.total, l.valid, l.present, l.owned_citation
from public.ai_daily_pending p
cross join lateral private.ai_answer_daily_live(p.tenant_id, p.brand_id, p.crawl_at) l;
comment on view public.ai_answer_daily_current is
  'Totalurile răspunsurilor AI pe zi: cele pregătite, iar pentru zilele marcate în ai_daily_pending, numărate din rândurile brute. Mereu egale cu rândurile brute (decizia BM).';

create view public.ai_cited_domain_daily_current
with (security_invoker = true) as
select d.tenant_id, d.brand_id, d.crawl_at, d.engine, d.group_id, d.domain, d.answers, d.citations, d.owned
from public.ai_cited_domain_daily d
where not exists (select 1 from public.ai_daily_pending p
                  where p.tenant_id = d.tenant_id and p.brand_id = d.brand_id and p.crawl_at = d.crawl_at)
union all
select p.tenant_id, p.brand_id, p.crawl_at, l.engine, l.group_id, l.domain, l.answers, l.citations, l.owned
from public.ai_daily_pending p
cross join lateral private.ai_cited_domain_daily_live(p.tenant_id, p.brand_id, p.crawl_at) l;
comment on view public.ai_cited_domain_daily_current is
  'Domeniile citate pe zi: cele pregătite, iar pentru zilele marcate în ai_daily_pending, numărate din rândurile brute. Mereu egale cu rândurile brute (decizia BM).';

revoke all on public.ai_answer_daily_current from public, anon, authenticated;
revoke all on public.ai_cited_domain_daily_current from public, anon, authenticated;
grant select on public.ai_answer_daily_current to authenticated, service_role;
grant select on public.ai_cited_domain_daily_current to authenticated, service_role;

-- 6. Cititorii -----------------------------------------------------------------------------------------------------------------

-- 6.1 Observațiile metricilor: aceleași coloane și aceleași valori ca în decizia BL; ramura `ai_sov` e neschimbată.
create or replace view public.ai_metric_observations
with (security_invoker = true) as
select d.tenant_id, d.brand_id, 'ai_mention_rate'::text as metric_key, d.crawl_at as date, null::numeric as value,
       sum(d.present)::numeric as numerator,
       sum(d.valid)::numeric as denominator
from public.ai_answer_daily_current d
where d.surface = 'ai_search'
group by d.tenant_id, d.brand_id, d.crawl_at
union all
select d.tenant_id, d.brand_id, 'ai_owned_citation_rate', d.crawl_at, null,
       sum(d.owned_citation)::numeric,
       sum(d.valid)::numeric
from public.ai_answer_daily_current d
where d.surface = 'ai_search'
group by d.tenant_id, d.brand_id, d.crawl_at
union all
select d.tenant_id, d.brand_id, 'ai_valid_answers', d.crawl_at, sum(d.valid)::numeric, null, null
from public.ai_answer_daily_current d
where d.surface = 'ai_search'
group by d.tenant_id, d.brand_id, d.crawl_at
union all
select d.tenant_id, d.brand_id, 'ai_overviews_mention_rate', d.crawl_at, null,
       sum(d.present)::numeric,
       sum(d.valid)::numeric
from public.ai_answer_daily_current d
where d.surface = 'ai_overview'
group by d.tenant_id, d.brand_id, d.crawl_at
union all
select e.tenant_id, e.brand_id, 'ai_sov', e.crawl_at, null, sum(e.own_present)::numeric, sum(e.listed_present)::numeric
from (
  -- Pe motor și zi: motorul e parte din ce se numără distinct, deci suma pe motoare dă exact numărătoarea pe zi.
  select o.tenant_id, o.brand_id, o.crawl_at, o.engine,
         count(distinct (o.keyword_id, o.device)) filter (where o.is_own_brand and o.present) as own_present,
         count(distinct (o.keyword_id, o.device, o.observed_domain)) filter (where o.present and (o.is_own_brand or exists (
           select 1 from public.competitor_sets cs join public.competitor_set_members m on m.competitor_set_id = cs.id
           where cs.tenant_id = o.tenant_id and cs.brand_id = o.brand_id and m.domain = o.observed_domain
             and cs.effective_from = (select max(c2.effective_from) from public.competitor_sets c2
                                      where c2.tenant_id = o.tenant_id and c2.brand_id = o.brand_id and c2.effective_from <= o.crawl_at)))) as listed_present
  from public.ai_brand_observations o
  where o.status <> 'technical_error' and o.engine <> 'google_ai_overview'
  group by o.tenant_id, o.brand_id, o.crawl_at, o.engine
  -- Decizia AW: cota are sens doar unde brandul și concurenții au fost măsurați în aceeași zi, pe același motor.
  -- Un motor cu o singură parte în ziua respectivă nu intră: altfel ar ieși 0% (doar concurenți) sau 100% (doar brandul).
  having bool_or(o.is_own_brand) and bool_or(not o.is_own_brand)
) e
group by e.tenant_id, e.brand_id, e.crawl_at;

comment on view public.ai_metric_observations is
  'Observațiile metricilor AI Visibility pe ziua colectării (D-15, H-2). Metricile ai_* numără doar asistenții AI (surface = ai_search); '
  'Google AI Overviews are ai_overviews_mention_rate. Recommendation Rate nu are observații (fără semnal în sursă). '
  'ai_sov are observație doar în zilele în care brandul și concurenții au fost măsurați pe același motor (decizia AW). '
  'Răspunsurile se citesc din totalurile zilnice pregătite (ai_answer_daily_current, decizia BM); ai_sov, din prezențele brute (decizia BL).';

-- 6.2 Răspunsurile din perioadă, pe platformă, zi și grup, cu filtrele paginii. Aceleași filtre și același nume de grup
-- ca `private.ai_scope`, dar din totaluri.
create function private.ai_scope_daily(p_brand_id uuid, p_start date, p_end date, p_engine text, p_group text)
returns table (engine text, crawl_at date, group_id text, group_name text, total bigint, valid bigint, present bigint)
language sql stable set search_path = '' as $$
  select d.engine, d.crawl_at, d.group_id,
         coalesce((select g.name from public.keyword_groups g where g.brand_id = p_brand_id and g.group_id = d.group_id order by g.collected_at desc limit 1), d.group_id),
         sum(d.total), sum(d.valid), sum(d.present)
  from public.ai_answer_daily_current d
  where d.tenant_id = (select b.tenant_id from public.brands b where b.id = p_brand_id)
    and d.brand_id = p_brand_id and d.crawl_at between p_start and p_end
    and (p_engine is null or d.engine = private.ai_engine_db(p_engine))
    and (p_group is null or exists (select 1 from public.keyword_groups g where g.brand_id = p_brand_id and g.group_id = d.group_id and g.name = p_group))
  group by d.engine, d.crawl_at, d.group_id;
$$;
revoke all on function private.ai_scope_daily(uuid, date, date, text, text) from public, anon;
grant execute on function private.ai_scope_daily(uuid, date, date, text, text) to authenticated, service_role;

-- 6.3 Platformele: aceleași câmpuri și aceleași valori.
create or replace function public.brand_ai_engines(p_brand_id uuid, p_start date, p_end date, p_kind text default 'custom', p_group text default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare v_cmp jsonb;
begin
  perform private.ai_check(p_brand_id, p_start, p_end, null, p_group);
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then return jsonb_build_object('connected', false); end if;
  v_cmp := metrics.comparison_period(p_start, p_end, coalesce(p_kind, 'custom'));
  return jsonb_build_object('connected', true, 'engines', coalesce((
    select jsonb_agg(jsonb_build_object(
      'engine', private.ai_engine_ui(e.engine),
      'mention_rate', metrics.ratio(c.present, c.valid, 100),
      'delta_pp', metrics.change(metrics.ratio(c.present, c.valid, 100), metrics.ratio(p.present, p.valid, 100), 'percent') -> 'absolute_change',
      'valid_answers', coalesce(c.valid, 0), 'total_answers', coalesce(c.total, 0),
      'status', case when coalesce(c.valid, 0) = 0 then 'unavailable' when c.valid < 50 then 'insufficient_sample' when c.errors > 0 then 'partial' else 'ok' end)
      order by e.ord)
    from (values ('openai', 1), ('gemini', 2), ('perplexity', 3), ('google_ai_overview', 4)) e (engine, ord)
    left join (select s.engine, sum(s.total)::bigint as total, sum(s.valid)::bigint as valid, sum(s.present)::bigint as present,
                      sum(s.total - s.valid)::bigint as errors
               from private.ai_scope_daily(p_brand_id, p_start, p_end, null, p_group) s group by s.engine) c on c.engine = e.engine
    left join (select s.engine, sum(s.valid)::bigint as valid, sum(s.present)::bigint as present
               from private.ai_scope_daily(p_brand_id, (v_cmp ->> 'start')::date, (v_cmp ->> 'end')::date, null, p_group) s group by s.engine) p on p.engine = e.engine
    where c.engine is not null), '[]'::jsonb));
end;
$$;

-- 6.4 Evoluția pe platforme: aceleași puncte.
create or replace function public.brand_ai_trends(p_brand_id uuid, p_start date, p_end date, p_engine text default null, p_group text default null)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
begin
  perform private.ai_check(p_brand_id, p_start, p_end, p_engine, p_group);
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then return jsonb_build_object('connected', false); end if;
  return jsonb_build_object('connected', true, 'trends', coalesce((
    select jsonb_agg(jsonb_build_object('engine', private.ai_engine_ui(e.engine),
      'status', case when exists (select 1 from private.ai_scope_daily(p_brand_id, p_start, p_end, private.ai_engine_ui(e.engine), p_group) s where s.valid > 0) then 'ok' else 'unavailable' end,
      'points', (select jsonb_agg(jsonb_build_object('date', d.day, 'value', metrics.ratio(t.present, t.valid, 100)) order by d.day)
                 from generate_series(p_start, p_end, interval '1 day') g (ts) cross join lateral (select g.ts::date as day) d
                 left join (select s.crawl_at, sum(s.valid)::bigint as valid, sum(s.present)::bigint as present
                            from private.ai_scope_daily(p_brand_id, p_start, p_end, private.ai_engine_ui(e.engine), p_group) s group by s.crawl_at) t on t.crawl_at = d.day))
      order by e.ord)
    from (values ('openai', 1), ('gemini', 2), ('perplexity', 3), ('google_ai_overview', 4)) e (engine, ord)
    where (p_engine is null or e.engine = private.ai_engine_db(p_engine))
      and exists (select 1 from private.ai_scope_daily(p_brand_id, p_start, p_end, private.ai_engine_ui(e.engine), p_group))), '[]'::jsonb));
end;
$$;

-- 6.5 Domeniile citate într-un interval, cu tipul lor: aceeași semnătură și aceleași rânduri, din totaluri.
create or replace function private.ai_cited_domains(p_brand_id uuid, p_tenant_id uuid, p_start date, p_end date, p_engine text, p_group text, p_set_on date)
returns table (domain text, type text, origin text, manual_type text, answers bigint, citations bigint, last_cited_on date)
language sql stable set search_path = '' as $$
  with cited as (
    select d.domain, bool_or(d.owned) as owned, sum(d.answers)::bigint as answers, sum(d.citations)::bigint as citations, max(d.crawl_at) as last_cited_on
    from public.ai_cited_domain_daily_current d
    where d.tenant_id = p_tenant_id and d.brand_id = p_brand_id and d.crawl_at between p_start and p_end
      and (p_engine is null or d.engine = private.ai_engine_db(p_engine))
      and (p_group is null or exists (select 1 from public.keyword_groups g where g.brand_id = p_brand_id and g.group_id = d.group_id and g.name = p_group))
    group by d.domain
  ), rivals as (
    -- Domeniile setului de competitori în vigoare la data cerută.
    select regexp_replace(lower(m.domain), '^www\.', '') as domain
    from public.competitor_set_members m
    where m.tenant_id = p_tenant_id and m.brand_id = p_brand_id and m.domain is not null
      and m.competitor_set_id = (select cs.id from public.competitor_sets cs
                                 where cs.tenant_id = p_tenant_id and cs.brand_id = p_brand_id and cs.effective_from <= p_set_on
                                 order by cs.effective_from desc limit 1)
  )
  select c.domain, t.j ->> 'type', t.j ->> 'origin', dt.type, c.answers, c.citations, c.last_cited_on
  from cited c
  left join public.domain_types dt on dt.tenant_id = p_tenant_id and dt.brand_id = p_brand_id and dt.domain = c.domain
  cross join lateral (select metrics.domain_type(c.owned, dt.type, exists (select 1 from rivals r where metrics.domain_within(c.domain, r.domain))) as j) t;
$$;

-- 6.6 Sursele citate: numărul de răspunsuri valide vine tot din totaluri; restul funcției e neschimbat.
create or replace function public.brand_ai_cited_sources(p_brand_id uuid, p_start date, p_end date, p_engine text default null, p_group text default null, p_kind text default 'custom')
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_cmp jsonb;
  v_valid bigint;
  v_prev_valid bigint;
  v_sources jsonb;
  v_types jsonb;
  v_domains bigint;
  v_citations bigint;
begin
  perform private.ai_check(p_brand_id, p_start, p_end, p_engine, p_group);
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then return jsonb_build_object('connected', false); end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_cmp := metrics.comparison_period(p_start, p_end, coalesce(p_kind, 'custom'));

  select coalesce(sum(s.valid), 0)::bigint into v_valid
  from private.ai_scope_daily(p_brand_id, p_start, p_end, p_engine, p_group) s;
  select coalesce(sum(s.valid), 0)::bigint into v_prev_valid
  from private.ai_scope_daily(p_brand_id, (v_cmp ->> 'start')::date, (v_cmp ->> 'end')::date, p_engine, p_group) s;

  with cur as (
    select * from private.ai_cited_domains(p_brand_id, v_tenant, p_start, p_end, p_engine, p_group, p_end)
  ), prev as (
    select d.domain, d.answers from private.ai_cited_domains(p_brand_id, v_tenant, (v_cmp ->> 'start')::date, (v_cmp ->> 'end')::date, p_engine, p_group, p_end) d
  ), top as (
    select c.*, metrics.ratio(c.answers, v_valid, 100) as share,
           -- Ponderea din perioada de comparație: un domeniu necitat atunci are zero măsurat, dacă perioada are răspunsuri valide.
           metrics.ratio(coalesce(p.answers, 0), v_prev_valid, 100) as prev_share
    from cur c left join prev p on p.domain = c.domain
    order by c.answers desc, c.domain limit 200
  ), kinds (type, ord) as (
    values ('retailer', 1), ('publication', 2), ('forum', 3), ('competitor', 4), ('own', 5), ('other', 6), ('unclassified', 7)
  ), totals as (
    select coalesce(c.type, 'unclassified') as type, count(*) as domains, sum(c.citations) as citations from cur c group by 1
  )
  select
    (select coalesce(jsonb_agg(jsonb_build_object(
        'domain', t.domain, 'type', t.type, 'type_origin', t.origin,
        -- `kind` și `brand_id` rămân pentru versiunea anterioară a interfeței.
        'kind', case when t.type = 'own' then 'owned' else 'third_party' end, 'brand_id', case when t.type = 'own' then p_brand_id end,
        'count', t.answers, 'share', round(t.share, 2),
        'delta_pp', round((metrics.change(t.share, t.prev_share, 'percent') ->> 'absolute_change')::numeric, 2))
        order by t.answers desc, t.domain), '[]'::jsonb) from top t),
    (select jsonb_agg(jsonb_build_object(
        'type', k.type, 'domains', coalesce(x.domains, 0), 'citations', coalesce(x.citations, 0),
        'share', round(metrics.ratio(coalesce(x.citations, 0), (select sum(y.citations) from totals y), 100), 2)) order by k.ord)
     from kinds k left join totals x on x.type = k.type),
    (select count(*) from cur),
    (select coalesce(sum(c.citations), 0) from cur c)
  into v_sources, v_types, v_domains, v_citations;

  return jsonb_build_object(
    'connected', true,
    'valid_answers', v_valid,
    'comparison', jsonb_build_object('start', v_cmp -> 'start', 'end', v_cmp -> 'end', 'valid_answers', v_prev_valid),
    'domains_total', v_domains,
    'citations_total', v_citations,
    'sources', v_sources,
    'types', v_types);
end;
$$;

-- 7. Istoricul existent --------------------------------------------------------------------------------------------------------
-- Fiecare zi cu răspunsuri sau citări e marcată, apoi pregătită cu aceeași funcție pe care o cheamă workerul.
-- Triggerele există deja, deci o scriere din timpul migrației își marchează zilele singură.
set statement_timeout = 0;

insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at)
select a.tenant_id, a.brand_id, a.crawl_at from public.ai_answers a group by 1, 2, 3
union
select c.tenant_id, c.brand_id, c.crawl_at from public.ai_citations c group by 1, 2, 3
on conflict (tenant_id, brand_id, crawl_at) do nothing;

do $$
declare
  b record;
  r jsonb;
  v_days integer := 0;
begin
  for b in select distinct p.tenant_id, p.brand_id from public.ai_daily_pending p loop
    loop
      r := public.refresh_ai_daily(b.tenant_id, b.brand_id, 60);
      v_days := v_days + (r ->> 'refreshed')::integer;
      exit when (r ->> 'remaining')::integer = 0;
    end loop;
  end loop;
  raise notice 'ai_daily: % zile pregătite', v_days;
end;
$$;

reset statement_timeout;

-- 8. Gardă ---------------------------------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relname in ('ai_answer_daily_current', 'ai_cited_domain_daily_current', 'ai_metric_observations')
               and not coalesce(c.reloptions @> array['security_invoker=true'], false)) then
    raise exception 'vederile AI trebuie să rămână INVOKER (RLS al utilizatorului)';
  end if;
end;
$$;
