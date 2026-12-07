-- Decizia BM: totaluri zilnice pregătite pentru pagina „Vizibilitate în AI”. Zilele schimbate se marchează singure, se
-- pregătesc la cerere, iar cititorii dau mereu rezultatul rândurilor brute.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 = 1000…0002 · brand 2A = 2000…0021
-- seomonitor T1 = 5000…0010 · agenție T1 = 3000…0001 · client T1 (acces 1A) = 3000…0004 · admin T2 = 3000…0011
-- Seed: fiecare brand are setul v1 din 2026-10-01, cu Competitor 1..3 (competitor1..3.test).
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id)
values ('50000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002', null, 'seomonitor', 'acc-t2-bm');

create function pg_temp.a(p_brand uuid, p_engine text, p_keyword int, p_day date, p_status text, p_group text default 'g1') returns void language sql as $$
  insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, device, keyword_id, crawl_at, content, my_brand_present, status,
                                 attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
  select b.tenant_id, b.id, case when b.tenant_id = '10000000-0000-0000-0000-000000000001' then '50000000-0000-0000-0000-000000000010'::uuid else '50000000-0000-0000-0000-0000000000b2'::uuid end,
         '1', p_engine, case when p_engine = 'google_ai_overview' then 'ai_overview' else 'ai_search' end, case when p_engine = 'google_ai_overview' then 'desktop' else 'none' end,
         p_keyword::text, p_day, 'text', p_status = 'brand_present', p_status, p_group, 1, now(), repeat('a', 64), 't'
  from public.brands b where b.id = p_brand
$$;
create function pg_temp.c(p_brand uuid, p_engine text, p_keyword int, p_day date, p_url text, p_own boolean default false) returns void language sql as $$
  insert into public.ai_citations (tenant_id, brand_id, source_id, engine, device, keyword_id, crawl_at, url, position, is_own_domain, collected_at, payload_hash, schema_version)
  select b.tenant_id, b.id, case when b.tenant_id = '10000000-0000-0000-0000-000000000001' then '50000000-0000-0000-0000-000000000010'::uuid else '50000000-0000-0000-0000-0000000000b2'::uuid end,
         p_engine, case when p_engine = 'google_ai_overview' then 'desktop' else 'none' end, p_keyword::text, p_day, p_url, 1, p_own, now(), repeat('a', 64), 't'
  from public.brands b where b.id = p_brand
$$;
-- Zilele marcate ale unui brand, cele mai noi întâi, ca distanță față de azi.
create function pg_temp.pending(p_brand uuid) returns int[] language sql as $$
  select coalesce(array_agg(current_date - p.crawl_at order by p.crawl_at desc), '{}') from public.ai_daily_pending p where p.brand_id = p_brand
$$;
-- O observație a vederii de metrici, ca „numărător/numitor/valoare”.
create function pg_temp.obs(p_key text, p_day date, p_brand uuid default '20000000-0000-0000-0000-000000000011') returns text language sql as $$
  select coalesce(o.numerator::text, '-') || '/' || coalesce(o.denominator::text, '-') || '/' || coalesce(o.value::text, '-')
  from public.ai_metric_observations o where o.brand_id = p_brand and o.metric_key = p_key and o.date = p_day
$$;
-- Tot ce citește pagina pentru un brand, într-un singur document: cardurile, platformele, evoluția, sursele citate, tipurile de domenii.
create function pg_temp.page(p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$
  select jsonb_build_object(
    'observations', (select jsonb_agg(to_jsonb(o) order by o.metric_key, o.date) from public.ai_metric_observations o where o.brand_id = p_brand),
    'engines', public.brand_ai_engines(p_brand, current_date - 28, current_date),
    'engines_group', public.brand_ai_engines(p_brand, current_date - 28, current_date, 'custom', 'Simptome'),
    'trends', public.brand_ai_trends(p_brand, current_date - 28, current_date),
    'trends_engine', public.brand_ai_trends(p_brand, current_date - 28, current_date, 'chatgpt', 'Simptome'),
    'cited', public.brand_ai_cited_sources(p_brand, current_date - 28, current_date),
    'cited_filtered', public.brand_ai_cited_sources(p_brand, current_date - 5, current_date, 'chatgpt', 'Simptome'),
    'cited_week', public.brand_ai_cited_sources(p_brand, current_date - 6, current_date),
    'domain_types', public.brand_ai_domain_types(p_brand))
$$;
-- Totalurile unei zile numărate din rândurile brute, față de ce dau vederile `*_current`: rândurile care diferă.
create function pg_temp.drift() returns bigint language sql as $$
  with days as (select distinct a.tenant_id, a.brand_id, a.crawl_at from public.ai_answers a
                union select distinct c.tenant_id, c.brand_id, c.crawl_at from public.ai_citations c),
  live_a as (select d.tenant_id, d.brand_id, d.crawl_at, l.* from days d cross join lateral private.ai_answer_daily_live(d.tenant_id, d.brand_id, d.crawl_at) l),
  live_c as (select d.tenant_id, d.brand_id, d.crawl_at, l.* from days d cross join lateral private.ai_cited_domain_daily_live(d.tenant_id, d.brand_id, d.crawl_at) l)
  select (select count(*) from ((table live_a except select * from public.ai_answer_daily_current) union all (select * from public.ai_answer_daily_current except table live_a)) x)
       + (select count(*) from ((table live_c except select * from public.ai_cited_domain_daily_current) union all (select * from public.ai_cited_domain_daily_current except table live_c)) y)
$$;

insert into public.keyword_groups (tenant_id, brand_id, source_id, campaign_id, group_id, name, group_type, mapping_version, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'g1', 'Simptome', 'group', 1, now(), repeat('a', 64), 't'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'g2', 'Prețuri', 'group', 1, now(), repeat('a', 64), 't');

-- 1A, ziua D (acum 3 zile). ChatGPT, grupul g1: 1 apare, 2 nu apare, 3 eroare tehnică. Grupul g2: 4 apare.
-- Gemini, g1: 1 nu apare. Rezumatele AI din căutare: 1 apare.
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 3, 'brand_present');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 2, current_date - 3, 'brand_absent');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 3, current_date - 3, 'technical_error');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 4, current_date - 3, 'brand_present', 'g2');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'gemini', 1, current_date - 3, 'brand_absent');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'google_ai_overview', 1, current_date - 3, 'brand_present');
-- Citări: site-ul propriu de două ori în același răspuns (un răspuns, două citări), „www.” și litere mari, subdomeniul
-- unui competitor, o adresă fără gazdă (fără domeniu), o citare a răspunsului cu eroare tehnică (nu se numără).
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 3, 'https://www.1a.test/produs', true);
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 3, 'https://1A.test/blog', true);
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 3, 'https://ghid.test/a');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 2, current_date - 3, 'https://ghid.test/b');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 2, current_date - 3, 'https://blog.competitor1.test/x');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 2, current_date - 3, 'https:///fara-gazda');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 3, current_date - 3, 'https://eroare.test/a');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 4, current_date - 3, 'https://ghid.test/c');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'gemini', 1, current_date - 3, 'https://forum.test/a');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'google_ai_overview', 1, current_date - 3, 'https://ghid.test/a');
-- O citare fără răspunsul ei: nu se numără nicăieri.
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 99, current_date - 3, 'https://orfan.test/a');
-- 1A, ziua D-10 și D-40 (perioada de comparație): câte un răspuns.
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 10, 'brand_absent');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 10, 'https://ghid.test/a');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 40, 'brand_present');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 40, 'https://vechi.test/a');
-- 1B (același client) și 2A (alt client), aceeași zi.
select pg_temp.a('20000000-0000-0000-0000-000000000012', 'openai', 1, current_date - 3, 'brand_present');
select pg_temp.c('20000000-0000-0000-0000-000000000012', 'openai', 1, current_date - 3, 'https://1b.test/a', true);
select pg_temp.a('20000000-0000-0000-0000-000000000021', 'openai', 1, current_date - 3, 'brand_absent');
select pg_temp.c('20000000-0000-0000-0000-000000000021', 'openai', 1, current_date - 3, 'https://2a.test/a', true);

-- BM1. Scrierea marchează zilele; nimic nu e încă pregătit, iar pagina numără din rândurile brute -----------------------------------
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[3, 10, 40], 'BM1: fiecare zi scrisă e marcată o singură dată');
select is(pg_temp.pending('20000000-0000-0000-0000-000000000012'), array[3], 'BM1: fiecare brand cu zilele lui');
select is((select count(*)::int from public.ai_answer_daily) + (select count(*)::int from public.ai_cited_domain_daily), 0, 'BM1: scrierea nu pregătește nimic');
select is(pg_temp.drift(), 0::bigint, 'BM1: nepregătit, cititorii dau numărătoarea din rândurile brute');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.obs('ai_mention_rate', current_date - 3), '2/4/-', 'BM1: rata de menționare, fără eroarea tehnică și fără rezumatele AI');
select is(pg_temp.obs('ai_owned_citation_rate', current_date - 3), '1/4/-', 'BM1: citarea proprie se numără o dată pe răspuns');
select is(pg_temp.obs('ai_valid_answers', current_date - 3), '-/-/4', 'BM1: răspunsurile valide');
select is(pg_temp.obs('ai_overviews_mention_rate', current_date - 3), '1/1/-', 'BM1: rezumatele AI au metrica lor');
create temporary table snap on commit drop as select 'raw'::text as state, pg_temp.page() as doc;
grant all on snap to public;
select is((select doc -> 'cited' ->> 'valid_answers' from snap where state = 'raw'), '6', 'BM1: răspunsurile valide ale perioadei, toate platformele');
select is((select s ->> 'count' from snap, jsonb_array_elements(doc -> 'cited' -> 'sources') s where state = 'raw' and s ->> 'domain' = 'ghid.test'), '5',
          'BM1: un domeniu citat se numără o dată pe răspuns, în toate zilele perioadei');
select is((select s ->> 'count' from snap, jsonb_array_elements(doc -> 'cited' -> 'sources') s where state = 'raw' and s ->> 'domain' = '1a.test'), '1',
          'BM1: „www.” și literele mari sunt același domeniu; două citări în același răspuns, un răspuns');
select is((select s ->> 'type' from snap, jsonb_array_elements(doc -> 'cited' -> 'sources') s where state = 'raw' and s ->> 'domain' = 'blog.competitor1.test'), 'competitor',
          'BM1: subdomeniul unui competitor din set e al competitorului');
select is((select count(*)::int from snap, jsonb_array_elements(doc -> 'cited' -> 'sources') s where state = 'raw' and s ->> 'domain' in ('eroare.test', 'orfan.test')), 0,
          'BM1: citările unui răspuns cu eroare tehnică sau fără răspuns nu se numără');
select is((select (doc -> 'domain_types' ->> 'domains_total')::int from snap where state = 'raw'), 5, 'BM1: tipurile de domenii citesc tot istoricul');

-- BM2. Pregătirea: doar service_role, doar brandul cerut, cele mai noi zile întâi ---------------------------------------------------
select throws_ok($$ select public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011') $$, '42501', null,
                 'BM2: un utilizator autentificat nu poate porni pregătirea');
select tests.authenticate_as_anon();
select throws_ok($$ select public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011') $$, '42501', null, 'BM2: nici anon');
select tests.authenticate_as_service_role();
select throws_ok($$ select public.refresh_ai_daily('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011') $$, '22023', null,
                 'BM2: un brand al altui client e refuzat');
select throws_ok($$ select public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 0) $$, '22023', null, 'BM2: zero zile e o cerere invalidă');
select is(public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 1), '{"refreshed": 1, "remaining": 2}'::jsonb,
          'BM2: o zi pe cerere, cu numărul celor rămase');
reset role;
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[10, 40], 'BM2: ziua cea mai nouă a fost pregătită prima');
select is(pg_temp.pending('20000000-0000-0000-0000-000000000012'), array[3], 'BM2: pregătirea unui brand nu atinge marcajele altuia');
select is((select count(*)::int from public.ai_answer_daily d where d.brand_id <> '20000000-0000-0000-0000-000000000011'), 0, 'BM2: și nu scrie totaluri pentru alt brand');
select is(pg_temp.drift(), 0::bigint, 'BM2: pe jumătate pregătit, cititorii dau tot numărătoarea din rândurile brute');
select tests.authenticate_as_service_role();
select is(public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011'), '{"refreshed": 2, "remaining": 0}'::jsonb, 'BM2: restul zilelor');
select is(public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011'), '{"refreshed": 0, "remaining": 0}'::jsonb, 'BM2: fără zile marcate nu are ce face');
select public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012');
select public.refresh_ai_daily('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021');
reset role;
select is((select count(*)::int from public.ai_daily_pending), 0, 'BM2: nicio zi marcată după pregătire');
select results_eq(
  $$ select d.engine, d.surface, d.group_id, d.total, d.valid, d.present, d.owned_citation from public.ai_answer_daily d
     where d.brand_id = '20000000-0000-0000-0000-000000000011' and d.crawl_at = current_date - 3 order by 1, 2, 3 $$,
  $$ values ('gemini', 'ai_search', 'g1', 1, 1, 0, 0), ('google_ai_overview', 'ai_overview', 'g1', 1, 1, 1, 0),
            ('openai', 'ai_search', 'g1', 3, 2, 1, 1), ('openai', 'ai_search', 'g2', 1, 1, 1, 0) $$,
  'BM2: totalurile răspunsurilor pe platformă, suprafață și grup');
select results_eq(
  $$ select d.engine, d.group_id, d.domain, d.answers, d.citations, d.owned from public.ai_cited_domain_daily d
     where d.brand_id = '20000000-0000-0000-0000-000000000011' and d.crawl_at = current_date - 3 order by 1, 2, 3 $$,
  $$ values ('gemini', 'g1', 'forum.test', 1, 1, false), ('google_ai_overview', 'g1', 'ghid.test', 1, 1, false),
            ('openai', 'g1', '1a.test', 1, 2, true), ('openai', 'g1', 'blog.competitor1.test', 1, 1, false), ('openai', 'g1', 'ghid.test', 2, 2, false),
            ('openai', 'g2', 'ghid.test', 1, 1, false) $$,
  'BM2: totalurile domeniilor citate; fără adresa fără gazdă, fără eroarea tehnică, fără citarea orfană');
select is(pg_temp.drift(), 0::bigint, 'BM2: pregătit, totalurile sunt cele ale rândurilor brute');

-- BM3. Pregătit sau nu, pagina arată la fel ---------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
insert into snap select 'ready', pg_temp.page();
select is((select doc from snap where state = 'ready'), (select doc from snap where state = 'raw'), 'BM3: cu totalurile pregătite, toate cererile paginii dau exact ce dădeau din rândurile brute');
reset role;
-- Dovada că se citește din totaluri: o valoare stricată intenționat se vede, iar după o nouă marcare nu se mai vede.
update public.ai_answer_daily set present = 0 where brand_id = '20000000-0000-0000-0000-000000000011' and crawl_at = current_date - 3 and engine = 'openai' and group_id = 'g1';
select is(pg_temp.obs('ai_mention_rate', current_date - 3), '1/4/-', 'BM3: o zi pregătită se citește din totaluri');
update public.ai_answers set status = 'brand_absent', my_brand_present = false where brand_id = '20000000-0000-0000-0000-000000000011' and crawl_at = current_date - 3 and keyword_id = '4';
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[3], 'BM3: o stare schimbată marchează ziua');
select is(pg_temp.obs('ai_mention_rate', current_date - 3), '1/4/-', 'BM3: o zi marcată se numără din rândurile brute, imediat (1 din 4 după schimbare)');
select is(pg_temp.obs('ai_mention_rate', current_date - 10), '0/1/-', 'BM3: celelalte zile rămân pe totaluri');
select is(pg_temp.drift(), 0::bigint, 'BM3: nicio diferență față de rândurile brute, cu o zi marcată și restul pregătite');
select tests.authenticate_as_service_role();
select public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011');
reset role;
select is((select d.present from public.ai_answer_daily d where d.brand_id = '20000000-0000-0000-0000-000000000011' and d.crawl_at = current_date - 3 and d.engine = 'openai' and d.group_id = 'g1'), 1,
          'BM3: pregătirea rescrie ziua din rândurile brute');

-- BM4. Ce marchează și ce nu ------------------------------------------------------------------------------------------------------
-- O reimportare identică (colectarea rescrie ultimele 35 de zile în fiecare dimineață) nu cere o pregătire nouă.
update public.ai_answers set collected_at = now(), payload_hash = repeat('b', 64), content = 'alt text' where brand_id = '20000000-0000-0000-0000-000000000011';
update public.ai_citations set collected_at = now(), position = position + 1 where brand_id = '20000000-0000-0000-0000-000000000011';
insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, device, keyword_id, crawl_at, content, my_brand_present, status,
                               attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
select a.tenant_id, a.brand_id, a.source_id, a.campaign_id, a.engine, a.surface, a.device, a.keyword_id, a.crawl_at, a.content, a.my_brand_present, a.status,
       a.attributed_group_id, a.mapping_version, now(), a.payload_hash, a.schema_version
from public.ai_answers a where a.brand_id = '20000000-0000-0000-0000-000000000011' and a.crawl_at = current_date - 10
on conflict (tenant_id, brand_id, engine, keyword_id, crawl_at, device) do update set collected_at = excluded.collected_at, status = excluded.status;
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), '{}'::int[], 'BM4: rânduri rescrise cu aceleași valori nu marchează nimic');
update public.ai_answers set attributed_group_id = 'g2' where brand_id = '20000000-0000-0000-0000-000000000011' and crawl_at = current_date - 10;
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[10], 'BM4: grupul schimbat al unui răspuns marchează ziua');
update public.ai_citations set is_own_domain = true where brand_id = '20000000-0000-0000-0000-000000000011' and crawl_at = current_date - 40;
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[10, 40], 'BM4: o citare devenită proprie marchează ziua');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'gemini', 1, current_date - 3, 'https://nou.test/a');
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[3, 10, 40], 'BM4: o citare nouă marchează ziua');
select tests.authenticate_as_service_role();
select public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011');
reset role;
delete from public.ai_citations where brand_id = '20000000-0000-0000-0000-000000000011' and url = 'https://nou.test/a';
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[3], 'BM4: o citare ștearsă marchează ziua');
update public.ai_answers set crawl_at = current_date - 11 where brand_id = '20000000-0000-0000-0000-000000000011' and crawl_at = current_date - 10;
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[3, 10, 11], 'BM4: un răspuns mutat pe altă zi le marchează pe amândouă');
delete from public.ai_answers where brand_id = '20000000-0000-0000-0000-000000000011' and crawl_at = current_date - 40;
select is(pg_temp.pending('20000000-0000-0000-0000-000000000011'), array[3, 10, 11, 40], 'BM4: un răspuns șters marchează ziua');
select is(pg_temp.drift(), 0::bigint, 'BM4: după toate schimbările, nepregătite, cititorii dau tot rândurile brute');
select tests.authenticate_as_service_role();
select public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011');
reset role;
select is((select count(*)::int from public.ai_answer_daily d where d.brand_id = '20000000-0000-0000-0000-000000000011' and d.crawl_at in (current_date - 10, current_date - 40)), 0,
          'BM4: o zi rămasă fără răspunsuri nu mai are totaluri');
select is((select count(*)::int from public.ai_cited_domain_daily d where d.brand_id = '20000000-0000-0000-0000-000000000011' and d.crawl_at in (current_date - 10, current_date - 40)), 0,
          'BM4: iar citările ei, rămase fără răspuns, nu se numără');
select is(pg_temp.drift(), 0::bigint, 'BM4: pregătit din nou, fără diferențe');

-- BM5. Izolare ---------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(distinct brand_id)::int from public.ai_answer_daily), 1, 'BM5: clientul vede totalurile doar pentru brandul lui');
select is((select count(*)::int from public.ai_answer_daily where brand_id <> '20000000-0000-0000-0000-000000000011'), 0, 'BM5: nimic din alt brand al aceluiași client');
select is((select count(*)::int from public.ai_cited_domain_daily where brand_id <> '20000000-0000-0000-0000-000000000011'), 0, 'BM5: la fel pentru domeniile citate');
select is((select count(*)::int from public.ai_answer_daily_current where brand_id <> '20000000-0000-0000-0000-000000000011')
        + (select count(*)::int from public.ai_cited_domain_daily_current where brand_id <> '20000000-0000-0000-0000-000000000011'), 0, 'BM5: la fel prin vederile curente');
select is((select count(*)::int from private.ai_answer_daily_live('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', current_date - 3)), 0,
          'BM5: numărătoarea din rândurile brute, cerută pentru alt brand, nu întoarce nimic');
select is((select count(*)::int from private.ai_cited_domain_daily_live('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', current_date - 3)), 0,
          'BM5: nici pentru brandul altui client');
select throws_ok($$ insert into public.ai_answer_daily (tenant_id, brand_id, crawl_at, engine, surface, group_id, total, valid, present, owned_citation)
                    values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, 'openai', 'ai_search', 'g1', 1, 1, 1, 0) $$,
                 '42501', null, 'BM5: un utilizator nu poate scrie totaluri');
select throws_ok($$ update public.ai_cited_domain_daily set answers = 99 $$, '42501', null, 'BM5: nici să le modifice');
select throws_ok($$ delete from public.ai_daily_pending $$, '42501', null, 'BM5: nici să șteargă marcaje');
select throws_ok($$ insert into public.ai_daily_pending (tenant_id, brand_id, crawl_at) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date) $$,
                 '42501', null, 'BM5: nici să marcheze zile');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select count(*)::int from public.ai_answer_daily where tenant_id = '10000000-0000-0000-0000-000000000001')
        + (select count(*)::int from public.ai_cited_domain_daily where tenant_id = '10000000-0000-0000-0000-000000000001'), 0, 'BM5: alt client nu vede nimic din T1');
select is((select count(*)::int from public.ai_answer_daily where brand_id = '20000000-0000-0000-0000-000000000021'), 1, 'BM5: dar își vede totalurile lui');
select tests.authenticate_as_anon();
select throws_ok($$ select count(*) from public.ai_answer_daily $$, '42501', null, 'BM5: anon nu citește totalurile');
select throws_ok($$ select count(*) from public.ai_cited_domain_daily_current $$, '42501', null, 'BM5: nici vederile curente');
select throws_ok($$ select count(*) from public.ai_daily_pending $$, '42501', null, 'BM5: nici marcajele');

-- BM6. Structura -------------------------------------------------------------------------------------------------------------------
reset role;
select is((select count(*)::int from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname in ('ai_answer_daily_current', 'ai_cited_domain_daily_current') and c.reloptions @> array['security_invoker=true']), 2,
          'BM6: vederile curente sunt INVOKER, deci citesc prin RLS-ul utilizatorului');
select is((select count(*)::int from pg_catalog.pg_trigger t where not t.tgisinternal and t.tgname like 'ai\_%\_mark\_daily\_%'
             and t.tgrelid in ('public.ai_answers'::regclass, 'public.ai_citations'::regclass)), 6,
          'BM6: scrierea, modificarea și ștergerea marchează zilele, pe răspunsuri și pe citări');
select ok((select not p.prosecdef and exists (select 1 from unnest(p.proconfig) s where s like 'search_path=%')
           from pg_catalog.pg_proc p where p.oid = 'public.refresh_ai_daily(uuid, uuid, integer)'::regprocedure),
          'BM6: pregătirea e INVOKER, cu search_path fix');
select ok(has_function_privilege('service_role', 'public.refresh_ai_daily(uuid, uuid, integer)', 'execute')
          and not has_function_privilege('authenticated', 'public.refresh_ai_daily(uuid, uuid, integer)', 'execute')
          and not has_function_privilege('anon', 'public.refresh_ai_daily(uuid, uuid, integer)', 'execute'), 'BM6: doar service_role o poate chema');
select ok(not has_function_privilege('authenticated', 'private.ai_answers_mark_daily()', 'execute')
          and not has_function_privilege('authenticated', 'private.ai_citations_mark_daily()', 'execute'), 'BM6: funcțiile de marcare nu sunt apelabile direct');

select * from finish();
rollback;
