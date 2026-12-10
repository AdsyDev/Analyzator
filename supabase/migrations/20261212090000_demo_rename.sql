-- Decizia CD (10 dec. 2026, la cererea proprietarului produsului): contul demonstrativ nu mai poartă numele unui produs real.
-- Brandul „aspirina.ro” devine „Cont Demo”, cu domeniul fictiv cont-demo.example, iar numele vechi dispare din toate datele
-- demonstrative: cuvinte cheie, pagini, mențiuni, conturi sociale, răspunsuri AI, campanii, partea tehnică.
--
--   1. Generatorul (funcțiile `private.demo_*`, `public.demo_setup`, `public.demo_generate`) e rescris cu numele nou. Corpurile
--      sunt cele din 20261211090000_demo_tenant.sql, cu numele, domeniul, adresele și textele înlocuite; semnăturile, drepturile
--      și regulile (doar clientul marcat `is_demo`, doar `service_role`) rămân aceleași. O singură schimbare de comportament:
--      textul unei mențiuni se rescrie la fiecare rulare (eticheta de sentiment odată pusă rămâne), ca numele nou să ajungă
--      și în mențiunile deja scrise.
--   2. `private.demo_rename_from_aspirina` trece contul existent pe numele nou: redenumește brandul (același id, deci accesul
--      dat rămâne), șterge din clientul demonstrativ rândurile care poartă numele vechi și traficul zilnic. La rularea
--      următoare, `demo-refresh-daily` vede contul fără date și rescrie tot istoricul. Jurnalul de audit nu se atinge: e
--      istoric și păstrează numele vechi în cele câteva rânduri de configurare de la creare.
--
-- Niciun client real nu e atins: funcția pornește de la `tenants.is_demo`, trece prin `private.demo_require` și filtrează
-- fiecare ștergere pe `tenant_id` și `brand_id`.

-- ---------------------------------------------------------------------------------------------------------------------
-- 1. Generatorul, cu numele nou
-- ---------------------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.demo_cited_sources()
 RETURNS TABLE(ord integer, domain text, path text, type text, weight numeric)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select v.ord, v.domain, v.path, v.type, v.weight from (values
    (1, 'cont-demo.example', '/sfaturi/raceala-sau-gripa', 'own', 0.0),
    (2, 'sfatulfarmacistului.example', '/ghid/raceala', 'publication', 0.20),
    (3, 'sanatatea-familiei.example', '/articole/durere-de-cap', 'publication', 0.17),
    (4, 'farmacia-de-acasa.example', '/produse/calmante', 'retailer', 0.15),
    (5, 'farmaonline.example', '/categorie/raceala-si-gripa', 'retailer', 0.11),
    (6, 'forum-sanatate.example', '/discutii/ce-luati-pentru-raceala', 'forum', 0.09),
    (7, 'medic-de-familie.example', '/intrebari/febra', 'publication', 0.08),
    (8, 'febrosan.example', '/produs', 'competitor', 0.09),
    (9, 'dolvex.example', '/despre', 'competitor', 0.06),
    (10, 'algonis.example', '/sfaturi', 'competitor', 0.03),
    (11, 'racilin.example', '/intrebari', 'competitor', 0.02)
  ) v (ord, domain, path, type, weight);
$function$;

CREATE OR REPLACE FUNCTION private.demo_config(p_tenant_id uuid, p_brand_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_seo uuid := private.demo_conn(p_brand_id, 'seomonitor');
  v_set uuid := private.demo_uuid(p_brand_id::text || ':competitor-set:1');
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  -- Conexiunile active fac paginile „conectate”; fără token, colectorii le sar. Cea arhivată („demo”) e doar
  -- proveniența rândurilor pentru sursele care se consideră conectate după rulări (paid, social, mențiuni, competiție).
  insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id, display_name, currency, status)
  values
    (private.demo_conn(p_brand_id, 'ga4'), p_tenant_id, p_brand_id, 'ga4', 'demo-ga4', 'Cont Demo (date demonstrative)', null, 'active'),
    (private.demo_conn(p_brand_id, 'gsc'), p_tenant_id, p_brand_id, 'gsc', 'demo-gsc', 'Cont Demo (date demonstrative)', null, 'active'),
    (private.demo_conn(p_brand_id, 'clarity'), p_tenant_id, p_brand_id, 'clarity', 'demo-clarity', 'Cont Demo (date demonstrative)', null, 'active'),
    (v_seo, p_tenant_id, null, 'seomonitor', 'demo-seomonitor', 'Demo (date demonstrative)', null, 'active'),
    (private.demo_conn(p_brand_id, 'demo'), p_tenant_id, p_brand_id, 'demo', 'demo', 'Date demonstrative', 'RON', 'archived')
  on conflict (id) do nothing;

  insert into public.keyword_groups (tenant_id, brand_id, source_id, campaign_id, group_id, name, group_type, brand_type, mapping_version, collected_at, payload_hash, schema_version)
  select p_tenant_id, p_brand_id, v_seo, '900001', g.group_id, g.name, 'group', g.brand_type, 1, now(), private.demo_hash('group|' || g.group_id), 'demo-1'
  from (values
    ('9100', 'Toate cuvintele', null),
    ('9101', 'Brand', 'branded'),
    ('9102', 'Durere de cap', 'nonbranded'),
    ('9103', 'Răceală și gripă', 'nonbranded'),
    ('9104', 'Febră', 'nonbranded'),
    ('9105', 'Dureri musculare', 'nonbranded')
  ) g (group_id, name, brand_type)
  on conflict (tenant_id, brand_id, source_id, campaign_id, group_id) do nothing;

  -- Asocierea grupurilor cu brandul nu se mai poate schimba sau șterge (tabel fără UPDATE/DELETE): se scrie o dată.
  insert into public.seomonitor_group_mappings (tenant_id, source_id, campaign_id, group_id, version, effective_from, mapping_kind, brand_id, brand_type, is_primary_visibility, note)
  select p_tenant_id, v_seo, '900001', g.group_id, 1, date '2025-01-01', 'brand', p_brand_id, g.brand_type, g.group_id = '9100', 'Date demonstrative (decizia CA)'
  from (values ('9100', null), ('9101', 'branded'), ('9102', 'nonbranded'), ('9103', 'nonbranded'), ('9104', 'nonbranded'), ('9105', 'nonbranded')) g (group_id, brand_type)
  on conflict (tenant_id, source_id, campaign_id, group_id, version) do nothing;

  insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, group_ids, last_updated, collected_at, payload_hash, schema_version)
  select p_tenant_id, p_brand_id, v_seo, '900001', k.keyword_id, k.keyword, k.is_branded, k.search_volume, array[k.group_id, '9100'],
         (now() at time zone 'Europe/Bucharest')::date, now(), private.demo_hash('keyword|' || k.keyword_id), 'demo-1'
  from private.demo_keywords() k
  union all
  -- Numele competitorilor, urmărite doar pentru volumul de căutare (cota de căutări pe brand).
  select p_tenant_id, p_brand_id, v_seo, '900001', (910900 + c.ord)::text, lower(c.name), false, c.volume, array['9100'],
         (now() at time zone 'Europe/Bucharest')::date, now(), private.demo_hash('keyword|c' || c.ord), 'demo-1'
  from private.demo_competitors() c
  on conflict (tenant_id, brand_id, source_id, keyword_id) do update
    set search_volume = excluded.search_volume, last_updated = excluded.last_updated, collected_at = excluded.collected_at;

  if not exists (select 1 from public.competitor_sets s where s.tenant_id = p_tenant_id and s.brand_id = p_brand_id) then
    insert into public.competitor_sets (id, tenant_id, brand_id, version, effective_from, note)
    values (v_set, p_tenant_id, p_brand_id, 1, date '2025-01-01', 'Competitori inventați pentru contul demonstrativ');
    insert into public.competitor_set_members (tenant_id, brand_id, competitor_set_id, name, domain, color, sort_order, listening_keywords, social_handles, ads_advertiser_ids)
    select p_tenant_id, p_brand_id, v_set, c.name, c.domain, c.color, c.ord, array[lower(c.name)], array[lower(c.name)], array[c.advertiser_id]
    from private.demo_competitors() c;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_config_actor(p_tenant_id uuid, p_brand_id uuid, p_actor uuid, p_to date)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.brand_terms (tenant_id, brand_id, competitor, term, created_by)
  select p_tenant_id, p_brand_id, null, 'cont demo', p_actor
  where not exists (select 1 from public.brand_terms t where t.tenant_id = p_tenant_id and t.brand_id = p_brand_id and t.competitor is null and t.term = 'cont demo');
  insert into public.brand_terms (tenant_id, brand_id, competitor, term, created_by)
  select p_tenant_id, p_brand_id, lower(c.name), lower(c.name), p_actor
  from private.demo_competitors() c
  where not exists (select 1 from public.brand_terms t where t.tenant_id = p_tenant_id and t.brand_id = p_brand_id and t.competitor = lower(c.name) and t.term = lower(c.name));

  insert into public.domain_types (tenant_id, brand_id, domain, type, created_by)
  select p_tenant_id, p_brand_id, d.domain, d.type, p_actor
  from (
    select 'cont-demo.example' as domain, 'own' as type
    union all select c.domain, 'competitor' from private.demo_competitors() c
    union all select s.domain, s.type from private.demo_cited_sources() s where s.type not in ('own', 'competitor')
  ) d
  on conflict (tenant_id, brand_id, domain) do nothing;

  insert into public.index_urls (tenant_id, brand_id, url, created_by)
  select p_tenant_id, p_brand_id, 'https://cont-demo.example' || u.path, p_actor
  from (values ('/'), ('/dureri-de-cap'), ('/raceala-si-gripa'), ('/unde-gasesti'), ('/prospect'), ('/sfaturi/raceala-sau-gripa')) u (path)
  on conflict (tenant_id, brand_id, url_md5) do nothing;

  -- Bugetul lunar de paid, pentru luna zilei `p_to` și luna dinainte.
  insert into public.paid_budgets (tenant_id, brand_id, plan_from, plan_to, amount, currency, note, created_by)
  select p_tenant_id, p_brand_id, m.first_day, (m.first_day + interval '1 month' - interval '1 day')::date, 52000, 'RON', 'Buget lunar (date demonstrative)', p_actor
  from (select date_trunc('month', p_to)::date as first_day union select (date_trunc('month', p_to) - interval '1 month')::date) m
  where not exists (select 1 from public.paid_budgets b where b.tenant_id = p_tenant_id and b.brand_id = p_brand_id and b.plan_from = m.first_day);

  insert into public.annotations (tenant_id, brand_id, occurred_on, label, modules, created_by)
  select p_tenant_id, p_brand_id, a.occurred_on, a.label, a.modules, p_actor
  from (
    select (date_trunc('month', p_to) - interval '1 month' + interval '11 days')::date as occurred_on, 'Campanie nouă pe Meta' as label, array['overview', 'paid', 'social', 'traffic'] as modules
    union all
    select (date_trunc('month', p_to) - interval '1 month' + interval '19 days')::date, 'Articol nou pe site', array['overview', 'seo', 'traffic', 'ai']
  ) a
  where a.occurred_on <= p_to
    and not exists (select 1 from public.annotations x where x.tenant_id = p_tenant_id and x.brand_id = p_brand_id and x.occurred_on = a.occurred_on and lower(x.label) = lower(a.label));
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_ai(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'seomonitor');
  v_run uuid := private.demo_run(p_brand_id, 'seomonitor', p_to);
  v_rows integer;
  v_total integer := 0;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, device, keyword_id, crawl_at, era, content, content_format,
                                 my_brand_present, any_brand_present, rank, rank_original, sentiment, status, attributed_group_id, mapping_version,
                                 sync_run_id, collected_at, payload_hash, window_days, schema_version)
  select p_tenant_id, p_brand_id, v_conn, '900001', x.engine, x.surface, x.device, x.keyword_id, x.d, 'keyword',
         case x.status
           when 'technical_error' then null
           when 'refusal' then 'Nu pot răspunde la această întrebare. (Răspuns demonstrativ, scris pentru prezentare.)'
           when 'brand_present' then 'Pentru „' || x.keyword || '”, recomandările generale sunt odihna, hidratarea și, la nevoie, un medicament fără prescripție, folosit conform prospectului. '
             || 'Printre opțiunile menționate de surse se numără Cont Demo' || case when x.n4 < 0.5 then ', alături de Febrosan' else '' end
             || '. Dacă simptomele persistă, cere sfatul medicului sau al farmacistului. (Răspuns demonstrativ, scris pentru prezentare.)'
           else 'Pentru „' || x.keyword || '”, recomandările generale sunt odihna și hidratarea. Sursele consultate menționează '
             || case when x.n4 < 0.4 then 'Febrosan și Dolvex' when x.n4 < 0.7 then 'Febrosan' else 'mai multe opțiuni din farmacie' end
             || '. Dacă simptomele persistă, cere sfatul medicului sau al farmacistului. (Răspuns demonstrativ, scris pentru prezentare.)'
         end,
         case when x.status = 'technical_error' then null else 'markdown' end,
         case x.status when 'brand_present' then true when 'brand_absent' then false end,
         case x.status when 'brand_present' then true when 'brand_absent' then x.n4 < 0.7 end,
         case when x.status = 'brand_present' then 1 + floor(x.n3 * 4)::integer end,
         case when x.status = 'brand_present' then (1 + floor(x.n3 * 4)::integer)::text end,
         case when x.status = 'brand_present' then case when x.n5 < 0.55 then 'positive' when x.n5 < 0.95 then 'neutral' else 'negative' end end,
         x.status, x.group_id, 1, v_run, now(),
         private.demo_hash('answer|' || p_brand_id::text || '|' || x.seed), 1, 'demo-1'
  from (
    select y.*,
           case when y.n1 < 0.012 then 'refusal'
                when y.n2 < least(0.9, greatest(0.05, y.p_present)) then 'brand_present' else 'brand_absent' end as status
    from (
      select g.d::date as d, e.engine, e.surface, e.device, k.keyword_id, k.keyword, k.group_id,
             g.d::date::text || '|' || e.engine || '|' || k.keyword_id as seed,
             e.base + s.shift + 0.10 * private.demo_wave(g.d::date, 'ai|' || e.engine, 90) + 0.06 * (g.d::date - date '2026-01-01') / 365.0 as p_present,
             private.demo_noise('a1|' || g.d::date::text || e.engine || k.keyword_id) as n1,
             private.demo_noise('a2|' || g.d::date::text || e.engine || k.keyword_id) as n2,
             private.demo_noise('a3|' || g.d::date::text || e.engine || k.keyword_id) as n3,
             private.demo_noise('a4|' || g.d::date::text || e.engine || k.keyword_id) as n4,
             private.demo_noise('a5|' || g.d::date::text || e.engine || k.keyword_id) as n5
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
      cross join (values ('openai', 'ai_search', 'none', 0.44), ('gemini', 'ai_search', 'none', 0.36), ('perplexity', 'ai_search', 'none', 0.50),
                         ('google_ai_overview', 'ai_overview', 'desktop', 0.30)) e (engine, surface, device, base)
      cross join private.demo_keywords() k
      join (values ('9102', 0.04), ('9103', 0.09), ('9104', 0.00), ('9105', -0.13)) s (group_id, shift) on s.group_id = k.group_id
    ) y
  ) x
  on conflict (tenant_id, brand_id, engine, keyword_id, crawl_at, device) do update
    set content = excluded.content, my_brand_present = excluded.my_brand_present, any_brand_present = excluded.any_brand_present, rank = excluded.rank,
        rank_original = excluded.rank_original, sentiment = excluded.sentiment, status = excluded.status,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  -- Citările: domeniul propriu apare în cam 40 % din răspunsurile cu brand; celelalte surse după ponderea lor.
  delete from public.ai_citations c where c.tenant_id = p_tenant_id and c.brand_id = p_brand_id and c.crawl_at between p_from and p_to;
  insert into public.ai_citations (tenant_id, brand_id, source_id, engine, device, keyword_id, crawl_at, url, position, is_own_domain, sync_run_id, collected_at, payload_hash, schema_version)
  select p_tenant_id, p_brand_id, v_conn, x.engine, x.device, x.keyword_id, x.crawl_at, 'https://' || x.domain || x.path,
         row_number() over (partition by x.engine, x.device, x.keyword_id, x.crawl_at order by x.pick)::integer, x.type = 'own', v_run, now(),
         private.demo_hash('citation|' || p_brand_id::text || '|' || x.crawl_at::text || '|' || x.engine || '|' || x.keyword_id || '|' || x.domain), 'demo-1'
  from (
    select a.engine, a.device, a.keyword_id, a.crawl_at, s.domain, s.path, s.type,
           private.demo_noise('cp|' || a.crawl_at::text || a.engine || a.keyword_id || s.domain) as pick
    from public.ai_answers a
    cross join private.demo_cited_sources() s
    where a.tenant_id = p_tenant_id and a.brand_id = p_brand_id and a.crawl_at between p_from and p_to
      and a.status in ('brand_present', 'brand_absent')
      and private.demo_noise('ci|' || a.crawl_at::text || a.engine || a.keyword_id || s.domain)
          < case when s.type = 'own' then case when a.status = 'brand_present' then 0.42 else 0.04 end else s.weight * 2.6 end
  ) x;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, device, keyword_id, crawl_at, observed_domain, is_own_brand, present,
                                            any_brand_present, rank, rank_original, sentiment, status, attributed_group_id, mapping_version,
                                            sync_run_id, collected_at, payload_hash, window_days, schema_version)
  select p_tenant_id, p_brand_id, v_conn, '900001', x.engine, x.device, x.keyword_id, x.crawl_at, x.domain, x.is_own, x.present, x.any_present,
         case when x.present then x.rank end, case when x.present then x.rank::text end, case when x.is_own then x.sentiment end,
         x.status, x.group_id, 1, v_run, now(),
         private.demo_hash('observation|' || p_brand_id::text || '|' || x.crawl_at::text || '|' || x.engine || '|' || x.keyword_id || '|' || x.domain), 1, 'demo-1'
  from (
    select a.engine, a.device, a.keyword_id, a.crawl_at, a.status, a.attributed_group_id as group_id, a.sentiment, a.any_brand_present as any_present,
           o.domain, o.is_own,
           case when o.is_own then a.status = 'brand_present'
                else a.status in ('brand_present', 'brand_absent')
                     and private.demo_noise('ob|' || a.crawl_at::text || a.engine || a.keyword_id || o.domain)
                         < 0.52 * o.strength * (1 + 0.25 * private.demo_wave(a.crawl_at, 'obs|' || o.domain, 80)) end as present,
           case when o.is_own then a.rank else 1 + floor(5 * private.demo_noise('or|' || a.crawl_at::text || a.engine || a.keyword_id || o.domain))::integer end as rank
    from public.ai_answers a
    cross join (
      select 'cont-demo.example' as domain, true as is_own, 1.0 as strength
      union all select c.domain, false, c.strength from private.demo_competitors() c
    ) o
    where a.tenant_id = p_tenant_id and a.brand_id = p_brand_id and a.crawl_at between p_from and p_to
  ) x
  on conflict (tenant_id, brand_id, engine, keyword_id, crawl_at, device, observed_domain) do update
    set present = excluded.present, any_brand_present = excluded.any_brand_present, rank = excluded.rank, rank_original = excluded.rank_original,
        sentiment = excluded.sentiment, status = excluded.status, sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_clarity(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'clarity');
  v_run uuid := private.demo_run(p_brand_id, 'clarity', p_to);
  v_rows integer;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.clarity_daily (tenant_id, brand_id, date, dimension, dimension_value, sessions, bot_sessions, distinct_users, pages_per_session, scroll_depth,
                                    engagement_time, dead_click_count, rage_click_count, quickback_click, excessive_scroll, script_error_count, error_click_count,
                                    source_id, sync_run_id, collected_at, payload_hash, window_days, schema_version)
  select p_tenant_id, p_brand_id, x.date, x.dimension, x.value, x.sessions, round(x.sessions * 0.03), round(x.sessions * 0.79),
         round(2.1 + 0.5 * x.n1 + x.depth_shift / 40.0, 2),
         round(least(95, 48 + x.depth_shift + 8 * x.n2 + 3 * private.demo_wave(x.date, 'scroll', 64)), 2),
         round(62 + 30 * x.n3 + x.depth_shift, 1),
         round(x.sessions * x.friction * (0.060 + 0.03 * x.n1) * (1 + 0.25 * private.demo_wave(x.date, 'dead', 58))),
         round(x.sessions * x.friction * (0.010 + 0.008 * x.n2) * (1 + 0.30 * private.demo_wave(x.date, 'rage', 46))),
         round(x.sessions * x.friction * (0.045 + 0.02 * x.n3)),
         round(x.sessions * 0.008), round(x.sessions * 0.024), round(x.sessions * x.friction * 0.009),
         v_conn, v_run, now(), private.demo_hash('clarity|' || p_brand_id::text || '|' || x.date::text || '|' || x.dimension || '|' || x.value), 1, 'demo-1'
  from (
    select t.date, v.dimension, v.value, v.friction, v.depth_shift,
           round(t.sessions * 0.91 * v.share)::bigint as sessions,
           private.demo_noise('c1|' || t.date::text || v.value) as n1,
           private.demo_noise('c2|' || t.date::text || v.value) as n2,
           private.demo_noise('c3|' || t.date::text || v.value) as n3
    from (
      select w.date, sum(w.sessions) as sessions from public.web_daily w
      where w.tenant_id = p_tenant_id and w.brand_id = p_brand_id and w.date between p_from and p_to and w.window_days = 1
      group by w.date
    ) t
    cross join (values
      ('all', 'all', 1.00, 1.0, 0),
      ('device', 'mobile', 0.68, 1.15, -4), ('device', 'pc', 0.28, 0.70, 7), ('device', 'tablet', 0.04, 0.95, 2),
      ('page', 'https://cont-demo.example/', 0.25, 0.8, -6), ('page', 'https://cont-demo.example/dureri-de-cap', 0.17, 1.0, 5),
      ('page', 'https://cont-demo.example/raceala-si-gripa', 0.14, 0.9, 4), ('page', 'https://cont-demo.example/sfaturi/raceala-sau-gripa', 0.12, 0.7, 12),
      ('page', 'https://cont-demo.example/sfaturi/febra-la-adulti', 0.10, 0.8, 10), ('page', 'https://cont-demo.example/unde-gasesti', 0.08, 2.1, -12),
      ('page', 'https://cont-demo.example/prospect', 0.07, 1.6, 15), ('page', 'https://cont-demo.example/intrebari-frecvente', 0.07, 1.2, 1)
    ) v (dimension, value, share, friction, depth_shift)
  ) x
  where x.sessions > 0
  on conflict (tenant_id, brand_id, date, dimension, dimension_value) do update
    set sessions = excluded.sessions, bot_sessions = excluded.bot_sessions, distinct_users = excluded.distinct_users,
        pages_per_session = excluded.pages_per_session, scroll_depth = excluded.scroll_depth, engagement_time = excluded.engagement_time,
        dead_click_count = excluded.dead_click_count, rage_click_count = excluded.rage_click_count, quickback_click = excluded.quickback_click,
        excessive_scroll = excluded.excessive_scroll, script_error_count = excluded.script_error_count, error_click_count = excluded.error_click_count,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_listening(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date, p_actor uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'demo');
  v_run uuid := private.demo_run(p_brand_id, 'planable_listening', p_to);
  v_rows integer;
  v_total integer := 0;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.mentions (tenant_id, brand_id, native_id, url, source_name, published_at, text, sentiment, sentiment_reviewed_by, sentiment_reviewed_at, language, country,
                               collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id, author_is_owned, author_name,
                               engagement, source_sentiment)
  select p_tenant_id, p_brand_id, x.native_id,
         case when x.host is not null then 'https://' || x.host || '/p/' || substr(x.native_id, 3, 10) end,
         x.source_name, x.published_at, x.body,
         case when x.reviewed then x.tone else 'unknown' end,
         case when x.reviewed then p_actor end,
         case when x.reviewed then x.published_at + interval '1 day' end,
         'ro', 'RO', now(), 'api', private.demo_hash('mention|' || p_brand_id::text || '|' || x.native_id), 'Europe/Bucharest', 'demo-1', v_conn, v_run, false, x.author,
         floor(power(private.demo_noise('me|' || x.native_id), 3) * 140)::bigint, x.tone
  from (
    select y.*,
           -- Mențiunile mai vechi de două zile sunt deja verificate de un om; cele noi așteaptă verificarea.
           (p_actor is not null and y.d <= p_to - 2 and private.demo_noise('mv|' || y.native_id) < 0.9) as reviewed,
           (y.d::timestamp + make_interval(hours => 7 + floor(private.demo_noise('mh|' || y.native_id) * 15)::integer, mins => floor(private.demo_noise('mm|' || y.native_id) * 60)::integer))
             at time zone 'Europe/Bucharest' as published_at,
           (array['Facebook', 'Facebook', 'Facebook', 'Instagram', 'Instagram', 'TikTok', 'Forum Sănătate', 'Forum Sănătate', 'Știri locale', 'Blog de familie', 'Recenzii farmacii', 'Web'])
             [1 + floor(y.n_src * 12)::integer] as source_name,
           (array[null, null, null, null, null, null, 'forum-sanatate.example', 'forum-sanatate.example', 'stiri-locale.example', 'blog-de-familie.example', 'recenzii-farmacii.example', 'sanatatea-familiei.example'])
             [1 + floor(y.n_src * 12)::integer] as host,
           (array['Ioana M.', 'Andrei P.', 'Maria D.', 'Cristi V.', 'Elena S.', 'Radu T.', 'Ana B.', 'Mihai C.', 'Oana L.', 'Dan R.'])[1 + floor(private.demo_noise('ma|' || y.native_id) * 10)::integer] as author,
           case when y.n_tone < 0.46 then 'positive' when y.n_tone < 0.87 then 'neutral' else 'negative' end as tone,
           case
             when y.n_tone < 0.46 then (array[
               'Am găsit Cont Demo la farmacia din colț, livrarea a fost rapidă. Recomand.',
               'Articolul de pe site-ul Cont Demo despre răceală sau gripă mi-a fost de mare ajutor.',
               'Îmi place că pe site-ul Cont Demo găsești prospectul explicat pe înțelesul tuturor.',
               'Am comandat de pe site-ul unei farmacii partenere Cont Demo și a venit a doua zi.'
             ])[1 + floor(y.n_text * 4)::integer]
             when y.n_tone < 0.87 then (array[
               'Știe cineva dacă Cont Demo se găsește și la farmaciile din orașele mici?',
               'Am văzut reclama Cont Demo la televizor. Are cineva o părere?',
               'Caut lista de farmacii partenere Cont Demo, unde o găsesc?',
               'Am citit pe site-ul Cont Demo ghidul pentru sezonul rece, îl las aici pentru cine are nevoie.'
             ])[1 + floor(y.n_text * 4)::integer]
             else (array[
               'Am căutat Cont Demo la trei farmacii și nu era pe stoc nicăieri.',
               'Mi se pare că prețul la Cont Demo a crescut față de anul trecut.',
               'Site-ul Cont Demo se încarcă greu pe telefon, am renunțat să mai caut.',
               'Livrarea comenzii Cont Demo a întârziat patru zile.'
             ])[1 + floor(y.n_text * 4)::integer]
           end as body
    from (
      select g.d::date as d, 's:' || md5(p_brand_id::text || '|mention|' || g.d::date::text || '|' || i.i::text) as native_id,
             private.demo_noise('ms|' || g.d::date::text || i.i::text) as n_src,
             private.demo_noise('mt|' || g.d::date::text || i.i::text) as n_tone,
             private.demo_noise('mx|' || g.d::date::text || i.i::text) as n_text
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
      cross join lateral generate_series(1, greatest(1, round(11 * private.demo_level(g.d::date, 'mentions', 45, 0.35))::integer)) i (i)
    ) y
  ) x
  on conflict (tenant_id, brand_id, native_id) do update
    -- Textul e al generatorului și se rescrie la fiecare rulare (așa a ajuns numele nou în mențiunile vechi); eticheta de
    -- sentiment odată pusă nu se mai schimbă.
    set text = excluded.text,
        sentiment = case when public.mentions.sentiment_reviewed_by is null then excluded.sentiment else public.mentions.sentiment end,
        sentiment_reviewed_at = case when public.mentions.sentiment_reviewed_by is null then excluded.sentiment_reviewed_at else public.mentions.sentiment_reviewed_at end,
        sentiment_reviewed_by = coalesce(public.mentions.sentiment_reviewed_by, excluded.sentiment_reviewed_by),
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.listening_trackers (tenant_id, brand_id, kind, keyword_id, label, covered_from, covered_to, complete, last_seen_at, source_id, sync_run_id)
  select p_tenant_id, p_brand_id, t.kind, t.keyword_id, t.label, p_from, p_to, true, now(), v_conn, v_run
  from (values ('brand', 'demo-brand', 'Cont Demo'), ('topic', 'demo-topic-raceala', 'răceală și gripă'), ('topic', 'demo-topic-cap', 'dureri de cap'), ('topic', 'demo-topic-febra', 'febră')) t (kind, keyword_id, label)
  on conflict (tenant_id, brand_id, kind, keyword_id) do update
    set covered_from = least(public.listening_trackers.covered_from, excluded.covered_from),
        covered_to = greatest(public.listening_trackers.covered_to, excluded.covered_to),
        last_seen_at = excluded.last_seen_at, sync_run_id = excluded.sync_run_id;

  insert into public.topic_mentions (tenant_id, brand_id, keyword_id, native_id, platform, published_at, sentiment, engagement, language_text,
                                     source_id, sync_run_id, collected_at, payload_hash, schema_version)
  select p_tenant_id, p_brand_id, x.keyword_id, x.native_id,
         (array['facebook', 'facebook', 'instagram', 'tiktok', 'web'])[1 + floor(private.demo_noise('tp|' || x.native_id) * 5)::integer],
         (x.d::timestamp + make_interval(hours => 7 + floor(private.demo_noise('th|' || x.native_id) * 15)::integer)) at time zone 'Europe/Bucharest',
         case when x.n < 0.30 then 'positive' when x.n < 0.82 then 'neutral' else 'negative' end,
         floor(power(private.demo_noise('te|' || x.native_id), 3) * 90)::bigint,
         'O discuție despre sănătate în sezonul rece, cu sfaturi și întrebări.',
         v_conn, v_run, now(), private.demo_hash('topic|' || p_brand_id::text || '|' || x.native_id), 'demo-1'
  from (
    select g.d::date as d, t.keyword_id, 's:' || md5(p_brand_id::text || '|topic|' || t.keyword_id || '|' || g.d::date::text || '|' || i.i::text) as native_id,
           private.demo_noise('tn|' || t.keyword_id || g.d::date::text || i.i::text) as n
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
    cross join (values ('demo-topic-raceala', 34, 60), ('demo-topic-cap', 22, 48), ('demo-topic-febra', 12, 52)) t (keyword_id, daily, wave_days)
    cross join lateral generate_series(1, greatest(1, round(t.daily * private.demo_level(g.d::date, t.keyword_id, t.wave_days, 0.30))::integer)) i (i)
  ) x
  on conflict (tenant_id, brand_id, keyword_id, native_id) do nothing;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.competitor_trackers (tenant_id, brand_id, source, external_id, label, display_name, covered_from, covered_to, complete, last_seen_at, source_id, sync_run_id)
  select p_tenant_id, p_brand_id, 'planable_listening', 'demo-kw-' || lower(c.name), lower(c.name), c.name, p_from, p_to, true, now(), v_conn, v_run
  from private.demo_competitors() c
  on conflict (tenant_id, brand_id, source, external_id) do update
    set covered_from = least(public.competitor_trackers.covered_from, excluded.covered_from),
        covered_to = greatest(public.competitor_trackers.covered_to, excluded.covered_to),
        last_seen_at = excluded.last_seen_at, sync_run_id = excluded.sync_run_id;

  insert into public.competitor_mentions (tenant_id, brand_id, keyword_id, native_id, platform, published_at, sentiment, source_id, sync_run_id, collected_at, payload_hash,
                                          schema_version, language_text)
  select p_tenant_id, p_brand_id, x.keyword_id, x.native_id,
         (array['facebook', 'facebook', 'instagram', 'tiktok', 'web'])[1 + floor(private.demo_noise('kp|' || x.native_id) * 5)::integer],
         (x.d::timestamp + make_interval(hours => 7 + floor(private.demo_noise('kh|' || x.native_id) * 15)::integer)) at time zone 'Europe/Bucharest',
         case when x.n < 0.38 then 'positive' when x.n < 0.84 then 'neutral' else 'negative' end,
         v_conn, v_run, now(), private.demo_hash('cmention|' || p_brand_id::text || '|' || x.native_id), 'demo-1',
         'O părere despre un produs din farmacie, scrisă în limba română.'
  from (
    select g.d::date as d, 'demo-kw-' || lower(c.name) as keyword_id,
           's:' || md5(p_brand_id::text || '|cmention|' || c.name || '|' || g.d::date::text || '|' || i.i::text) as native_id,
           private.demo_noise('kn|' || c.name || g.d::date::text || i.i::text) as n
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
    cross join private.demo_competitors() c
    cross join lateral generate_series(1, round(12 * c.strength * private.demo_level(g.d::date, 'cm|' || c.name, 50, 0.30))::integer) i (i)
  ) x
  on conflict (tenant_id, brand_id, keyword_id, native_id) do nothing;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_paid(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'demo');
  v_rows integer;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.paid_daily (tenant_id, brand_id, source, account_id, campaign_id, date, account_name, campaign_name, spend, impressions, clicks, conversions, currency,
                                 collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
  select p_tenant_id, p_brand_id, x.source, x.account_id, x.campaign_id, x.d, 'Cont Demo', x.campaign_name, x.spend, x.impressions, x.clicks,
         round(x.clicks * x.cvr * (0.8 + 0.4 * private.demo_noise('pv|' || x.seed))), 'RON',
         now(), 'api', private.demo_hash('paid|' || p_brand_id::text || '|' || x.seed), 'Europe/Bucharest', 'demo-1', v_conn, private.demo_run(p_brand_id, x.source, p_to)
  from (
    select z.*, greatest(z.clicks, round(z.clicks / (z.ctr * (0.9 + 0.2 * private.demo_noise('pi|' || z.seed)))))::bigint as impressions
    from (
      select y.*, round(y.spend / (y.cpc * (0.9 + 0.2 * private.demo_noise('pc|' || y.seed))))::bigint as clicks
      from (
        select g.d::date as d, c.source, c.account_id, c.campaign_id, c.campaign_name, c.cpc, c.ctr, c.cvr,
               g.d::date::text || '|' || c.campaign_id as seed,
               round(c.daily * private.demo_level(g.d::date, 'paid|' || c.campaign_id, c.wave_days, c.wave_amp), 2) as spend
        from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
        cross join (values
          ('google_ads', 'demo-google-ads', 'g-1001', 'Search | Brand', 260, 0.85, 0.190, 0.062, 84, 0.15),
          ('google_ads', 'demo-google-ads', 'g-1002', 'Search | Răceală și gripă', 520, 1.90, 0.058, 0.031, 84, 0.30),
          ('google_ads', 'demo-google-ads', 'g-1003', 'Performance Max | Sezon rece', 310, 1.20, 0.021, 0.018, 70, 0.25),
          ('meta_ads', 'demo-meta-ads', 'm-2001', 'Awareness | Video sezon rece', 240, 2.60, 0.009, 0.004, 56, 0.35),
          ('meta_ads', 'demo-meta-ads', 'm-2002', 'Trafic | Articole cu sfaturi', 180, 0.95, 0.017, 0.011, 56, 0.25),
          ('tiktok_ads', 'demo-tiktok-ads', 't-3001', 'Video | Sezon rece', 150, 1.40, 0.012, 0.006, 42, 0.40)
        ) c (source, account_id, campaign_id, campaign_name, daily, cpc, ctr, cvr, wave_days, wave_amp)
      ) y
    ) z
  ) x
  on conflict (tenant_id, brand_id, source, account_id, campaign_id, ad_group_id, ad_id, date, breakdown_signature, attribution_config) do update
    set spend = excluded.spend, impressions = excluded.impressions, clicks = excluded.clicks, conversions = excluded.conversions,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_search(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'gsc');
  v_run uuid := private.demo_run(p_brand_id, 'gsc', p_to);
  v_rows integer;
  v_total integer := 0;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.search_daily (tenant_id, brand_id, date, device, clicks, impressions, ctr_reported, position,
                                   source_id, sync_run_id, collected_at, payload_hash, window_days, source_timezone, data_state, schema_version)
  select p_tenant_id, p_brand_id, x.d, x.device, x.clicks, x.impressions, round(x.clicks / x.impressions, 6), x.position,
         v_conn, v_run, now(), private.demo_hash('search|' || p_brand_id::text || '|' || x.d::text || '|' || x.device), 1, 'Europe/Bucharest', 'final', 'demo-1'
  from (
    select y.d, y.device, y.clicks, y.position,
           greatest(y.clicks, round(y.clicks / (y.ctr * (0.92 + 0.16 * private.demo_noise('ctr|' || y.d::text || y.device))
                                                * (1 + 0.10 * private.demo_wave(y.d, 'gsc-ctr', 77))))) as impressions
    from (
      select g.d::date as d, v.device, v.ctr,
             round(640 * v.share * private.demo_level(g.d::date, 'gsc|' || v.device, 91, 0.10))::numeric as clicks,
             round(v.position - 0.9 * private.demo_wave(g.d::date, 'gsc-pos', 120) + 0.6 * (private.demo_noise('pos|' || g.d::date::text || v.device) - 0.5), 2) as position
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
      cross join (values ('MOBILE', 0.70, 0.043, 8.9), ('DESKTOP', 0.27, 0.031, 7.6), ('TABLET', 0.03, 0.036, 8.2)) v (device, share, ctr, position)
    ) y
  ) x
  where x.impressions > 0
  on conflict (tenant_id, brand_id, date, device) do update
    set clicks = excluded.clicks, impressions = excluded.impressions, ctr_reported = excluded.ctr_reported, position = excluded.position,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  -- Interogările acoperă cam 70 % din clicuri, ca în realitate (restul sunt interogări rare, pe care sursa nu le dă).
  insert into public.search_queries (tenant_id, brand_id, date, device, query, query_md5, page, page_md5, clicks, impressions, ctr_reported, position,
                                     source_id, sync_run_id, collected_at, payload_hash, window_days, source_timezone, data_state, schema_version)
  select p_tenant_id, p_brand_id, x.d, x.device, x.query, md5(x.query), x.page, md5(x.page), x.clicks, x.impressions,
         round(x.clicks / x.impressions, 6), x.position,
         v_conn, v_run, now(), private.demo_hash('query|' || p_brand_id::text || '|' || x.seed), 1, 'Europe/Bucharest', 'final', 'demo-1'
  from (
    select y.d, y.device, y.query, y.page, y.clicks, y.seed,
           greatest(y.clicks, 1, round((y.clicks + 0.6) / (y.ctr * (0.85 + 0.3 * private.demo_noise('qc|' || y.seed))))) as impressions,
           round(greatest(1, y.position + 1.5 * private.demo_wave(y.d, 'qpos|' || y.query, 75) + private.demo_noise('qp|' || y.seed) - 0.5), 2) as position
    from (
      select g.d::date as d, v.device, q.query, 'https://cont-demo.example' || q.page as page, q.ctr, q.position,
             g.d::date::text || '|' || v.device || '|' || q.query as seed,
             floor(640 * 0.7 * v.share * q.share * private.demo_level(g.d::date, 'q|' || q.query, 70, 0.18)
                   + private.demo_noise('qr|' || g.d::date::text || v.device || q.query))::numeric as clicks
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
      cross join (values ('MOBILE', 0.70), ('DESKTOP', 0.27), ('TABLET', 0.03)) v (device, share)
      cross join (values
        ('cont demo', '/', 0.200, 0.32, 1.2), ('cont demo pret', '/unde-gasesti', 0.055, 0.24, 1.6), ('cont demo prospect', '/prospect', 0.060, 0.38, 1.1),
        ('cont demo efervescent', '/', 0.022, 0.21, 2.3), ('cont demo pentru raceala', '/raceala-si-gripa', 0.030, 0.29, 1.4), ('site cont demo', '/', 0.018, 0.55, 1.0),
        ('dureri de cap', '/dureri-de-cap', 0.085, 0.031, 7.4), ('durere de cap frecventa', '/dureri-de-cap', 0.034, 0.046, 5.2),
        ('ce iau pentru durere de cap', '/dureri-de-cap', 0.027, 0.058, 4.1), ('migrena cauze', '/dureri-de-cap', 0.012, 0.014, 12.3),
        ('durere de cap la ceafa', '/dureri-de-cap', 0.020, 0.022, 9.1), ('remedii raceala', '/raceala-si-gripa', 0.048, 0.037, 6.2),
        ('simptome raceala', '/sfaturi/raceala-sau-gripa', 0.041, 0.026, 8.3), ('raceala sau gripa', '/sfaturi/raceala-sau-gripa', 0.062, 0.071, 3.2),
        ('tratament raceala', '/raceala-si-gripa', 0.036, 0.044, 5.3), ('cat dureaza raceala', '/sfaturi/raceala-sau-gripa', 0.033, 0.062, 4.0),
        ('nas infundat', '/sfaturi/raceala-sau-gripa', 0.011, 0.009, 15.2), ('dureri in gat', '/raceala-si-gripa', 0.019, 0.011, 14.1),
        ('febra la adulti', '/sfaturi/febra-la-adulti', 0.052, 0.074, 3.1), ('cum scad febra', '/sfaturi/febra-la-adulti', 0.047, 0.049, 5.0),
        ('frisoane fara febra', '/sfaturi/febra-la-adulti', 0.021, 0.024, 9.2), ('febra 38 la adulti', '/sfaturi/febra-la-adulti', 0.026, 0.061, 4.2),
        ('dureri musculare', '/intrebari-frecvente', 0.023, 0.019, 10.4), ('antiinflamator', '/intrebari-frecvente', 0.018, 0.012, 16.0)
      ) q (query, page, share, ctr, position)
    ) y
  ) x
  on conflict (tenant_id, brand_id, date, device, query_md5, page_md5) do update
    set clicks = excluded.clicks, impressions = excluded.impressions, ctr_reported = excluded.ctr_reported, position = excluded.position,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_seo(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'seomonitor');
  v_run uuid := private.demo_run(p_brand_id, 'seomonitor', p_to);
  v_rows integer;
  v_total integer := 0;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, url, rank, rank_status, rank_original,
                                        search_volume, keyword_status, attributed_group_id, mapping_version, sync_run_id, collected_at, payload_hash, window_days, schema_version)
  select p_tenant_id, p_brand_id, v_conn, '900001', x.keyword_id, x.device, x.d, 'cont-demo.example', 'https://cont-demo.example' || x.page, x.rank, 'ranked', x.rank::text,
         x.search_volume, 'active', x.group_id, 1, v_run, now(),
         private.demo_hash('rank|' || p_brand_id::text || '|' || x.d::text || '|' || x.keyword_id || '|' || x.device), 1, 'demo-1'
  from (
    select g.d::date as d, k.keyword_id, k.page, k.search_volume, k.group_id, v.device,
           greatest(1, case
             when k.base_rank <= 2 then k.base_rank + (private.demo_noise('rb|' || g.d::date::text || k.keyword_id || v.device) > 0.93)::integer
             else round(k.base_rank + v.shift * private.demo_noise('rm|' || k.keyword_id)
                        + (1 + k.base_rank / 5.0) * private.demo_wave(g.d::date, 'rank|' || k.keyword_id, 50 + (40 * private.demo_noise('rw|' || k.keyword_id))::integer)
                        + 1.6 * (private.demo_noise('rn|' || g.d::date::text || k.keyword_id || v.device) - 0.5))
           end)::integer as rank
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
    cross join private.demo_keywords() k
    cross join (values ('desktop', 0), ('mobile', 2)) v (device, shift)
  ) x
  on conflict (tenant_id, brand_id, keyword_id, device, date, domain) do update
    set rank = excluded.rank, rank_original = excluded.rank_original, sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.seomonitor_group_visibility_daily (tenant_id, brand_id, source_id, campaign_id, group_id, date, device, domain, visibility, visibility_original, avg_rank,
                                                        is_primary, mapping_version, sync_run_id, collected_at, payload_hash, window_days, schema_version)
  select p_tenant_id, p_brand_id, v_conn, '900001', '9100', x.d, x.device, 'cont-demo.example', x.visibility, x.visibility::text, x.avg_rank, true, 1, v_run, now(),
         private.demo_hash('visibility|' || p_brand_id::text || '|' || x.d::text || '|' || x.device), 1, 'demo-1'
  from (
    select g.d::date as d, v.device,
           round(v.base + 3.5 * private.demo_wave(g.d::date, 'visibility', 110) + 1.2 * (private.demo_noise('vn|' || g.d::date::text || v.device) - 0.5)
                 + 2.0 * (g.d::date - date '2026-01-01') / 365.0, 2) as visibility,
           round(8.6 - 0.8 * private.demo_wave(g.d::date, 'visibility', 110) + v.rank_shift, 2) as avg_rank
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
    cross join (values ('desktop', 34.0, 0.0), ('mobile', 30.5, 0.9)) v (device, base, rank_shift)
  ) x
  on conflict (tenant_id, brand_id, campaign_id, group_id, date, device, domain) do update
    set visibility = excluded.visibility, visibility_original = excluded.visibility_original, avg_rank = excluded.avg_rank,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_social(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'demo');
  v_run uuid := private.demo_run(p_brand_id, 'planable_analytics', p_to);
  v_rows integer;
  v_total integer := 0;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.social_daily (tenant_id, brand_id, platform, account_id, account_name, date, followers, impressions, reach_not_additive, engagements, likes, comments,
                                   shares, saves, link_clicks, video_views, collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
  select p_tenant_id, p_brand_id, x.platform, x.account_id, 'Cont Demo', x.d, x.followers, x.impressions, round(x.impressions * 0.62), x.engagements,
         round(x.engagements * 0.71), round(x.engagements * 0.09), round(x.engagements * 0.08), round(x.engagements * 0.05), round(x.engagements * 0.07),
         round(x.impressions * x.video_share), now(), 'api', private.demo_hash('social|' || p_brand_id::text || '|' || x.d::text || '|' || x.platform),
         'Europe/Bucharest', 'demo-1', v_conn, v_run
  from (
    select y.*, round(y.impressions * y.rate * (0.85 + 0.3 * private.demo_noise('se|' || y.d::text || y.platform)))::bigint as engagements
    from (
      select g.d::date as d, p.platform, p.account_id, p.rate, p.video_share,
             (p.followers + round(p.growth * (g.d::date - date '2026-01-01')))::bigint as followers,
             round(p.impressions * private.demo_level(g.d::date, 'social|' || p.platform, p.wave_days, 0.30))::bigint as impressions
      from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
      cross join (values
        ('facebook', 'demo-fb', 48200, 9, 6400, 0.021, 0.18, 63),
        ('instagram', 'demo-ig', 21300, 14, 4100, 0.034, 0.35, 49),
        ('tiktok', 'demo-tt', 9800, 22, 5200, 0.046, 0.92, 42)
      ) p (platform, account_id, followers, growth, impressions, rate, video_share, wave_days)
    ) y
  ) x
  on conflict (tenant_id, brand_id, platform, account_id, date) do update
    set followers = excluded.followers, impressions = excluded.impressions, reach_not_additive = excluded.reach_not_additive, engagements = excluded.engagements,
        likes = excluded.likes, comments = excluded.comments, shares = excluded.shares, saves = excluded.saves, link_clicks = excluded.link_clicks,
        video_views = excluded.video_views, sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  -- Postările: cam una la două zile pe fiecare platformă. Cifrele unei postări cresc în primele 14 zile, apoi rămân fixe:
  -- se păstrează câte un instantaneu pe zi cât e tânără și unul final după aceea.
  insert into public.social_posts (tenant_id, brand_id, platform, account_id, post_id, snapshot_date, metrics_scope, published_at, post_text, impressions, reach_not_additive,
                                   engagements, likes, comments, shares, saves, link_clicks, video_views, collected_at, collection_method, payload_hash, source_timezone,
                                   schema_version, source_id, sync_run_id)
  select p_tenant_id, p_brand_id, x.platform, x.account_id, x.platform || '-' || to_char(x.d, 'YYYYMMDD'), x.snapshot, 'lifetime',
         (x.d::timestamp + make_interval(hours => x.hour, mins => x.minute)) at time zone 'Europe/Bucharest', x.post_text,
         x.impressions, round(x.impressions * 0.7), x.engagements, round(x.engagements * 0.72), round(x.engagements * 0.08), round(x.engagements * 0.08),
         round(x.engagements * 0.05), round(x.engagements * 0.07), round(x.impressions * x.video_share),
         now(), 'api', private.demo_hash('post|' || p_brand_id::text || '|' || x.d::text || '|' || x.platform || '|' || x.snapshot::text), 'Europe/Bucharest', 'demo-1', v_conn, v_run
  from (
    select y.*, round(y.impressions * y.rate * y.slot_lift * (0.7 + 0.6 * private.demo_noise('pe|' || y.d::text || y.platform)))::bigint as engagements
    from (
      select g.d::date as d, p.platform, p.account_id, p.rate, p.video_share, least(g.d::date + 14, p_to) as snapshot, h.hour,
             (floor(private.demo_noise('pm|' || g.d::date::text || p.platform) * 4) * 15)::integer as minute,
             -- Postările de seară și de la prânz merg mai bine: pagina „când să postezi” are ce arăta.
             case when h.hour between 19 and 21 then 1.45 when h.hour between 12 and 13 then 1.20 when h.hour < 10 then 0.80 else 1.0 end as slot_lift,
             (array[
               'Sezonul rece a început. Ce ai mereu în trusa de acasă?',
               'Răceală sau gripă? Trei semne după care le deosebești.',
               'Hidratarea contează la febră: câtă apă e bine să bei.',
               'Durere de cap după o zi la birou? Fă o pauză de ecran.',
               'Ai întrebări despre prospect? Răspundem în comentarii.',
               'Unde ne găsești: lista farmaciilor partenere, actualizată.',
               'Mituri despre răceală: ce spun specialiștii.',
               'Cum te pregătești de drum lung în sezonul rece.'
             ])[1 + floor(private.demo_noise('pt|' || g.d::date::text || p.platform) * 8)::integer] as post_text,
             round(p.impressions * (1 - exp(-(least(g.d::date + 14, p_to) - g.d::date + 1) / 3.0))
                   * (0.6 + 0.8 * private.demo_noise('pi|' || g.d::date::text || p.platform)))::bigint as impressions
      from generate_series((p_from - 14)::timestamp, p_to::timestamp, interval '1 day') g (d)
      cross join (values
        ('facebook', 'demo-fb', 0.45, 5200, 0.024, 0.20),
        ('instagram', 'demo-ig', 0.50, 3800, 0.041, 0.40),
        ('tiktok', 'demo-tt', 0.32, 7400, 0.052, 1.00)
      ) p (platform, account_id, frequency, impressions, rate, video_share)
      cross join lateral (select 8 + floor(private.demo_noise('ph|' || g.d::date::text || p.platform) * 14)::integer as hour) h
      where private.demo_noise('pf|' || g.d::date::text || p.platform) < p.frequency
    ) y
  ) x
  on conflict (tenant_id, brand_id, platform, account_id, post_id, snapshot_date, metrics_scope) do update
    set impressions = excluded.impressions, reach_not_additive = excluded.reach_not_additive, engagements = excluded.engagements, likes = excluded.likes,
        comments = excluded.comments, shares = excluded.shares, saves = excluded.saves, link_clicks = excluded.link_clicks, video_views = excluded.video_views,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  -- Profilurile publice urmărite ale competitorilor, pe Facebook și Instagram. Pagina proprie nu e „urmărită”: apare doar în
  -- valorile zilnice, cu `is_own`, ca la colectare.
  insert into public.competitor_trackers (tenant_id, brand_id, source, external_id, label, display_name, covered_from, covered_to, complete, last_seen_at, source_id, sync_run_id)
  select p_tenant_id, p_brand_id, 'planable_competitors', 'demo-' || pr.handle || '-' || pl.platform, pr.handle, pr.name, p_from, p_to, true, now(), v_conn, v_run
  from (select lower(c.name) as handle, c.name from private.demo_competitors() c) pr
  cross join (values ('facebook'), ('instagram')) pl (platform)
  on conflict (tenant_id, brand_id, source, external_id) do update
    set covered_from = least(public.competitor_trackers.covered_from, excluded.covered_from),
        covered_to = greatest(public.competitor_trackers.covered_to, excluded.covered_to),
        last_seen_at = excluded.last_seen_at, sync_run_id = excluded.sync_run_id;

  insert into public.competitor_social_daily (tenant_id, brand_id, platform, profile_id, is_own, handle, display_name, date, followers, posts, engagement,
                                              source_id, sync_run_id, collected_at, payload_hash, schema_version)
  select p_tenant_id, p_brand_id, x.platform, 'demo-' || x.handle || '-' || x.platform, x.is_own, x.handle, x.name, x.d,
         round(x.followers * x.strength + x.growth * x.strength * (x.d - date '2026-01-01')), x.posts,
         round(x.posts * x.per_post * x.strength * (0.6 + 0.8 * private.demo_noise('ce|' || x.d::text || x.handle || x.platform))),
         v_conn, v_run, now(), private.demo_hash('profile|' || p_brand_id::text || '|' || x.d::text || '|' || x.handle || '|' || x.platform), 'demo-1'
  from (
    select g.d::date as d, pl.platform, pl.followers, pl.growth, pl.per_post, pr.handle, pr.name, pr.is_own, pr.strength,
           (private.demo_noise('cf|' || g.d::date::text || pr.handle || pl.platform) < pl.frequency * (0.6 + 0.5 * pr.strength))::integer
           + (private.demo_noise('cg|' || g.d::date::text || pr.handle || pl.platform) < 0.08 * pr.strength)::integer as posts
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
    cross join (values ('facebook', 48200, 9, 0.45, 125), ('instagram', 21300, 14, 0.50, 160)) pl (platform, followers, growth, frequency, per_post)
    cross join (
      select 'contdemo' as handle, 'Cont Demo' as name, true as is_own, 1.0 as strength
      union all select lower(c.name), c.name, false, c.strength + 0.25 from private.demo_competitors() c
    ) pr
  ) x
  on conflict (tenant_id, brand_id, platform, profile_id, date) do update
    set followers = excluded.followers, posts = excluded.posts, engagement = excluded.engagement,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_technical(p_tenant_id uuid, p_brand_id uuid, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'gsc');
  v_run uuid := private.demo_run(p_brand_id, 'gsc', p_to);
  v_rows integer;
  v_total integer := 0;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.index_inspections (tenant_id, brand_id, url, url_md5, inspected_on, origin, verdict, coverage_state, indexing_state, robots_txt_state, page_fetch_state,
                                        crawled_as, last_crawl_time, google_canonical, user_canonical, source_id, sync_run_id, collected_at, payload_hash, schema_version,
                                        rich_results_checked, rich_results_verdict, rich_results_types)
  select p_tenant_id, p_brand_id, u.url, md5(u.url), p_to, u.origin, u.verdict, u.coverage, 'INDEXING_ALLOWED', 'ALLOWED', 'SUCCESSFUL', 'MOBILE',
         (p_to - u.crawl_age)::timestamp at time zone 'Europe/Bucharest' + interval '9 hours', u.url, u.url, v_conn, v_run, now(),
         private.demo_hash('inspection|' || p_brand_id::text || '|' || p_to::text || '|' || u.url), 'demo-1',
         u.rich is not null, case when u.rich is not null then 'PASS' end, case when u.rich is not null then array[u.rich] else '{}'::text[] end
  from (
    select 'https://cont-demo.example' || v.path as url, v.origin, v.verdict, v.coverage, v.crawl_age, v.rich
    from (values
      ('/', 'priority', 'PASS', 'Submitted and indexed', 1, null),
      ('/dureri-de-cap', 'priority', 'PASS', 'Submitted and indexed', 2, 'FAQ'),
      ('/raceala-si-gripa', 'priority', 'PASS', 'Submitted and indexed', 3, 'FAQ'),
      ('/unde-gasesti', 'priority', 'PASS', 'Submitted and indexed', 2, null),
      ('/prospect', 'priority', 'PASS', 'Submitted and indexed', 6, null),
      ('/sfaturi/raceala-sau-gripa', 'priority', 'PASS', 'Submitted and indexed', 4, 'Article'),
      ('/sfaturi/febra-la-adulti', 'top_page', 'PASS', 'Submitted and indexed', 5, 'Article'),
      ('/intrebari-frecvente', 'top_page', 'PASS', 'Submitted and indexed', 9, 'FAQ'),
      ('/sfaturi/cum-alegi-un-calmant', 'top_page', 'NEUTRAL', 'Crawled - currently not indexed', 21, null),
      ('/sfaturi/sezonul-rece', 'top_page', 'PASS', 'Submitted and indexed', 12, null)
    ) v (path, origin, verdict, coverage, crawl_age, rich)
  ) u
  on conflict (tenant_id, brand_id, url_md5, inspected_on) do update
    set verdict = excluded.verdict, coverage_state = excluded.coverage_state, last_crawl_time = excluded.last_crawl_time,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.sitemap_checks (tenant_id, brand_id, checked_on, sitemaps, source_id, sync_run_id, collected_at, payload_hash, schema_version)
  values (p_tenant_id, p_brand_id, p_to, jsonb_build_array(
            jsonb_build_object('path', 'https://cont-demo.example/sitemap.xml', 'is_pending', false, 'last_submitted', (p_to - 40)::text || 'T08:00:00Z',
                               'last_downloaded', (p_to - 1)::text || 'T04:10:00Z', 'errors', 0, 'warnings', 0, 'urls_submitted', 48),
            jsonb_build_object('path', 'https://cont-demo.example/sitemap-articole.xml', 'is_pending', false, 'last_submitted', (p_to - 19)::text || 'T08:00:00Z',
                               'last_downloaded', (p_to - 2)::text || 'T04:25:00Z', 'errors', 0, 'warnings', 1, 'urls_submitted', 31)),
          v_conn, v_run, now(), private.demo_hash('sitemaps|' || p_brand_id::text || '|' || p_to::text), 'demo-1')
  on conflict (tenant_id, brand_id, checked_on) do update
    set sitemaps = excluded.sitemaps, sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  v_total := v_total + 1;

  insert into public.ai_crawler_access (tenant_id, brand_id, checked_on, robot, operator, purpose, position, rule_scope, rules, rules_total, robots_url, http_status,
                                        collected_at, payload_hash, schema_version)
  select p_tenant_id, p_brand_id, p_to, r.robot, r.operator, r.purpose, r.ord, r.scope, r.rules::jsonb, jsonb_array_length(r.rules::jsonb),
         'https://cont-demo.example/robots.txt', 200, now(), private.demo_hash('robots|' || p_brand_id::text || '|' || p_to::text), 'demo-1'
  from (values
    (1, 'GPTBot', 'OpenAI', 'pentru antrenare', 'robot', '[{"type": "disallow", "path": "/"}]'),
    (2, 'OAI-SearchBot', 'OpenAI', 'pentru căutare', 'general', '[{"type": "disallow", "path": "/cautare"}]'),
    (3, 'Google-Extended', 'Google', 'pentru modelele Gemini', 'general', '[{"type": "disallow", "path": "/cautare"}]'),
    (4, 'ClaudeBot', 'Anthropic', null, 'general', '[{"type": "disallow", "path": "/cautare"}]'),
    (5, 'PerplexityBot', 'Perplexity', null, 'general', '[{"type": "disallow", "path": "/cautare"}]')
  ) r (ord, robot, operator, purpose, scope, rules)
  on conflict (tenant_id, brand_id, robot, checked_on) do update
    set rule_scope = excluded.rule_scope, rules = excluded.rules, rules_total = excluded.rules_total, collected_at = excluded.collected_at;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_generate_web(p_tenant_id uuid, p_brand_id uuid, p_from date, p_to date)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_conn uuid := private.demo_conn(p_brand_id, 'ga4');
  v_run uuid := private.demo_run(p_brand_id, 'ga4', p_to);
  v_rows integer;
  v_total integer := 0;
begin
  perform private.demo_require(p_tenant_id, p_brand_id);

  insert into public.web_daily (tenant_id, brand_id, date, channel_group, source_medium, landing_page, landing_page_md5, sessions, engaged_sessions, key_events,
                                source_id, sync_run_id, collected_at, payload_hash, window_days, source_timezone, schema_version)
  select p_tenant_id, p_brand_id, x.d, x.channel_group, x.source_medium, x.page, md5(x.page), x.sessions,
         least(x.sessions, round(x.sessions * x.engaged * (0.93 + 0.14 * private.demo_noise('e|' || x.seed)))::bigint),
         floor(x.sessions * x.conv + private.demo_noise('k|' || x.seed))::numeric,
         v_conn, v_run, now(), private.demo_hash('web|' || p_brand_id::text || '|' || x.seed), 1, 'Europe/Bucharest', 'demo-1'
  from (
    select g.d::date as d, c.channel_group, c.source_medium, l.page, c.engaged, c.conv * l.conv as conv,
           g.d::date::text || '|' || c.source_medium || '|' || l.page as seed,
           floor(1800 * c.share * l.share
                 * private.demo_level(g.d::date, c.source_medium, c.wave_days, c.wave_amp)
                 * (1 + c.growth * greatest(g.d::date - date '2026-01-01', 0) / 365.0)
                 * (0.9 + 0.2 * private.demo_noise('s|' || g.d::date::text || '|' || c.source_medium || '|' || l.page))
                 + private.demo_noise('r|' || g.d::date::text || '|' || c.source_medium || '|' || l.page))::bigint as sessions
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d)
    cross join (values
      ('Organic Search', 'google / organic', 0.36, 0.66, 0.030, 91, 0.10, 0.0),
      ('Organic Search', 'bing / organic', 0.02, 0.62, 0.026, 0, 0.0, 0.0),
      ('Direct', '(direct) / (none)', 0.17, 0.58, 0.034, 0, 0.0, 0.0),
      ('Paid Search', 'google / cpc', 0.14, 0.55, 0.041, 84, 0.30, 0.0),
      ('Paid Social', 'facebook / paid', 0.07, 0.38, 0.012, 56, 0.35, 0.0),
      ('Paid Social', 'tiktok / paid', 0.03, 0.31, 0.008, 42, 0.40, 0.0),
      ('Organic Social', 'm.facebook.com / referral', 0.05, 0.47, 0.014, 63, 0.25, 0.0),
      ('Organic Social', 'instagram / social', 0.03, 0.44, 0.012, 49, 0.25, 0.0),
      ('Referral', 'sfatulfarmacistului.example / referral', 0.04, 0.61, 0.028, 0, 0.0, 0.0),
      ('Referral', 'chatgpt.com / referral', 0.014, 0.71, 0.045, 120, 0.30, 1.2),
      ('Referral', 'perplexity.ai / referral', 0.005, 0.69, 0.040, 0, 0.0, 0.8),
      ('Referral', 'gemini.google.com / referral', 0.004, 0.68, 0.038, 0, 0.0, 0.8),
      ('Referral', 'copilot.microsoft.com / referral', 0.002, 0.66, 0.035, 0, 0.0, 0.5),
      ('Email', 'newsletter / email', 0.045, 0.64, 0.052, 0, 0.0, 0.0),
      ('Unassigned', '(not set) / (not set)', 0.015, 0.30, 0.004, 0, 0.0, 0.0)
    ) c (channel_group, source_medium, share, engaged, conv, wave_days, wave_amp, growth)
    cross join (values
      ('/', 0.24, 1.0), ('/dureri-de-cap', 0.17, 0.9), ('/raceala-si-gripa', 0.14, 1.2), ('/sfaturi/raceala-sau-gripa', 0.12, 0.6),
      ('/sfaturi/febra-la-adulti', 0.10, 0.6), ('/unde-gasesti', 0.08, 2.4), ('/prospect', 0.07, 1.8), ('/intrebari-frecvente', 0.07, 0.8),
      ('(not set)', 0.01, 0.0)
    ) l (page, share, conv)
  ) x
  where x.sessions > 0
  on conflict (tenant_id, brand_id, date, channel_group, source_medium, landing_page_md5) do update
    set sessions = excluded.sessions, engaged_sessions = excluded.engaged_sessions, key_events = excluded.key_events,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.web_key_events (tenant_id, brand_id, date, event_name, key_events, source_id, sync_run_id, collected_at, payload_hash, window_days, source_timezone, schema_version)
  select p_tenant_id, p_brand_id, t.date, e.name,
         case e.ord when 1 then round(t.total * 0.5) when 2 then round(t.total * 0.3) else t.total - round(t.total * 0.5) - round(t.total * 0.3) end,
         v_conn, v_run, now(), private.demo_hash('event|' || p_brand_id::text || '|' || t.date::text || '|' || e.name), 1, 'Europe/Bucharest', 'demo-1'
  from (
    select w.date, sum(w.key_events) as total from public.web_daily w
    where w.tenant_id = p_tenant_id and w.brand_id = p_brand_id and w.date between p_from and p_to and w.window_days = 1
    group by w.date
  ) t
  cross join (values (1, 'click_unde_gasesti'), (2, 'descarcare_prospect'), (3, 'abonare_newsletter')) e (ord, name)
  on conflict (tenant_id, brand_id, date, event_name) do update
    set key_events = excluded.key_events, sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  insert into public.web_device_daily (tenant_id, brand_id, date, device_category, sessions, engaged_sessions, session_key_event_rate,
                                       source_id, sync_run_id, collected_at, payload_hash, window_days, source_timezone, schema_version)
  select p_tenant_id, p_brand_id, t.date, v.device,
         case v.device when 'mobile' then round(t.sessions * 0.68) when 'tablet' then round(t.sessions * 0.04)
              else t.sessions - round(t.sessions * 0.68) - round(t.sessions * 0.04) end,
         round(case v.device when 'mobile' then round(t.sessions * 0.68) when 'tablet' then round(t.sessions * 0.04)
                    else t.sessions - round(t.sessions * 0.68) - round(t.sessions * 0.04) end * v.engaged),
         -- Rata e raportul exact dintre două numere întregi: pagina reface din ea numărul de sesiuni cu eveniment-cheie.
         case when t.sessions > 0 then
           least(1, round(v.rate * (0.9 + 0.2 * private.demo_noise('dr|' || t.date::text || v.device))
                          * case v.device when 'mobile' then round(t.sessions * 0.68) when 'tablet' then round(t.sessions * 0.04)
                                 else t.sessions - round(t.sessions * 0.68) - round(t.sessions * 0.04) end)
                    / nullif(case v.device when 'mobile' then round(t.sessions * 0.68) when 'tablet' then round(t.sessions * 0.04)
                                  else t.sessions - round(t.sessions * 0.68) - round(t.sessions * 0.04) end, 0))
         end,
         v_conn, v_run, now(), private.demo_hash('device|' || p_brand_id::text || '|' || t.date::text || '|' || v.device), 1, 'Europe/Bucharest', 'demo-1'
  from (
    select w.date, sum(w.sessions) as sessions from public.web_daily w
    where w.tenant_id = p_tenant_id and w.brand_id = p_brand_id and w.date between p_from and p_to and w.window_days = 1
    group by w.date
  ) t
  cross join (values ('mobile', 0.52, 0.021), ('desktop', 0.66, 0.038), ('tablet', 0.57, 0.027)) v (device, engaged, rate)
  on conflict (tenant_id, brand_id, date, device_category) do update
    set sessions = excluded.sessions, engaged_sessions = excluded.engaged_sessions, session_key_event_rate = excluded.session_key_event_rate,
        sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  -- Utilizatorii activi nu se adună: câte un raport pe exact intervalele pe care le cere aplicația, cu „ieri” = p_to
  -- (ultimele 7, 28, 90, 365 de zile și luna curentă; fiecare cu perioada dinainte și cu aceeași perioadă de acum un an).
  -- Se scrie doar intervalul acoperit zi de zi de sesiuni.
  insert into public.web_active_users_interval (tenant_id, brand_id, interval_start, interval_end, active_users, source_id, sync_run_id, collected_at, payload_hash, source_timezone, schema_version)
  select p_tenant_id, p_brand_id, i.s, i.e, round(t.sessions * greatest(0.55, 0.90 - 0.06 * ln(i.e - i.s + 1)))::bigint,
         v_conn, v_run, now(), private.demo_hash('users|' || p_brand_id::text || '|' || i.s::text || '|' || i.e::text), 'Europe/Bucharest', 'demo-1'
  from (
    select b.s, b.e from (
      select p_to - (n - 1) as s, p_to as e from unnest(array[7, 28, 90, 365]) n
      union all select date_trunc('month', p_to)::date, p_to
    ) b
    union select b.s - (b.e - b.s + 1), b.s - 1 from (select p_to - (n - 1) as s, p_to as e from unnest(array[7, 28, 90, 365]) n) b
    union select (b.s - interval '1 year')::date, (b.e - interval '1 year')::date from (
      select p_to - (n - 1) as s, p_to as e from unnest(array[7, 28, 90, 365]) n
      union all select date_trunc('month', p_to)::date, p_to
    ) b
    union select (date_trunc('month', p_to) - interval '1 month')::date,
                 least((date_trunc('month', p_to) - interval '1 month')::date + (p_to - date_trunc('month', p_to)::date), (date_trunc('month', p_to) - interval '1 day')::date)
  ) i
  cross join lateral (
    select sum(w.sessions) as sessions, count(distinct w.date) as days from public.web_daily w
    where w.tenant_id = p_tenant_id and w.brand_id = p_brand_id and w.date between i.s and i.e and w.window_days = 1
  ) t
  where t.days = i.e - i.s + 1
  on conflict (tenant_id, brand_id, interval_start, interval_end) do update
    set active_users = excluded.active_users, sync_run_id = excluded.sync_run_id, collected_at = excluded.collected_at, payload_hash = excluded.payload_hash;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  -- Verificarea totalului de sesiuni, pe săptămânile complete (luni-duminică) din interval.
  insert into public.source_reconciliations (tenant_id, brand_id, source, metric, period_start, period_end, source_timezone, property_ref,
                                             our_total, source_total, difference, difference_pct, status, tolerance_pct, sync_run_id, checked_at)
  select p_tenant_id, p_brand_id, 'ga4', 'sessions', wk.monday, wk.monday + 6, 'Europe/Bucharest', 'properties/demo',
         t.sessions, t.sessions, 0, 0, 'match', 1, v_run, now()
  from (select g.d::date as monday from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g (d) where extract(isodow from g.d) = 1 and g.d::date + 6 <= p_to) wk
  cross join lateral (
    select sum(w.sessions) as sessions from public.web_daily w
    where w.tenant_id = p_tenant_id and w.brand_id = p_brand_id and w.date between wk.monday and wk.monday + 6 and w.window_days = 1
  ) t
  on conflict (tenant_id, brand_id, source, metric, period_start, period_end, property_ref) do update
    set our_total = excluded.our_total, source_total = excluded.source_total, sync_run_id = excluded.sync_run_id, checked_at = excluded.checked_at;
  get diagnostics v_rows = row_count; v_total := v_total + v_rows;

  return v_total;
end;
$function$;

CREATE OR REPLACE FUNCTION private.demo_keywords()
 RETURNS TABLE(keyword_id text, keyword text, group_id text, is_branded boolean, search_volume bigint, base_rank integer, page text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  values
    ('910101', 'cont demo', '9101', true, 49500::bigint, 1, '/'),
    ('910102', 'cont demo pret', '9101', true, 6600, 1, '/unde-gasesti'),
    ('910103', 'cont demo prospect', '9101', true, 5400, 1, '/prospect'),
    ('910104', 'cont demo efervescent', '9101', true, 2400, 2, '/'),
    ('910105', 'cont demo pentru raceala', '9101', true, 1900, 1, '/raceala-si-gripa'),
    ('910106', 'site cont demo', '9101', true, 880, 1, '/'),
    ('910201', 'dureri de cap', '9102', false, 40500, 7, '/dureri-de-cap'),
    ('910202', 'durere de cap frecventa', '9102', false, 6600, 5, '/dureri-de-cap'),
    ('910203', 'ce iau pentru durere de cap', '9102', false, 2900, 4, '/dureri-de-cap'),
    ('910204', 'migrena cauze', '9102', false, 4400, 12, '/dureri-de-cap'),
    ('910205', 'calmant dureri de cap', '9102', false, 1600, 6, '/dureri-de-cap'),
    ('910206', 'durere de cap la ceafa', '9102', false, 8100, 9, '/dureri-de-cap'),
    ('910207', 'durere de cap in zona fruntii', '9102', false, 5400, 11, '/dureri-de-cap'),
    ('910301', 'remedii raceala', '9103', false, 9900, 6, '/raceala-si-gripa'),
    ('910302', 'simptome raceala', '9103', false, 12100, 8, '/sfaturi/raceala-sau-gripa'),
    ('910303', 'raceala sau gripa', '9103', false, 8100, 3, '/sfaturi/raceala-sau-gripa'),
    ('910304', 'tratament raceala', '9103', false, 6600, 5, '/raceala-si-gripa'),
    ('910305', 'cat dureaza raceala', '9103', false, 4400, 4, '/sfaturi/raceala-sau-gripa'),
    ('910306', 'nas infundat', '9103', false, 14800, 15, '/sfaturi/raceala-sau-gripa'),
    ('910307', 'ceai pentru raceala', '9103', false, 3600, 18, '/sfaturi/raceala-sau-gripa'),
    ('910308', 'dureri in gat', '9103', false, 22200, 14, '/raceala-si-gripa'),
    ('910401', 'febra la adulti', '9104', false, 5400, 3, '/sfaturi/febra-la-adulti'),
    ('910402', 'cum scad febra', '9104', false, 8100, 5, '/sfaturi/febra-la-adulti'),
    ('910403', 'frisoane fara febra', '9104', false, 6600, 9, '/sfaturi/febra-la-adulti'),
    ('910404', 'febra 38 la adulti', '9104', false, 2900, 4, '/sfaturi/febra-la-adulti'),
    ('910405', 'cand mergi la medic cu febra', '9104', false, 1300, 7, '/sfaturi/febra-la-adulti'),
    ('910501', 'dureri musculare', '9105', false, 18100, 10, '/intrebari-frecvente'),
    ('910502', 'febra musculara', '9105', false, 12100, 13, '/intrebari-frecvente'),
    ('910503', 'dureri de spate', '9105', false, 27100, 22, '/intrebari-frecvente'),
    ('910504', 'dureri articulare', '9105', false, 14800, 25, '/intrebari-frecvente'),
    ('910505', 'antiinflamator', '9105', false, 9900, 16, '/intrebari-frecvente'),
    ('910506', 'dureri menstruale', '9105', false, 12100, 19, '/intrebari-frecvente');
$function$;

CREATE OR REPLACE FUNCTION public.demo_generate(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Europe/Bucharest')::date;
  v_tenant uuid;
  v_brand uuid;
  v_from date;
  v_to date;
  v_actor uuid;
  v_rows jsonb := '{}'::jsonb;
  v_n integer;
begin
  select t.id, b.id into v_tenant, v_brand
  from public.tenants t join public.brands b on b.tenant_id = t.id
  where t.is_demo and t.status = 'active' and b.slug = 'cont-demo' and b.status = 'active'
  order by t.created_at, t.id limit 1;
  if v_tenant is null then
    return jsonb_build_object('status', 'not_set_up');
  end if;

  v_to := least(coalesce(p_to, v_today - 1), v_today - 1);
  v_from := coalesce(p_from, v_to - 6);
  if v_from > v_to or v_to - v_from > 61 then
    raise exception 'Interval invalid: cel mult 62 de zile, încheiate cel târziu ieri' using errcode = '22023';
  end if;

  perform private.demo_config(v_tenant, v_brand);
  select m.user_id into v_actor from public.memberships m
  where m.tenant_id = v_tenant and m.revoked_at is null and m.role in ('agency_admin', 'strategist')
  order by m.created_at, m.user_id limit 1;
  if v_actor is not null then
    perform private.demo_config_actor(v_tenant, v_brand, v_actor, v_to);
  end if;

  -- O rulare reușită pe sursă: pentru paid, social și mențiuni, pagina se consideră conectată după rulări.
  insert into public.sync_runs (id, tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, attempt_count, started_at, finished_at)
  select private.demo_run(v_brand, s.source, v_to), v_tenant, v_brand, private.demo_conn(v_brand, s.provider), s.source, v_from, v_to, 'succeeded', 1, now(), now()
  from (values ('ga4', 'ga4'), ('gsc', 'gsc'), ('clarity', 'clarity'), ('seomonitor', 'seomonitor'), ('google_ads', 'demo'), ('meta_ads', 'demo'), ('tiktok_ads', 'demo'),
               ('planable_analytics', 'demo'), ('planable_listening', 'demo')) s (source, provider)
  on conflict (id) do update set period_start = least(public.sync_runs.period_start, excluded.period_start), started_at = excluded.started_at, finished_at = excluded.finished_at;

  v_n := private.demo_generate_web(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('ga4', v_n);
  v_n := private.demo_generate_search(v_tenant, v_brand, v_from, v_to) + private.demo_generate_technical(v_tenant, v_brand, v_to);
  v_rows := v_rows || jsonb_build_object('gsc', v_n);
  v_n := private.demo_generate_clarity(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('clarity', v_n);
  v_n := private.demo_generate_seo(v_tenant, v_brand, v_from, v_to) + private.demo_generate_ai(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('seomonitor', v_n);
  perform public.refresh_ai_daily(v_tenant, v_brand, 5000);
  v_n := private.demo_generate_paid(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('paid', v_n);
  v_n := private.demo_generate_social(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('planable_analytics', v_n);
  v_n := private.demo_generate_listening(v_tenant, v_brand, v_from, v_to, v_actor) + private.demo_generate_ads(v_tenant, v_brand, v_from, v_to);
  v_rows := v_rows || jsonb_build_object('planable_listening', v_n);

  update public.sync_runs r set rows_written = coalesce((v_rows ->> case when r.source in ('google_ads', 'meta_ads', 'tiktok_ads') then 'paid' else r.source end)::integer, 0)
  where r.tenant_id = v_tenant and r.brand_id = v_brand
    and r.id in (select private.demo_run(v_brand, s, v_to) from unnest(array['ga4', 'gsc', 'clarity', 'seomonitor', 'google_ads', 'meta_ads', 'tiktok_ads', 'planable_analytics', 'planable_listening']) s);

  -- Analizele se scriu doar la rularea „la zi”, nu la umplerea istoricului.
  if v_to = v_today - 1 then
    v_n := private.demo_generate_insights(v_tenant, v_brand, v_actor, v_to);
    v_rows := v_rows || jsonb_build_object('insights', v_n);
  end if;

  return jsonb_build_object('status', 'ok', 'tenant_id', v_tenant, 'brand_id', v_brand, 'from', v_from, 'to', v_to, 'has_author', v_actor is not null, 'rows', v_rows);
end;
$function$;

CREATE OR REPLACE FUNCTION public.demo_setup()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_tenant uuid;
  v_status public.record_status;
  v_brand uuid;
  v_created boolean := false;
begin
  select t.id, t.status into v_tenant, v_status from public.tenants t where t.is_demo order by t.created_at, t.id limit 1;
  if v_tenant is null then
    if exists (select 1 from public.tenants t where t.slug = 'demo') then
      raise exception 'Există deja un client „demo” care nu e marcat demonstrativ' using errcode = '23505';
    end if;
    perform set_config('analyzator.demo_setup', 'on', true);
    insert into public.tenants (slug, name, is_demo) values ('demo', 'Demo', true) returning id into v_tenant;
    perform set_config('analyzator.demo_setup', 'off', true);
    v_status := 'active';
    v_created := true;
  end if;
  if v_status <> 'active' then
    return jsonb_build_object('status', 'archived', 'tenant_id', v_tenant);
  end if;

  select b.id into v_brand from public.brands b where b.tenant_id = v_tenant and b.slug = 'cont-demo';
  if v_brand is null then
    insert into public.brands (tenant_id, slug, name, domain) values (v_tenant, 'cont-demo', 'Cont Demo', 'cont-demo.example') returning id into v_brand;
  end if;
  if not exists (select 1 from public.brands b where b.id = v_brand and b.tenant_id = v_tenant and b.status = 'active') then
    return jsonb_build_object('status', 'archived', 'tenant_id', v_tenant, 'brand_id', v_brand);
  end if;

  if v_created then
    insert into public.memberships (tenant_id, user_id, role)
    select distinct v_tenant, m.user_id, 'agency_admin'::public.membership_role
    from public.memberships m join public.tenants t on t.id = m.tenant_id
    where m.role = 'agency_admin' and m.revoked_at is null and t.status = 'active' and not t.is_demo;
  end if;

  perform private.demo_config(v_tenant, v_brand);

  return jsonb_build_object(
    'status', 'ok', 'created', v_created, 'tenant_id', v_tenant, 'brand_id', v_brand,
    'admins', (select count(*) from public.memberships m where m.tenant_id = v_tenant and m.role = 'agency_admin' and m.revoked_at is null),
    'data_from', (select min(w.date) from public.web_daily w where w.tenant_id = v_tenant and w.brand_id = v_brand),
    'data_through', (select max(w.date) from public.web_daily w where w.tenant_id = v_tenant and w.brand_id = v_brand));
end;
$function$;

-- ---------------------------------------------------------------------------------------------------------------------
-- 2. Trecerea contului existent pe numele nou
-- ---------------------------------------------------------------------------------------------------------------------
-- Redenumește brandul și șterge, DOAR din clientul demonstrativ, rândurile care poartă numele vechi și pe care generatorul
-- nu le rescrie pe loc (cheia lor conține numele, domeniul sau adresa veche). Șterge și traficul zilnic, după care
-- `demo-refresh-daily` vede contul fără date și rescrie tot istoricul, cu numele nou. Mențiunile, răspunsurile AI, analizele
-- și etichetele puse de oameni nu se șterg: textul lor îl rescrie generatorul.
-- Întoarce `null` când nu există un brand demonstrativ cu numele vechi (bază nouă sau trecere deja făcută).
create function private.demo_rename_from_aspirina() returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_tenant uuid;
  v_brand uuid;
  v_table text;
  v_cond text;
  v_rows bigint;
  v_deleted jsonb := '{}'::jsonb;
begin
  select t.id, b.id into v_tenant, v_brand
  from public.tenants t join public.brands b on b.tenant_id = t.id
  where t.is_demo and b.slug = 'aspirina-ro'
  order by t.created_at, t.id limit 1;
  if v_brand is null then
    return null;
  end if;
  -- Aceeași poartă ca generatorul: refuză orice client care nu e marcat demonstrativ.
  perform private.demo_require(v_tenant, v_brand);

  update public.brands set slug = 'cont-demo', name = 'Cont Demo', domain = 'cont-demo.example'
  where id = v_brand and tenant_id = v_tenant;
  update public.source_connections set display_name = replace(display_name, 'aspirina.ro', 'Cont Demo')
  where tenant_id = v_tenant and brand_id = v_brand and display_name ilike '%aspirin%';

  foreach v_table in array array[
    'ai_brand_observations', 'ai_cited_domain_daily', 'ai_crawler_access', 'brand_terms', 'clarity_daily', 'competitor_social_daily', 'domain_types',
    'index_inspections', 'index_urls', 'keywords', 'listening_trackers', 'paid_daily', 'rank_observations', 'search_queries',
    'seomonitor_group_visibility_daily', 'sitemap_checks', 'social_daily', 'social_posts']
  loop
    -- Orice coloană de text a tabelului care conține numele vechi.
    select string_agg(format('%I::text ilike %L', c.column_name, '%aspirin%'), ' or ' order by c.ordinal_position) into v_cond
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = v_table and c.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY');
    execute format('delete from public.%I where tenant_id = $1 and brand_id = $2 and (%s)', v_table, v_cond) using v_tenant, v_brand;
    get diagnostics v_rows = row_count;
    v_deleted := v_deleted || jsonb_build_object(v_table, v_rows);
  end loop;

  delete from public.web_daily where tenant_id = v_tenant and brand_id = v_brand;
  get diagnostics v_rows = row_count;
  v_deleted := v_deleted || jsonb_build_object('web_daily', v_rows);

  return jsonb_build_object('tenant_id', v_tenant, 'brand_id', v_brand, 'deleted', v_deleted);
end;
$$;
revoke all on function private.demo_rename_from_aspirina() from public, anon, authenticated, service_role;

set statement_timeout = 0;
select private.demo_rename_from_aspirina();
reset statement_timeout;
