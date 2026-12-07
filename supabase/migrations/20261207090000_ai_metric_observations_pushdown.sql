-- BL: indicatorii AI se calculează doar din rândurile brandului și ale perioadei cerute.
--
-- Pe 7 dec. 2026 cardurile paginii „Vizibilitate în AI” afișau „Metricile nu au putut fi calculate”. `brand_metrics`
-- depășea limita de timp a bazei (8 secunde pentru utilizatorii autentificați). Trei cauze, toate în drumul
-- `private.metric_observations` -> `public.ai_metric_observations`:
--
--   1. Vederea își construia răspunsurile într-un CTE (`answers`, apoi `assistants`) folosit de mai multe ramuri.
--      Postgres materializează un asemenea CTE, deci filtrul pe brand și pe perioadă se aplica abia după ce erau citite
--      TOATE răspunsurile AI vizibile utilizatorului (toate brandurile, tot istoricul), fiecare cu verificarea citărilor
--      proprii. Costul creștea cu fiecare colectare; de la decizia BK colectarea e zilnică și include răspunsurile ChatGPT.
--   2. Ramura `ai_sov` verifica „brandul și concurenții măsurați în aceeași zi, pe același motor” cu două subinterogări
--      EXISTS peste tot istoricul brandului, iar `ai_brand_observations` nu avea index pe zi.
--   3. Fiindcă planul părea scump, Postgres îl compila (JIT) la fiecare cerere. Pentru o agregare scurtă pe un brand,
--      compilarea durează mai mult decât calculul; o pagină face 12 asemenea cereri (6 indicatori, două perioade).
--
-- Corecția păstrează exact aceleași coloane, aceleași valori și aceleași drepturi (vedere INVOKER, RLS neschimbat):
--   1. fiecare ramură citește direct `ai_answers`, grupat pe (tenant, brand, zi): filtrul ajunge la indexul
--      `ai_answers_brand_crawl_idx`; citările proprii se caută doar în ramura `ai_owned_citation_rate`;
--   2. `ai_sov` se numără întâi pe (zi, motor), cu `having` pentru regula „ambele părți” (decizia AW), apoi se adună
--      pe zi. Motorul face parte din ce se numără distinct, deci suma pe motoare este numărătoarea pe zi. Index nou pe
--      (tenant, brand, zi, motor);
--   3. `private.metric_observations` rulează fără compilare JIT (setare doar pe funcție, nu pe bază).
-- Formulele și definițiile din registru nu se schimbă: nicio versiune nouă de metrică.
-- Măsurat local pe un volum sintetic (204.000 de răspunsuri, 1.020.000 de citări, 213.000 de prezențe): cei 6 indicatori
-- ai paginii, de la 13,1 s la 0,9 s, cu rezultate identice rând cu rând.
-- Decizia: docs/decisions.md, BL. Registrul: docs/metrics/registry.md.

-- 1. Index pe ziua măsurării, ca la `ai_answers` -------------------------------------------------------------------------------
create index ai_brand_observations_brand_crawl_idx
  on public.ai_brand_observations (tenant_id, brand_id, crawl_at, engine);

-- 2. Vederea, fără CTE-uri materializate ---------------------------------------------------------------------------------------
create or replace view public.ai_metric_observations
with (security_invoker = true) as
select a.tenant_id, a.brand_id, 'ai_mention_rate'::text as metric_key, a.crawl_at as date, null::numeric as value,
       count(*) filter (where a.status = 'brand_present')::numeric as numerator,
       count(*) filter (where a.status <> 'technical_error')::numeric as denominator
from public.ai_answers a
where a.surface = 'ai_search'
group by a.tenant_id, a.brand_id, a.crawl_at
union all
select a.tenant_id, a.brand_id, 'ai_owned_citation_rate', a.crawl_at, null,
       count(*) filter (where a.status <> 'technical_error' and exists (
         select 1 from public.ai_citations c
         where c.tenant_id = a.tenant_id and c.brand_id = a.brand_id and c.engine = a.engine and c.keyword_id = a.keyword_id
           and c.crawl_at = a.crawl_at and c.device = a.device and c.is_own_domain))::numeric,
       count(*) filter (where a.status <> 'technical_error')::numeric
from public.ai_answers a
where a.surface = 'ai_search'
group by a.tenant_id, a.brand_id, a.crawl_at
union all
select a.tenant_id, a.brand_id, 'ai_valid_answers', a.crawl_at, count(*) filter (where a.status <> 'technical_error')::numeric, null, null
from public.ai_answers a
where a.surface = 'ai_search'
group by a.tenant_id, a.brand_id, a.crawl_at
union all
select a.tenant_id, a.brand_id, 'ai_overviews_mention_rate', a.crawl_at, null,
       count(*) filter (where a.status = 'brand_present')::numeric,
       count(*) filter (where a.status <> 'technical_error')::numeric
from public.ai_answers a
where a.surface = 'ai_overview'
group by a.tenant_id, a.brand_id, a.crawl_at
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
  'Fiecare ramură grupează direct pe (tenant, brand, zi), ca filtrele cererii să ajungă la indexuri (decizia BL).';

-- 3. Fără compilare JIT pentru observațiile metricilor --------------------------------------------------------------------------
-- Setarea e locală funcției: se aplică interogării dinamice din ea și se restabilește la ieșire. Acoperă toate sursele de
-- observații (GA4, Search Console, Clarity, SEOmonitor, reclame, mențiuni, AI), toate agregări scurte pe un brand.
alter function private.metric_observations(text, text, uuid, uuid, text, date, date, text) set jit = off;

-- 4. Gardă ---------------------------------------------------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
                 where n.nspname = 'public' and c.relname = 'ai_metric_observations' and c.relkind = 'v'
                   and c.reloptions @> array['security_invoker=true']) then
    raise exception 'ai_metric_observations trebuie să rămână vedere INVOKER (RLS al utilizatorului)';
  end if;
  if pg_catalog.pg_get_viewdef('public.ai_metric_observations'::regclass) ~* '^\s*with\s' then
    raise exception 'ai_metric_observations nu are voie să pornească dintr-un CTE: filtrele n-ar mai ajunge la tabele';
  end if;
end;
$$;
