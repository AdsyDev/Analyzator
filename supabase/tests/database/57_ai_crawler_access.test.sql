-- Etapa 6, punctul 1 (decizia BG): accesul roboților AI, din robots.txt.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 2A = 2000…0021
-- admin T1 = 3000…0001 · strategist T1 (1A) = 3000…0002 · account T1 (1B) = 3000…0003 · client T1 (1A) = 3000…0004
-- client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Un rând al unei citiri.
create function pg_temp.r(p_tenant text, p_brand text, p_day date, p_robot text, p_pos int, p_scope text, p_rules jsonb, p_status int default 200)
returns void language sql as $$
  insert into public.ai_crawler_access (tenant_id, brand_id, checked_on, robot, operator, purpose, position, rule_scope, rules, rules_total, robots_url, http_status, collected_at, payload_hash, schema_version)
  values (p_tenant::uuid, p_brand::uuid, p_day, p_robot, 'Operator ' || p_robot, case when p_pos = 1 then 'pentru antrenare' end, p_pos, p_scope, p_rules,
          case when jsonb_typeof(p_rules) = 'array' then jsonb_array_length(p_rules) else 0 end, 'https://exemplu.test/robots.txt', p_status, now(), repeat('a', 64), 't')
$$;
create function pg_temp.robot(p_out jsonb, p_robot text) returns jsonb language sql as $$
  select e from jsonb_array_elements(p_out -> 'robots') e where e ->> 'robot' = p_robot
$$;

-- P1. Efectul regulilor ------------------------------------------------------------------------------------------------------
select is(metrics.robots_rules_effect('[]'), 'allowed', 'P1: fără reguli, nicio restricție');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": ""}]'), 'allowed', 'P1: Disallow fără cale nu restrânge nimic');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/"}]'), 'blocked', 'P1: Disallow: / interzice tot site-ul');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/*"}]'), 'blocked', 'P1: /* e totuna cu /');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "*"}]'), 'blocked', 'P1: * singur e totuna cu /');
select is(metrics.robots_rules_effect('[{"type": "Disallow", "path": "/"}]'), 'blocked', 'P1: tipul regulii nu ține de majuscule');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/cont"}, {"type": "disallow", "path": "/cos"}]'), 'partial', 'P1: câteva căi interzise = parțial');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/$"}]'), 'partial', 'P1: /$ interzice doar prima pagină');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/"}, {"type": "allow", "path": "/blog"}]'), 'partial', 'P1: Disallow: / cu un Allow mai precis lasă o parte deschisă');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/"}, {"type": "allow", "path": "/"}]'), 'allowed', 'P1: la reguli identice câștigă Allow');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "*"}, {"type": "allow", "path": "/"}]'), 'allowed', 'P1: și când una e scrisă cu *');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/"}, {"type": "allow", "path": "/"}, {"type": "disallow", "path": "/cont"}]'), 'partial', 'P1: restul interdicțiilor rămân');
select is(metrics.robots_rules_effect('[{"type": "allow", "path": "/"}]'), 'allowed', 'P1: doar Allow = permis');
select is(metrics.robots_rules_effect('[{"type": "disallow", "path": "/cont"}, {"type": "allow", "path": "/cont"}]'), 'allowed', 'P1: o interdicție anulată de un Allow identic');
select is(metrics.robots_rules_effect(null), 'allowed', 'P1: fără listă, nicio restricție');
select is(metrics.robots_rules_effect('{"type": "disallow", "path": "/"}'), 'allowed', 'P1: ce nu e listă nu se interpretează ca regulă');

select is(metrics.ai_crawler_status('robot', '[{"type": "disallow", "path": "/"}]'), 'blocked', 'P1: robot numit, tot site-ul interzis');
select is(metrics.ai_crawler_status('robot', '[]'), 'allowed', 'P1: robot numit, fără restricții');
select is(metrics.ai_crawler_status('general', '[{"type": "disallow", "path": "/"}]'), 'unspecified', 'P1: robot nenumit = nespecificat, orice ar spune regula generală');
select is(metrics.ai_crawler_status('none', '[]'), 'unspecified', 'P1: niciun grup = nespecificat');
select is(metrics.ai_crawler_general_effect('general', '[{"type": "disallow", "path": "/"}]'), 'blocked', 'P1: regula generală interzice tot');
select is(metrics.ai_crawler_general_effect('general', '[{"type": "disallow", "path": "/cont"}]'), 'partial', 'P1: regula generală interzice o parte');
select is(metrics.ai_crawler_general_effect('none', '[]'), 'allowed', 'P1: fără niciun grup nu există restricții');
select is(metrics.ai_crawler_general_effect('robot', '[{"type": "disallow", "path": "/"}]'), null, 'P1: pentru un robot numit nu există „regulă generală”');

-- P2. Ultima citire, cu starea fiecărui robot ---------------------------------------------------------------------------------
-- Brandul 1A: trei citiri. GPTBot: permis → blocat (1 dec.) → blocat. ClaudeBot: nenumit, regula generală trece de la
-- „permite” la „interzice o parte” pe 8 dec. PerplexityBot: mereu parțial. Robotul vechi nu mai e în ultima citire.
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-11-24', 'GPTBot', 1, 'robot', '[]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-11-24', 'ClaudeBot', 2, 'general', '[]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-11-24', 'PerplexityBot', 3, 'robot', '[{"type": "disallow", "path": "/cont"}]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-11-24', 'RobotVechi', 4, 'robot', '[{"type": "disallow", "path": "/"}]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-01', 'GPTBot', 1, 'robot', '[{"type": "disallow", "path": "/"}]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-01', 'ClaudeBot', 2, 'general', '[]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-01', 'PerplexityBot', 3, 'robot', '[{"type": "disallow", "path": "/cont"}]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-08', 'GPTBot', 1, 'robot', '[{"type": "disallow", "path": "/"}]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-08', 'ClaudeBot', 2, 'general', '[{"type": "disallow", "path": "/cont"}]');
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-08', 'PerplexityBot', 3, 'robot', '[{"type": "disallow", "path": "/cont"}]');
-- Brandul 1B: site fără robots.txt. Brandul 2A (alt client): tot blocat.
select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '2026-12-08', 'GPTBot', 1, 'none', '[]', 404);
select pg_temp.r('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '2026-12-08', 'GPTBot', 1, 'robot', '[{"type": "disallow", "path": "/"}]');

update public.brands set domain = 'exemplu.test' where id = '20000000-0000-0000-0000-000000000011';
update public.brands set domain = null where id = '20000000-0000-0000-0000-000000000012';

select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
create temp table out_1a as select public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000011') as o;
grant select on out_1a to public;
select is((select o ->> 'checked_on' from out_1a), '2026-12-08', 'P2: ziua ultimei citiri');
select is((select o ->> 'domain_set' from out_1a), 'true', 'P2: brandul are domeniu');
select is((select o ->> 'file_found' from out_1a), 'true', 'P2: fișierul a fost găsit');
select is((select o ->> 'robots_url' from out_1a), 'https://exemplu.test/robots.txt', 'P2: adresa citită');
select is((select jsonb_agg(e ->> 'robot') from out_1a, jsonb_array_elements(o -> 'robots') e), '["GPTBot", "ClaudeBot", "PerplexityBot"]'::jsonb,
  'P2: roboții ultimei citiri, în ordinea din configurare; cel scos din listă nu mai apare');
select is((select pg_temp.robot(o, 'GPTBot') ->> 'status' from out_1a), 'blocked', 'P2: GPTBot e blocat');
select is((select pg_temp.robot(o, 'GPTBot') -> 'general_effect' from out_1a), 'null'::jsonb, 'P2: un robot numit nu are „regulă generală”');
select is((select pg_temp.robot(o, 'GPTBot') ->> 'operator' from out_1a), 'Operator GPTBot', 'P2: operatorul de pe rând');
select is((select pg_temp.robot(o, 'GPTBot') ->> 'purpose' from out_1a), 'pentru antrenare', 'P2: la ce folosește');
select is((select pg_temp.robot(o, 'ClaudeBot') -> 'purpose' from out_1a), 'null'::jsonb, 'P2: fără detaliu rămâne null');
select is((select pg_temp.robot(o, 'GPTBot') -> 'rules' from out_1a), '[{"type": "disallow", "path": "/"}]'::jsonb, 'P2: regulile aplicate, cum sunt în fișier');
select is((select pg_temp.robot(o, 'GPTBot') -> 'previous' from out_1a), '{"status": "allowed", "general_effect": null, "changed_on": "2026-12-01"}'::jsonb,
  'P2: ultima schimbare a lui GPTBot: din permis, la citirea din 1 dec. (nu la ultima citire, unde starea e aceeași)');
select is((select pg_temp.robot(o, 'ClaudeBot') ->> 'status' from out_1a), 'unspecified', 'P2: ClaudeBot nu e numit');
select is((select pg_temp.robot(o, 'ClaudeBot') ->> 'general_effect' from out_1a), 'partial', 'P2: regula generală interzice o parte');
select is((select pg_temp.robot(o, 'ClaudeBot') -> 'previous' from out_1a), '{"status": "unspecified", "general_effect": "allowed", "changed_on": "2026-12-08"}'::jsonb,
  'P2: schimbarea regulii generale se vede și la un robot nenumit');
select is((select pg_temp.robot(o, 'PerplexityBot') ->> 'status' from out_1a), 'partial', 'P2: PerplexityBot e blocat parțial');
select is((select pg_temp.robot(o, 'PerplexityBot') -> 'previous' from out_1a), 'null'::jsonb, 'P2: fără nicio schimbare de la prima citire, previous e null');
select is((select (pg_temp.robot(o, 'PerplexityBot') ->> 'rules_total')::int from out_1a), 1, 'P2: numărul de reguli ale grupului');
reset role;

-- P3. Fără fișier, fără citire, fără domeniu ---------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000012') ->> 'file_found', 'false', 'P3: site fără robots.txt');
select is(pg_temp.robot(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000012'), 'GPTBot') ->> 'status', 'unspecified', 'P3: fără fișier, robotul e nespecificat');
select is(pg_temp.robot(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000012'), 'GPTBot') ->> 'general_effect', 'allowed', 'P3: și nu are nicio restricție');
select is(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000012') ->> 'domain_set', 'false', 'P3: domeniul șters între timp se spune, citirea veche rămâne');
reset role;
delete from public.ai_crawler_access where brand_id = '20000000-0000-0000-0000-000000000012';
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000012'), '{"checked_on": null, "domain_set": false}'::jsonb, 'P3: nicio citire și niciun domeniu');
reset role;
update public.brands set domain = 'alt.test' where id = '20000000-0000-0000-0000-000000000012';
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000012'), '{"checked_on": null, "domain_set": true}'::jsonb, 'P3: domeniu configurat, încă necitit: lipsă de date, nu „permis”');
reset role;

-- P4. Izolare ----------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.ai_crawler_access), 10, 'P4: clientul citește doar rândurile brandului lui');
select is(pg_temp.robot(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000011'), 'GPTBot') ->> 'status', 'blocked', 'P4: clientul vede aceeași stare ca agenția');
select throws_ok($$ select public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P4: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000021') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P4: brandul altui client e refuzat');
select throws_ok($$ insert into public.ai_crawler_access (tenant_id, brand_id, checked_on, robot, operator, position, rule_scope, rules, rules_total, robots_url, http_status, collected_at, payload_hash, schema_version)
                    select tenant_id, brand_id, '2026-12-15', robot, operator, position, rule_scope, rules, rules_total, robots_url, http_status, now(), payload_hash, 't' from public.ai_crawler_access limit 1 $$,
  '42501', null, 'P4: clientul nu poate scrie o citire');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into public.ai_crawler_access (tenant_id, brand_id, checked_on, robot, operator, position, rule_scope, rules, rules_total, robots_url, http_status, collected_at, payload_hash, schema_version)
                    select tenant_id, brand_id, '2026-12-15', robot, operator, position, rule_scope, rules, rules_total, robots_url, http_status, now(), payload_hash, 't' from public.ai_crawler_access limit 1 $$,
  '42501', null, 'P4: nici administratorul agenției: scrie doar workerul');
select throws_ok($$ update public.ai_crawler_access set rules = '[]' $$, '42501', null, 'P4: nicio modificare din aplicație');
select throws_ok($$ delete from public.ai_crawler_access $$, '42501', null, 'P4: nicio ștergere din aplicație');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.ai_crawler_access), 0, 'P4: clientul fără acces nu citește nimic');
select throws_ok($$ select public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P4: și funcția îl refuză');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select count(*)::int from public.ai_crawler_access), 1, 'P4: adminul altui client vede doar citirea lui');
select is(pg_temp.robot(public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000021'), 'GPTBot') -> 'previous', 'null'::jsonb, 'P4: istoricul altui client nu intră în schimbările lui');
select throws_ok($$ select public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'P4: brandul altui client e refuzat');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select count(*) from public.ai_crawler_access $$, '42501', null, 'P4: anonimul nu citește tabela');
select throws_ok($$ select public.brand_ai_crawler_access('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'P4: și nu poate chema funcția');
reset role;

-- P5. Constrângeri -----------------------------------------------------------------------------------------------------------
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-08', 'GPTBot', 1, 'robot', '[]') $$, '23505', null, 'P5: o singură citire pe zi, brand și robot');
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-09', 'GPTBot', 1, 'altceva', '[]') $$, '23514', null, 'P5: doar cele trei feluri de grup');
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-09', 'GPTBot', 1, 'none', '[{"type": "disallow", "path": "/"}]') $$, '23514', null, 'P5: fără grup nu există reguli');
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-09', 'GPTBot', 1, 'robot', '[]', 404) $$, '23514', null, 'P5: fără fișier nu există grup');
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-09', 'GPTBot', 1, 'none', '[]', 503) $$, '23514', null, 'P5: o eroare a serverului nu se scrie ca citire');
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-09', 'Robot cu spații', 1, 'robot', '[]') $$, '23514', null, 'P5: numele robotului e un token');
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-12-09', 'GPTBot', 1, 'robot', '{"type": "disallow"}') $$, '23514', null, 'P5: regulile sunt o listă');
select throws_ok($$ insert into public.ai_crawler_access (tenant_id, brand_id, checked_on, robot, operator, position, rule_scope, rules, rules_total, robots_url, http_status, collected_at, payload_hash, schema_version)
                    select tenant_id, brand_id, '2026-12-09', robot, operator, position, rule_scope, rules, 0, robots_url, http_status, now(), payload_hash, 't' from public.ai_crawler_access where jsonb_array_length(rules) = 1 limit 1 $$,
  '23514', null, 'P5: numărul de reguli nu poate fi mai mic decât lista păstrată');
select throws_ok($$ select pg_temp.r('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000021', '2026-12-09', 'GPTBot', 1, 'robot', '[]') $$, '23503', null, 'P5: brandul trebuie să fie al clientului de pe rând');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'ai_crawler_access'), 4, 'P5: politici explicite pe cele patru comenzi');
select ok((select relrowsecurity from pg_class where oid = 'public.ai_crawler_access'::regclass), 'P5: RLS activ pe ai_crawler_access');
select ok(not (select prosecdef from pg_proc where oid = 'public.brand_ai_crawler_access(uuid)'::regprocedure), 'P5: brand_ai_crawler_access e SECURITY INVOKER');

select * from finish();
rollback;
