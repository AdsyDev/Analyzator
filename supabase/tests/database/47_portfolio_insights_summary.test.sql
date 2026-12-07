-- Etapa 3, felia 7 (decizia AT): starea unui brand în Portofoliu, acțiunile lui deschise și cardurile din Analize și acțiuni.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 = 1000…0002 · brandurile 2A, 2B
-- admin T1 = 3000…0001 · strategist T1 (acces 1A) = …0002 · account T1 (acces 1B) = …0003
-- client T1 (acces 1A) = …0004 · client fără acces = …0005 · admin T2 = …0011
-- Datele sunt SINTETICE și există doar aici. Perioada: ultimele 10 zile; comparația: cele 10 zile dinainte.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.s(p_brand uuid default '20000000-0000-0000-0000-000000000011', p_keys text[] default array['ai_mention_rate', 'ai_sov'],
                          p_start date default current_date - 9, p_end date default current_date, p_limit int default 20)
returns jsonb language sql as $$ select public.brand_portfolio_status(p_brand, p_start, p_end, 'custom', p_keys, p_limit) $$;
create function pg_temp.st(p_brand uuid, p_keys text[] default array['ai_mention_rate', 'ai_sov'], p_start date default current_date - 9) returns jsonb language sql as $$
  select jsonb_build_object('status', r -> 'status', 'up', r -> 'up', 'down', r -> 'down', 'compared', r -> 'compared') from (select pg_temp.s(p_brand, p_keys, p_start) as r) x
$$;
create function pg_temp.rate(p_brand uuid, p_field text default 'value') returns numeric language sql as $$
  select (i ->> p_field)::numeric from jsonb_array_elements(public.brand_metrics(p_brand, array['ai_mention_rate'], current_date - 9, current_date, 'custom') -> 'data') i
$$;
-- Răspunsuri AI: `p_present` din `p_total` răspunsuri valide cu brandul menționat, într-o zi de colectare.
create function pg_temp.answers(p_brand uuid, p_day date, p_present int, p_total int) returns void language sql as $$
  insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, keyword_id, crawl_at, my_brand_present, status,
                                 attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
  select '10000000-0000-0000-0000-000000000001', p_brand, '50000000-0000-0000-0000-000000000010', '1', 'openai', 'ai_search', k::text, p_day, k <= p_present,
         case when k <= p_present then 'brand_present' else 'brand_absent' end, '7', 1, now(), repeat('a', 64), 't'
  from generate_series(1, p_total) k
$$;
create function pg_temp.obs(p_brand uuid, p_domain text, p_keyword int, p_day date, p_own boolean default false) returns void language sql as $$
  insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, keyword_id, crawl_at, observed_domain, is_own_brand, present, status,
                                            attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
  values ('10000000-0000-0000-0000-000000000001', p_brand, '50000000-0000-0000-0000-000000000010', '1', 'openai', p_keyword::text, p_day,
          p_domain, p_own, true, 'brand_present', '7', 1, now(), repeat('a', 64), 't')
$$;
create function pg_temp.insight_id(p_title text) returns uuid language sql security definer as $$ select id from public.insights where title = p_title $$;
create function pg_temp.action_id(p_title text) returns uuid language sql security definer as $$ select id from public.actions where title = p_title $$;
create function pg_temp.move(p_title text, p_to text, p_implemented date default null, p_reason text default null) returns void language sql as $$
  insert into public.action_transitions (action_id, to_status, implemented_at, reason) values (pg_temp.action_id(p_title), p_to, p_implemented, p_reason)
$$;
create function pg_temp.bs(p_brand uuid default '20000000-0000-0000-0000-000000000011', p_days int default 90) returns jsonb language sql as $$
  select public.brand_insights_summary(p_brand, p_days)
$$;

-- R0. Regulile, ca funcții pure --------------------------------------------------------------------------------------------
select results_eq(
  $$ select s, metrics.action_state(s) from unnest(array['proposed', 'agreed', 'in_progress', 'done', 'measured', 'cancelled', 'altceva']) s $$,
  $$ values ('proposed', 'open'), ('agreed', 'open'), ('in_progress', 'in_progress'), ('done', 'closed'), ('measured', 'closed'), ('cancelled', null), ('altceva', null) $$,
  'R0: cele trei stări afișate; o acțiune anulată nu are stare');
select results_eq(
  $$ select up, down, compared, metrics.portfolio_trend(up, down, compared)
     from (values (3, 0, 4), (4, 0, 4), (2, 1, 4), (2, 2, 4), (0, 2, 2), (3, 2, 5), (1, 0, 1), (0, 0, 3), (0, 0, 0), (null::int, null::int, null::int)) v (up, down, compared) $$,
  $$ values (3, 0, 4, 'growing'), (4, 0, 4, 'growing'), (2, 1, 4, 'stable'), (2, 2, 4, 'watch'), (0, 2, 2, 'watch'), (3, 2, 5, 'watch'), (1, 0, 1, 'stable'),
            (0, 0, 3, 'stable'), (0, 0, 0, null), (null::int, null::int, null::int, null) $$,
  'R0: doi indicatori în scădere = de urmărit (are întâietate); trei în creștere = în creștere; fără comparație, fără stare');

-- P0. Fără date: nicio stare, nicio acțiune; niciun zero pus în locul lipsei --------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.st('20000000-0000-0000-0000-000000000011'), '{"status": null, "up": 0, "down": 0, "compared": 0}'::jsonb, 'P0: fără indicatori comparabili, brandul nu are stare');
select is(pg_temp.s() -> 'open_actions', '{"value": 0, "open": 0, "in_progress": 0, "overdue": 0}'::jsonb, 'P0: nicio acțiune');
select is(pg_temp.s() -> 'actions', '[]'::jsonb, 'P0: lista de acțiuni e goală');
select is(pg_temp.s() -> 'metric_keys', '["ai_mention_rate", "ai_sov"]'::jsonb, 'P0: răspunsul spune pe ce indicatori s-a făcut starea');
select is(pg_temp.s() ->> 'as_of', ((now() at time zone 'Europe/Bucharest')::date)::text, 'P0: ziua de azi, în ora României');
reset role;

-- P1. Starea brandului, din variațiile indicatorilor ---------------------------------------------------------------------------
-- 1A: 30 din 60 → 45 din 60 (crește). 1B: 45 din 60 → 30 din 60 (scade), iar share of voice îi scade de la 75 % la 25 %.
-- Share of voice are observație doar în zilele în care sunt măsurați și brandul, și concurenții (decizia AW).
select pg_temp.answers('20000000-0000-0000-0000-000000000011', current_date - 13, 30, 60);
select pg_temp.answers('20000000-0000-0000-0000-000000000011', current_date - 3, 45, 60);
select pg_temp.answers('20000000-0000-0000-0000-000000000012', current_date - 13, 45, 60);
select pg_temp.answers('20000000-0000-0000-0000-000000000012', current_date - 3, 30, 60);
select pg_temp.obs('20000000-0000-0000-0000-000000000012', '1b.test', k, current_date - 13, true) from generate_series(1, 60) k;
select pg_temp.obs('20000000-0000-0000-0000-000000000012', 'competitor1.test', k, current_date - 13) from generate_series(1, 20) k;
select pg_temp.obs('20000000-0000-0000-0000-000000000012', '1b.test', k, current_date - 3, true) from generate_series(1, 20) k;
select pg_temp.obs('20000000-0000-0000-0000-000000000012', 'competitor1.test', k, current_date - 3) from generate_series(1, 60) k;
-- Căutări, 1A: poziția medie coboară de la 8 la 4 (mai bine), clicurile scad de la 40 la 10.
-- Datele se opresc acum cinci zile, deci comparația se face pe primele cinci zile ale perioadei dinainte.
insert into public.source_connections (tenant_id, brand_id, provider, external_account_id)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'gsc', 'sc-domain:at-1a.test');
insert into public.search_daily (tenant_id, brand_id, date, device, clicks, impressions, ctr_reported, position, source_id, collected_at, payload_hash, source_timezone, data_state, schema_version) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date - 17, 'DESKTOP', 40, 400, 0.1, 8, (select id from public.source_connections where external_account_id = 'sc-domain:at-1a.test'), now(), repeat('d', 64), 'America/Los_Angeles', 'final', 'test'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date - 5, 'DESKTOP', 10, 400, 0.025, 4, (select id from public.source_connections where external_account_id = 'sc-domain:at-1a.test'), now(), repeat('d', 64), 'America/Los_Angeles', 'final', 'test');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.rate('20000000-0000-0000-0000-000000000011'), 75::numeric, 'P1: (control) rata lui 1A din brand_metrics');
select is(pg_temp.rate('20000000-0000-0000-0000-000000000011', 'absolute_change'), 25::numeric, 'P1: (control) variația lui 1A din brand_metrics');
select is(pg_temp.st('20000000-0000-0000-0000-000000000011'), '{"status": "stable", "up": 1, "down": 0, "compared": 1}'::jsonb, 'P1: 1A, un indicator în creștere din unul comparabil: stabil');
select is(pg_temp.st('20000000-0000-0000-0000-000000000012'), '{"status": "watch", "up": 0, "down": 2, "compared": 2}'::jsonb, 'P1: 1B, doi indicatori în scădere: de urmărit');
select is(pg_temp.st('20000000-0000-0000-0000-000000000012', array['ai_sov']), '{"status": "stable", "up": 0, "down": 1, "compared": 1}'::jsonb, 'P1: cu un singur indicator urmărit, o scădere nu ajunge pentru „de urmărit”');
select is(pg_temp.st('20000000-0000-0000-0000-000000000012', array['gsc_clicks']), '{"status": null, "up": 0, "down": 0, "compared": 0}'::jsonb, 'P1: un indicator fără date nu produce nicio stare');
-- Direcția din registru: la poziția medie, mai puțin e mai bine.
select is(pg_temp.st('20000000-0000-0000-0000-000000000011', array['gsc_average_position']), '{"status": "stable", "up": 1, "down": 0, "compared": 1}'::jsonb, 'P1: poziția medie de la 8 la 4 e creștere, nu scădere');
select is(pg_temp.st('20000000-0000-0000-0000-000000000011', array['gsc_average_position', 'gsc_clicks']), '{"status": "stable", "up": 1, "down": 1, "compared": 2}'::jsonb, 'P1: clicurile în scădere se numără separat');
select is(pg_temp.st('20000000-0000-0000-0000-000000000011', array['gsc_average_position', 'gsc_clicks', 'gsc_impressions', 'ai_mention_rate']) ->> 'compared', '4', 'P1: afișările egale (400 și 400) rămân comparate, fără să urce sau să scadă');
select is(pg_temp.st('20000000-0000-0000-0000-000000000011', array['gsc_average_position', 'gsc_clicks', 'gsc_impressions', 'ai_mention_rate']) ->> 'up', '2', 'P1: doi indicatori în creștere din patru');
-- Pe o perioadă fără valori de comparație, brandul nu are stare.
select is(pg_temp.st('20000000-0000-0000-0000-000000000012', array['ai_mention_rate', 'ai_sov'], current_date - 19), '{"status": null, "up": 0, "down": 0, "compared": 0}'::jsonb, 'P1: fără comparație, fără stare (nu „stabil”)');
reset role;

-- P2. Accesul: poarta E8, pe brand ---------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.s() ->> 'status', 'stable', 'P2: clientul cu acces la 1A citește 1A');
select throws_ok($$ select pg_temp.s('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P2: dar nu 1B');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(pg_temp.s('20000000-0000-0000-0000-000000000012') ->> 'status', 'watch', 'P2: account-ul cu acces la 1B citește 1B');
select throws_ok($$ select pg_temp.s('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P2: dar nu 1A');
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select pg_temp.s() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P2: clientul fără acces nu citește nimic');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select pg_temp.s() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P2: adminul T2 nu citește brandul lui T1');
select throws_ok($$ select pg_temp.s('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P2: nici pe celălalt');
select is(pg_temp.st('20000000-0000-0000-0000-000000000021'), '{"status": null, "up": 0, "down": 0, "compared": 0}'::jsonb, 'P2: la brandul lui, T2 nu vede nimic din datele lui T1');
select throws_ok($$ select pg_temp.s('99999999-0000-0000-0000-000000000000') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P2: un brand inexistent răspunde la fel ca unul străin');
select tests.authenticate_as_anon();
select throws_ok($$ select pg_temp.s() $$, '42501', null, 'P2: anon nu execută');
reset role;

-- P3. Parametrii --------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ select pg_temp.s(p_start => current_date, p_end => current_date - 1) $$, '22023', 'Perioadă invalidă', 'P3: sfârșit înaintea începutului');
select throws_ok($$ select pg_temp.s(p_start => current_date - 500) $$, '22023', 'Perioadă invalidă', 'P3: peste 400 de zile');
select throws_ok($$ select public.brand_portfolio_status('20000000-0000-0000-0000-000000000011', current_date - 9, current_date, 'ytd', array['ai_sov']) $$, '22023', null, 'P3: tip de perioadă necunoscut');
select lives_ok($$ select public.brand_portfolio_status('20000000-0000-0000-0000-000000000011', current_date - 9, current_date, 'yoy', array['ai_sov']) $$, 'P3: comparația cu anul trecut e acceptată, ca la brand_metrics');
select throws_ok($$ select public.brand_portfolio_status('20000000-0000-0000-0000-000000000011', current_date - 9, current_date) $$, '22023', 'Între 1 și 8 indicatori distincți', 'P3: fără indicatori');
select throws_ok($$ select pg_temp.s(p_keys => array[]::text[]) $$, '22023', 'Între 1 și 8 indicatori distincți', 'P3: listă goală');
select throws_ok($$ select pg_temp.s(p_keys => array['ai_sov', 'ai_sov']) $$, '22023', 'Între 1 și 8 indicatori distincți', 'P3: același indicator de două ori');
select throws_ok($$ select pg_temp.s(p_keys => array['ai_sov', 'nu_exista']) $$, '22023', 'Indicator necunoscut', 'P3: indicator din afara registrului');
select throws_ok($$ select pg_temp.s(p_limit => 0) $$, '22023', 'Limită invalidă', 'P3: limită zero');
select throws_ok($$ select pg_temp.s(p_limit => 101) $$, '22023', 'Limită invalidă', 'P3: limită peste 100');
reset role;

-- A1. Acțiunile deschise din analizele publicate ----------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
insert into public.insights (tenant_id, brand_id, author_id, title, period_start, period_end, summary, interpretation, limits)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000002', 'AT publicată', current_date - 30, current_date - 1, 'C', 'I', 'L'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000002', 'AT ciornă', current_date - 30, current_date - 1, 'C', 'I', 'L');
insert into public.evidence_links (tenant_id, brand_id, insight_id, kind, metric_key)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.insight_id('AT publicată'), 'metric', 'gsc_clicks');
insert into public.actions (tenant_id, brand_id, insight_id, title, responsible_user_id, due_date)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.insight_id(v.insight), v.title, '30000000-0000-0000-0000-000000000002', v.due
from (values ('AT publicată', 'AT propusă', current_date + 20), ('AT publicată', 'AT agreată întârziată', current_date - 2), ('AT publicată', 'AT în lucru', current_date + 5),
             ('AT publicată', 'AT fără termen', null::date), ('AT publicată', 'AT finalizată', current_date - 1), ('AT publicată', 'AT finalizată demult', current_date - 200),
             ('AT publicată', 'AT anulată', current_date + 1), ('AT ciornă', 'AT pe ciornă', current_date + 1)) v (insight, title, due);
select pg_temp.move('AT agreată întârziată', 'agreed');
select pg_temp.move('AT în lucru', 'agreed');
select pg_temp.move('AT în lucru', 'in_progress');
select pg_temp.move('AT fără termen', 'agreed');
select pg_temp.move(t, 'agreed') from unnest(array['AT finalizată', 'AT finalizată demult']) t;
select pg_temp.move(t, 'in_progress') from unnest(array['AT finalizată', 'AT finalizată demult']) t;
select pg_temp.move('AT finalizată', 'done');
select pg_temp.move('AT finalizată demult', 'done', current_date - 120);
select pg_temp.move('AT anulată', 'cancelled', null, 'Nu mai e nevoie');
insert into public.insight_transitions (insight_id, to_status) values (pg_temp.insight_id('AT publicată'), 'in_review');
insert into public.insight_transitions (insight_id, to_status) values (pg_temp.insight_id('AT publicată'), 'published');

select is(pg_temp.s() -> 'open_actions', '{"value": 4, "open": 3, "in_progress": 1, "overdue": 1}'::jsonb, 'A1: echipa numără propusa, cele două agreate și cea în lucru; nu ciorna, nu cele încheiate, nu anulata');
select results_eq(
  $$ select x ->> 'title', x ->> 'state', (x ->> 'overdue')::boolean from jsonb_array_elements(pg_temp.s() -> 'actions') x $$,
  $$ values ('AT agreată întârziată', 'open', true), ('AT în lucru', 'in_progress', false), ('AT propusă', 'open', false), ('AT fără termen', 'open', false) $$,
  'A1: în ordinea termenului, cu cele fără termen la urmă; „întârziată” = termen depășit');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.s() -> 'actions' -> 0) k), array['due_date', 'id', 'overdue', 'state', 'title'], 'A1: câmpurile unei acțiuni');
select is(jsonb_array_length(pg_temp.s(p_limit => 2) -> 'actions'), 2, 'A1: limita taie lista');
select is((pg_temp.s(p_limit => 2) -> 'open_actions' ->> 'value')::int, 4, 'A1: numărătoarea rămâne întreagă când lista e tăiată');
-- Clientul nu vede acțiunile doar propuse (RLS), deci nici nu le numără.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.s() -> 'open_actions', '{"value": 3, "open": 2, "in_progress": 1, "overdue": 1}'::jsonb, 'A1: clientul numără doar ce vede: agreatele și cea în lucru');
select is_empty($$ select 1 from jsonb_array_elements(pg_temp.s() -> 'actions') x where x ->> 'title' in ('AT propusă', 'AT pe ciornă') $$, 'A1: propusa și cea de pe ciornă nu ajung la client');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(pg_temp.s('20000000-0000-0000-0000-000000000012') -> 'open_actions', '{"value": 0, "open": 0, "in_progress": 0, "overdue": 0}'::jsonb, 'A1: acțiunile lui 1A nu apar la 1B');
reset role;

-- B1. Cardurile din Analize și acțiuni ------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is(pg_temp.bs() - 'window' - 'as_of', '{"published": 1, "actions": {"open": 4, "in_progress": 1, "closed": 1, "overdue": 1}}'::jsonb,
  'B1: echipa: o analiză publicată; patru deschise (cu cea de pe ciornă), una în lucru, una încheiată în fereastră');
select is(pg_temp.bs() -> 'window', jsonb_build_object('days', 90, 'from', (now() at time zone 'Europe/Bucharest')::date - 89, 'to', (now() at time zone 'Europe/Bucharest')::date), 'B1: fereastra de 90 de zile, cu azi');
select is((pg_temp.bs('20000000-0000-0000-0000-000000000011', 200) -> 'actions' ->> 'closed')::int, 2, 'B1: cu o fereastră de 200 de zile intră și acțiunea încheiată acum 120 de zile');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.bs() - 'window' - 'as_of', '{"published": 1, "actions": {"open": 2, "in_progress": 1, "closed": 1, "overdue": 1}}'::jsonb, 'B1: clientul: doar acțiunile agreate ale analizei publicate');
reset role;
-- O analiză publicată în afara ferestrei nu se numără.
set session_replication_role = replica;
update public.insights set published_at = now() - interval '100 days' where title = 'AT publicată';
set session_replication_role = origin;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((pg_temp.bs() ->> 'published')::int, 0, 'B1: publicată acum 100 de zile, în afara ferestrei de 90');
select is((pg_temp.bs('20000000-0000-0000-0000-000000000011', 120) ->> 'published')::int, 1, 'B1: dar în fereastra de 120');
select is((pg_temp.s() -> 'open_actions' ->> 'value')::int, 3, 'B1: acțiunile ei rămân deschise în portofoliu');

-- B2. Accesul și parametrii -------------------------------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.bs('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B2: clientul lui 1A nu citește 1B');
select throws_ok($$ select pg_temp.bs('20000000-0000-0000-0000-000000000021') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B2: nici un brand al altui client');
select throws_ok($$ select pg_temp.bs('2fffffff-0000-0000-0000-00000000ffff') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B2: brand inexistent, același răspuns');
select throws_ok($$ select pg_temp.bs('20000000-0000-0000-0000-000000000011', 0) $$, '22023', 'Fereastră invalidă', 'B2: fereastră zero');
select throws_ok($$ select pg_temp.bs('20000000-0000-0000-0000-000000000011', 367) $$, '22023', 'Fereastră invalidă', 'B2: fereastră peste un an');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select pg_temp.bs() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B2: adminul T2 nu citește 1A');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(pg_temp.bs('20000000-0000-0000-0000-000000000012') - 'window' - 'as_of', '{"published": 0, "actions": {"open": 0, "in_progress": 0, "closed": 0, "overdue": 0}}'::jsonb, 'B2: 1B nu are analize: zerouri adevărate, numărate');
select tests.authenticate_as_anon();
select throws_ok($$ select pg_temp.bs() $$, '42501', null, 'B2: anon nu execută');
reset role;

-- Z1. Regimul funcțiilor ----------------------------------------------------------------------------------------------------------
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('brand_portfolio_status', 'brand_insights_summary') and (p.prosecdef or p.provolatile <> 's') $$,
  'Z1: ambele funcții sunt INVOKER și STABLE');

select * from finish();
rollback;
