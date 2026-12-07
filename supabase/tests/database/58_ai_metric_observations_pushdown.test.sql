-- Decizia BL: indicatorii AI se calculează doar din rândurile brandului și ale perioadei cerute, cu aceleași valori.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · seomonitor T1 = 5000…0010
-- Seed: fiecare brand are setul v1 din 2026-10-01, cu Competitor 1..3 (competitor1..3.test).
-- agenție T1 = 3000…0001 · client T1 (acces 1A) = 3000…0004
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.a(p_brand uuid, p_engine text, p_keyword int, p_day date, p_status text) returns void language sql as $$
  insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, device, keyword_id, crawl_at, content, my_brand_present, status,
                                 attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
  values ('10000000-0000-0000-0000-000000000001', p_brand, '50000000-0000-0000-0000-000000000010', '1', p_engine,
          case when p_engine = 'google_ai_overview' then 'ai_overview' else 'ai_search' end, case when p_engine = 'google_ai_overview' then 'desktop' else 'none' end,
          p_keyword::text, p_day, 'text', p_status = 'brand_present', p_status, '7', 1, now(), repeat('a', 64), 't')
$$;
create function pg_temp.c(p_brand uuid, p_engine text, p_keyword int, p_day date, p_url text, p_own boolean) returns void language sql as $$
  insert into public.ai_citations (tenant_id, brand_id, source_id, engine, device, keyword_id, crawl_at, url, position, is_own_domain, collected_at, payload_hash, schema_version)
  values ('10000000-0000-0000-0000-000000000001', p_brand, '50000000-0000-0000-0000-000000000010', p_engine,
          case when p_engine = 'google_ai_overview' then 'desktop' else 'none' end, p_keyword::text, p_day, p_url, 1, p_own, now(), repeat('a', 64), 't')
$$;
create function pg_temp.o(p_brand uuid, p_engine text, p_domain text, p_keyword int, p_day date, p_own boolean, p_present boolean default true,
                          p_status text default null) returns void language sql as $$
  insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, device, keyword_id, crawl_at, observed_domain, is_own_brand, present, status,
                                            attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
  values ('10000000-0000-0000-0000-000000000001', p_brand, '50000000-0000-0000-0000-000000000010', '1', p_engine, 'none', p_keyword::text, p_day, p_domain, p_own, p_present,
          coalesce(p_status, case when p_present then 'brand_present' else 'brand_absent' end), '7', 1, now(), repeat('a', 64), 't')
$$;
-- O observație a vederii, ca „numărător/numitor/valoare”; NULL dacă ziua nu are observație.
create function pg_temp.obs(p_key text, p_day date, p_brand uuid default '20000000-0000-0000-0000-000000000011') returns text language sql as $$
  select coalesce(o.numerator::text, '-') || '/' || coalesce(o.denominator::text, '-') || '/' || coalesce(o.value::text, '-')
  from public.ai_metric_observations o where o.brand_id = p_brand and o.metric_key = p_key and o.date = p_day
$$;
-- Planul cererii pe care o face `private.metric_observations`, cu citirea secvențială descurajată (tabelele de test sunt mici).
create function pg_temp.plan(p_key text) returns text language plpgsql as $$
declare
  r record;
  t text := '';
begin
  for r in execute format(
    'explain (costs off) select date, numerator, denominator, value from public.ai_metric_observations '
    'where tenant_id = %L and brand_id = %L and metric_key = %L and date between current_date - 34 and current_date',
    '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', p_key)
  loop
    t := t || r."QUERY PLAN" || E'\n';
  end loop;
  return t;
end;
$$;

-- 1A, ziua D (acum 3 zile), asistenți AI pe ChatGPT: 1 apare (citare proprie), 2 nu apare (citare proprie), 3 eroare tehnică
-- (citare proprie, nu se numără), 4 apare (doar o citare străină).
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 3, 'brand_present');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 2, current_date - 3, 'brand_absent');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 3, current_date - 3, 'technical_error');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 4, current_date - 3, 'brand_present');
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', k, current_date - 3, 'https://1a.test/' || k, true) from generate_series(1, 3) k;
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 3, 'https://1a.test/alta', true);
select pg_temp.c('20000000-0000-0000-0000-000000000011', 'openai', 4, current_date - 3, 'https://ghid.test/a', false);
-- Aceeași zi, rezumatele AI din căutare: 1 apare, 2 nu apare. Au metrica lor și nu intră la asistenți.
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'google_ai_overview', 1, current_date - 3, 'brand_present');
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'google_ai_overview', 2, current_date - 3, 'brand_absent');
-- Altă zi a aceluiași brand și aceeași zi a altui brand: nu se amestecă.
select pg_temp.a('20000000-0000-0000-0000-000000000011', 'openai', 1, current_date - 10, 'brand_absent');
select pg_temp.a('20000000-0000-0000-0000-000000000012', 'openai', 1, current_date - 3, 'brand_present');
-- O citare proprie a altui brand, la aceeași întrebare și zi: nu contează pentru 1A.
select pg_temp.a('20000000-0000-0000-0000-000000000012', 'openai', 4, current_date - 3, 'brand_absent');
select pg_temp.c('20000000-0000-0000-0000-000000000012', 'openai', 4, current_date - 3, 'https://1b.test/a', true);

-- Share of voice, ziua D. ChatGPT are ambele părți: brandul la întrebările 1 și 2 (nu la 3), Competitor 1 la 1,
-- un domeniu din afara setului la 1, Competitor 2 cu eroare tehnică la 2 (nu se numără).
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'openai', '1a.test', k, current_date - 3, true, k <= 2) from generate_series(1, 3) k;
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'openai', 'competitor1.test', 1, current_date - 3, false);
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'openai', 'altul.test', 1, current_date - 3, false);
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'openai', 'competitor2.test', 2, current_date - 3, false, true, 'technical_error');
-- Gemini: doar brandul. Perplexity: doar concurenții. Niciunul nu intră în cota zilei (decizia AW).
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'gemini', '1a.test', 1, current_date - 3, true);
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'perplexity', 'competitor2.test', 1, current_date - 3, false);
-- Ziua D-10: brandul pe ChatGPT, concurenții doar pe Gemini. Fiecare motor are o singură parte: ziua nu are observație.
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'openai', '1a.test', 1, current_date - 10, true);
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'gemini', 'competitor1.test', 1, current_date - 10, false);
-- Ziua D-17: singura prezență a concurenților e o eroare tehnică, deci partea lor lipsește.
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'openai', '1a.test', 1, current_date - 17, true);
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'openai', 'competitor1.test', 1, current_date - 17, false, true, 'technical_error');
-- Ziua D-24: două motoare cu ambele părți. Se adună pe motoare: aceeași întrebare pe două motoare se numără de două ori.
select pg_temp.o('20000000-0000-0000-0000-000000000011', e, '1a.test', 1, current_date - 24, true) from unnest(array['openai', 'gemini']) e;
select pg_temp.o('20000000-0000-0000-0000-000000000011', e, 'competitor1.test', 1, current_date - 24, false) from unnest(array['openai', 'gemini']) e;
select pg_temp.o('20000000-0000-0000-0000-000000000011', 'gemini', 'competitor3.test', 1, current_date - 24, false, false);

-- BL1. Aceleași valori ca înainte --------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.obs('ai_mention_rate', current_date - 3), '2/3/-', 'BL1: rata de menționare numără asistenții AI, fără erorile tehnice');
select is(pg_temp.obs('ai_owned_citation_rate', current_date - 3), '2/3/-', 'BL1: citarea proprie se numără o dată pe răspuns, fără răspunsul cu eroare tehnică');
select is(pg_temp.obs('ai_valid_answers', current_date - 3), '-/-/3', 'BL1: răspunsurile valide sunt o valoare, nu un raport');
select is(pg_temp.obs('ai_overviews_mention_rate', current_date - 3), '1/2/-', 'BL1: rezumatele AI din căutare au metrica lor');
select is(pg_temp.obs('ai_mention_rate', current_date - 10), '0/1/-', 'BL1: fiecare zi are observația ei');
select is(pg_temp.obs('ai_owned_citation_rate', current_date - 10), '0/1/-', 'BL1: o zi fără citări proprii are zero măsurat, nu lipsă');
select is(pg_temp.obs('ai_overviews_mention_rate', current_date - 10), null, 'BL1: o zi fără rezumate AI nu are observație');
select is(pg_temp.obs('ai_sov', current_date - 3), '2/3/-', 'BL1: share of voice numără doar motorul cu ambele părți și doar domeniile din set');
select is(pg_temp.obs('ai_sov', current_date - 10), null, 'BL1: brandul pe un motor și concurenții pe altul nu dau observație');
select is(pg_temp.obs('ai_sov', current_date - 17), null, 'BL1: o parte prezentă doar cu eroare tehnică lipsește');
select is(pg_temp.obs('ai_sov', current_date - 24), '2/4/-', 'BL1: motoarele cu ambele părți se adună');
select is((select count(*)::int from public.ai_metric_observations o where o.metric_key = 'ai_recommendation_rate'), 0,
          'BL1: Recommendation Rate rămâne fără observații');
select is((select count(*)::int from public.ai_metric_observations o where o.brand_id = '20000000-0000-0000-0000-000000000012'), 0,
          'BL1: clientul nu vede observațiile brandului la care nu are acces');
select lives_ok($$ select public.brand_metrics('20000000-0000-0000-0000-000000000011',
                     array['ai_mention_rate', 'ai_recommendation_rate', 'ai_owned_citation_rate', 'ai_sov', 'ai_valid_answers', 'ai_overviews_mention_rate'],
                     current_date - 28, current_date - 1) $$, 'BL1: cei șase indicatori ai paginii se calculează împreună');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.obs('ai_mention_rate', current_date - 3, '20000000-0000-0000-0000-000000000012'), '1/2/-', 'BL1: fiecare brand cu răspunsurile lui');
select is(pg_temp.obs('ai_owned_citation_rate', current_date - 3, '20000000-0000-0000-0000-000000000012'), '1/2/-', 'BL1: citarea proprie ține de brandul ei');

-- BL2. Filtrele cererii ajung la tabele ------------------------------------------------------------------------------------------
-- De la decizia BM răspunsurile se citesc din totalurile zilnice (`ai_answer_daily`), nu din `ai_answers`; regula e aceeași.
set local enable_seqscan = off;
select matches(pg_temp.plan('ai_mention_rate'), 'ai_answer_daily[^\n]*\n[^\n]*Cond: [^\n]*brand_id = [^\n]*crawl_at >= ',
               'BL2: totalurile răspunsurilor se citesc prin index, pe brand și pe perioadă');
select matches(pg_temp.plan('ai_owned_citation_rate'), 'ai_answer_daily[^\n]*\n[^\n]*Cond: [^\n]*brand_id = [^\n]*crawl_at >= ',
               'BL2: la fel pentru citarea proprie');
select matches(pg_temp.plan('ai_overviews_mention_rate'), 'ai_answer_daily[^\n]*\n[^\n]*Cond: [^\n]*brand_id = [^\n]*crawl_at >= ',
               'BL2: la fel pentru rezumatele AI din căutare');
select matches(pg_temp.plan('ai_sov'), 'ai_brand_observations[^\n]*\n[^\n]*Cond: [^\n]*brand_id = [^\n]*crawl_at >= ',
               'BL2: prezențele din share of voice se citesc prin index, pe brand și pe perioadă');
select doesnt_match(pg_temp.plan('ai_mention_rate'), 'CTE ', 'BL2: fără CTE materializat în drumul metricilor');
reset enable_seqscan;

-- BL3. Structura -----------------------------------------------------------------------------------------------------------------
reset role;
select ok((select c.reloptions @> array['security_invoker=true'] from pg_catalog.pg_class c where c.oid = 'public.ai_metric_observations'::regclass),
          'BL3: vederea rămâne INVOKER, deci citește prin RLS-ul utilizatorului');
select doesnt_match(pg_catalog.pg_get_viewdef('public.ai_metric_observations'::regclass), '^\s*WITH\s', 'BL3: vederea nu pornește dintr-un CTE');
select has_index('public', 'ai_brand_observations', 'ai_brand_observations_brand_crawl_idx', array['tenant_id', 'brand_id', 'crawl_at', 'engine'],
                 'BL3: index pe ziua măsurării pentru prezențele din răspunsurile AI');
select ok((select p.proconfig @> array['jit=off'] and exists (select 1 from unnest(p.proconfig) s where s like 'search_path=%') and not p.prosecdef
           from pg_catalog.pg_proc p where p.oid = 'private.metric_observations(text, text, uuid, uuid, text, date, date, text)'::regprocedure),
          'BL3: observațiile metricilor rulează fără compilare JIT, cu search_path fix și INVOKER');
select ok(has_table_privilege('authenticated', 'public.ai_metric_observations', 'select') and not has_table_privilege('anon', 'public.ai_metric_observations', 'select'),
          'BL3: drepturile vederii sunt neschimbate');

select * from finish();
rollback;
