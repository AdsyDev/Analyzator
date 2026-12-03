-- Tipul domeniilor citate în răspunsurile AI (decizia AZ, migrația 20261204090000_domain_types.sql).
-- Seed: seomonitor T1 = 5000…0010; set de competitori 1A: competitor1..3.test. Datele de mai jos sunt sintetice.
-- T1: admin 3000…0001 · strategist (1A) …0002 · account (1B) …0003 · client (1A) …0004 · client fără acces …0005 · admin T2 …0011
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- R. Regulile pure ---------------------------------------------------------------------------------------------------------
select is(metrics.citation_domain('https://www.exemplu.ro/pagina?x=1'), 'exemplu.ro', 'R1: fără schemă, cale și www');
select is(metrics.citation_domain('HTTPS://WWW.Presa.Test/Articol'), 'presa.test', 'R1: literele mari nu fac un domeniu diferit');
select is(metrics.citation_domain('https://blog.exemplu.ro'), 'blog.exemplu.ro', 'R1: subdomeniul rămâne');
select is(metrics.citation_domain('nu e un url'), null, 'R1: un text care nu e URL nu are domeniu');
select is(metrics.citation_domain(null), null, 'R1: NULL rămâne NULL');
select ok(metrics.domain_within('exemplu.ro', 'exemplu.ro') and metrics.domain_within('blog.exemplu.ro', 'exemplu.ro'), 'R2: același domeniu sau un subdomeniu');
select ok(not metrics.domain_within('altexemplu.ro', 'exemplu.ro') and not metrics.domain_within('exemplu.ro', 'blog.exemplu.ro'), 'R2: un sufix de text nu e subdomeniu');
select ok(not metrics.domain_within('exemplu.ro', null) and not metrics.domain_within('exemplu.ro', ''), 'R2: fără părinte, nu ține de nimic');
select is(metrics.domain_type(true, 'retailer', true), '{"type": "own", "origin": "source"}'::jsonb, 'R3: site-ul propriu trece înaintea oricărei clasificări');
select is(metrics.domain_type(false, 'retailer', true), '{"type": "retailer", "origin": "manual"}'::jsonb, 'R3: clasificarea agenției trece înaintea setului de competitori');
select is(metrics.domain_type(false, null, true), '{"type": "competitor", "origin": "competitor_set"}'::jsonb, 'R3: competitor, din set');
select is(metrics.domain_type(false, null, false), '{"type": null, "origin": null}'::jsonb, 'R3: neclasificat = NULL, nu „altele”');
select is(metrics.domain_type(null, null, null), '{"type": null, "origin": null}'::jsonb, 'R3: fără informație, tot neclasificat');

-- Date: perioada curentă (ziua d-3): 9 răspunsuri valide și o eroare tehnică; perioada de comparație (ziua d-10): 5 valide.
insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, keyword_id, crawl_at, content, my_brand_present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'openai', 'ai_search', n::text, current_date - 3,
       'Răspuns ' || n, n <= 4, case when n <= 4 then 'brand_present' when n <= 8 then 'brand_absent' when n = 9 then 'refusal' else 'technical_error' end,
       '7', 1, now(), repeat('a', 64), 't'
from generate_series(1, 10) n;
insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, keyword_id, crawl_at, content, my_brand_present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'openai', 'ai_search', n::text, current_date - 10,
       'Răspuns vechi ' || n, false, 'brand_absent', '7', 1, now(), repeat('a', 64), 't'
from generate_series(1, 5) n;
insert into public.ai_citations (tenant_id, brand_id, source_id, engine, keyword_id, crawl_at, url, position, is_own_domain, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', 'openai', v.k, current_date - v.ago, v.url, v.pos, v.own, now(), repeat('a', 64), 't'
from (values
  ('1', 3, 'https://www.1a.test/produs', 1, true),
  ('1', 3, 'https://emag.test/p', 2, false),
  ('1', 3, 'https://forum.test/t', 3, false),
  ('1', 3, 'https://competitor1.test/x', 4, false),
  ('2', 3, 'https://emag.test/q', 1, false),
  ('2', 3, 'https://blog.competitor1.test/y', 2, false),
  ('2', 3, 'https://necunoscut.test/z', 3, false),
  ('3', 3, 'https://emag.test/r', 1, false),
  ('3', 3, 'https://emag.test/r2', 2, false),
  ('4', 3, 'HTTPS://WWW.Presa.Test/Articol', 1, false),
  ('10', 3, 'https://emag.test/eroare', 1, false),
  ('1', 10, 'https://emag.test/p', 1, false),
  ('2', 10, 'https://emag.test/q', 1, false),
  ('3', 10, 'https://forum.test/t', 1, false)
) v (k, ago, url, pos, own);

-- W. Cine scrie clasificarea (RLS) --------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select lives_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'emag.test', 'retailer', '30000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'forum.test', 'other', '30000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'presa.test', 'publication', '30000000-0000-0000-0000-000000000002') $$,
  'W1: strategistul clasifică domenii pe brandul lui');
select lives_ok($$ update public.domain_types set type = 'forum' where domain = 'forum.test' $$, 'W1: și poate schimba tipul');
select is((select updated_by from public.domain_types where domain = 'forum.test'), '30000000-0000-0000-0000-000000000002'::uuid, 'W1: cine a schimbat ultima dată rămâne scris');
select throws_ok($$ update public.domain_types set domain = 'altul.test' where domain = 'forum.test' $$, '42501', null, 'W2: domeniul unui rând nu se poate schimba');
select throws_ok($$ update public.domain_types set brand_id = '20000000-0000-0000-0000-000000000012' where domain = 'forum.test' $$, '42501', null, 'W2: nici brandul');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'emag.test', 'forum', '30000000-0000-0000-0000-000000000002') $$,
  '23505', null, 'W3: un domeniu are un singur tip pe brand');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'x.test', 'magazin', '30000000-0000-0000-0000-000000000002') $$,
  '23514', null, 'W3: tip necunoscut, respins');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'www.X.test', 'retailer', '30000000-0000-0000-0000-000000000002') $$,
  '23514', null, 'W3: domeniul se scrie în forma normalizată');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'y.test', 'retailer', '30000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'W4: nu poți scrie în numele altcuiva');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'y.test', 'retailer', '30000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'W4: strategistul nu scrie pe un brand la care nu are acces');

select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'y.test', 'retailer', '30000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'W5: account-ul nu clasifică, nici pe brandul lui');

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.domain_types), 3, 'W6: clientul citește clasificarea brandului lui');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'y.test', 'retailer', '30000000-0000-0000-0000-000000000004') $$,
  '42501', null, 'W6: dar nu scrie');
update public.domain_types set type = 'other';
delete from public.domain_types;
reset role;
select is((select count(*)::int from public.domain_types where type <> 'other'), 3, 'W6: și nu schimbă și nu șterge nimic');

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.domain_types), 0, 'W7: fără acces la brand, clasificarea nu se vede');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select count(*)::int from public.domain_types), 0, 'W7: administratorul altui tenant nu vede nimic');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'y.test', 'retailer', '30000000-0000-0000-0000-000000000011') $$,
  '42501', null, 'W7: și nu scrie în alt tenant');
select throws_ok($$ insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', 'y.test', 'retailer', '30000000-0000-0000-0000-000000000011') $$,
  null, null, 'W7: nici cu tenantul lui pe brandul altuia');
reset role;
set local role anon;
select throws_ok($$ select count(*) from public.domain_types $$, '42501', null, 'W8: anonim, fără drept pe tabelă');
reset role;

-- S. „Surse citate” și tipurile, citite de client --------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
create temporary table cited on commit drop as
  select public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) as j;
grant select on cited to authenticated;
create function pg_temp.src(p_domain text) returns jsonb language sql as $$
  select s from cited, jsonb_array_elements(j -> 'sources') s where s ->> 'domain' = p_domain $$;

select is((select (j ->> 'valid_answers')::int from cited), 9, 'S1: 9 răspunsuri valide (eroarea tehnică nu intră)');
select is((select (j -> 'comparison' ->> 'valid_answers')::int from cited), 5, 'S1: 5 răspunsuri valide în perioada de comparație');
select is((select (j -> 'comparison' ->> 'end')::date from cited), current_date - 7, 'S1: perioada de comparație e cea dinainte');
select is((select (j ->> 'domains_total')::int from cited), 7, 'S1: 7 domenii citate (cu și fără www e același domeniu)');
select is((select (j ->> 'citations_total')::int from cited), 10, 'S1: 10 citări; cea din răspunsul cu eroare tehnică nu se numără');
select is((select jsonb_agg(s ->> 'domain') from cited, jsonb_array_elements(j -> 'sources') s),
  '["emag.test", "1a.test", "blog.competitor1.test", "competitor1.test", "forum.test", "necunoscut.test", "presa.test"]'::jsonb, 'S2: ordonate după răspunsuri, apoi alfabetic');

select is(pg_temp.src('emag.test') - 'brand_id', '{"domain": "emag.test", "type": "retailer", "type_origin": "manual", "kind": "third_party", "count": 3, "share": 33.33, "delta_pp": -6.67}'::jsonb,
  'S3: 3 răspunsuri din 9 (două citări în același răspuns = un răspuns); înainte 2 din 5');
select is(pg_temp.src('1a.test') ->> 'type', 'own', 'S3: site-ul propriu, recunoscut din sursă');
select is(pg_temp.src('1a.test') ->> 'type_origin', 'source', 'S3: … automat');
select is(pg_temp.src('1a.test') ->> 'kind', 'owned', 'S3: câmpul vechi `kind` rămâne');
select is(pg_temp.src('1a.test') ->> 'brand_id', '20000000-0000-0000-0000-000000000011', 'S3: câmpul vechi `brand_id` rămâne');
select is(pg_temp.src('competitor1.test') ->> 'type_origin', 'competitor_set', 'S3: competitorul, recunoscut din set');
select is(pg_temp.src('blog.competitor1.test') ->> 'type', 'competitor', 'S3: și subdomeniul lui');
select is(pg_temp.src('presa.test') ->> 'type', 'publication', 'S3: clasificarea se potrivește pe domeniul normalizat');
select is(pg_temp.src('forum.test') -> 'delta_pp', '-8.89'::jsonb, 'S3: 1 din 9 acum, 1 din 5 înainte');
select is(pg_temp.src('necunoscut.test') -> 'type', 'null'::jsonb, 'S4: domeniul neclasificat are tipul null');
select is(pg_temp.src('necunoscut.test') -> 'type_origin', 'null'::jsonb, 'S4: … și nicio origine');
select is(pg_temp.src('necunoscut.test') -> 'delta_pp', '11.11'::jsonb, 'S4: necitat înainte = zero măsurat, deci variația e toată ponderea');

select is((select j -> 'types' from cited), '[
  {"type": "retailer", "domains": 1, "citations": 4, "share": 40.00},
  {"type": "publication", "domains": 1, "citations": 1, "share": 10.00},
  {"type": "forum", "domains": 1, "citations": 1, "share": 10.00},
  {"type": "competitor", "domains": 2, "citations": 2, "share": 20.00},
  {"type": "own", "domains": 1, "citations": 1, "share": 10.00},
  {"type": "other", "domains": 0, "citations": 0, "share": 0.00},
  {"type": "unclassified", "domains": 1, "citations": 1, "share": 10.00}]'::jsonb,
  'S5: citările pe tipuri, în ordine fixă; un tip fără citări are zero, iar neclasificatele rămân separate');

-- Fără perioadă de comparație cu răspunsuri: variația lipsește, nu e zero.
select is((select s -> 'delta_pp' from jsonb_array_elements(public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 3, current_date) -> 'sources') s where s ->> 'domain' = 'emag.test'),
  'null'::jsonb, 'S6: fără răspunsuri valide în perioada de comparație, variația e null');
-- Un filtru fără răspunsuri: nicio sursă, iar ponderile pe tipuri lipsesc (nu sunt zero).
select is(public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date, 'gemini') -> 'sources', '[]'::jsonb, 'S7: pe o platformă fără răspunsuri, nicio sursă');
select is((select jsonb_agg(distinct t -> 'share') from jsonb_array_elements(public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date, 'gemini') -> 'types') t),
  '[null]'::jsonb, 'S7: fără citări, ponderea pe tipuri e null');
select is((public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date, null, null, 'custom') ->> 'citations_total')::int, 10, 'S8: `p_kind` e opțional și acceptat');
reset role;

-- Clasificarea agenției trece înaintea setului de competitori; site-ul propriu nu poate fi reclasificat.
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
insert into public.domain_types (tenant_id, brand_id, domain, type, created_by) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'competitor1.test', 'retailer', '30000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '1a.test', 'other', '30000000-0000-0000-0000-000000000001');
select is((select s ->> 'type' || '/' || (s ->> 'type_origin') from jsonb_array_elements(public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) -> 'sources') s where s ->> 'domain' = 'competitor1.test'),
  'retailer/manual', 'S9: administratorul reclasifică un competitor ca retailer');
select is((select s ->> 'type' from jsonb_array_elements(public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) -> 'sources') s where s ->> 'domain' = 'blog.competitor1.test'),
  'competitor', 'S9: subdomeniul fără rând propriu rămâne competitor');
select is((select s ->> 'type' from jsonb_array_elements(public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) -> 'sources') s where s ->> 'domain' = '1a.test'),
  'own', 'S9: site-ul propriu rămâne propriu');
delete from public.domain_types where domain in ('competitor1.test', '1a.test');

-- D. Lista de clasificat -----------------------------------------------------------------------------------------------------------
create temporary table listing on commit drop as select public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') as j;
grant select on listing to authenticated;
select is((select j - 'domains' from listing),
  '{"connected": true, "can_edit": true, "domains_total": 7, "domains_unclassified": 1, "citations_total": 13, "citations_unclassified": 1}'::jsonb,
  'D1: toate citările brandului, din toate colectările (10 + 3)');
select is((select j -> 'domains' -> 0 from listing),
  jsonb_build_object('domain', 'necunoscut.test', 'type', null, 'type_origin', null, 'manual_type', null, 'citations', 1, 'answers', 1, 'last_cited_on', current_date - 3),
  'D2: domeniile neclasificate sunt primele');
select is((select d from listing, jsonb_array_elements(j -> 'domains') d where d ->> 'domain' = 'emag.test'),
  jsonb_build_object('domain', 'emag.test', 'type', 'retailer', 'type_origin', 'manual', 'manual_type', 'retailer', 'citations', 6, 'answers', 5, 'last_cited_on', current_date - 3),
  'D2: un domeniu clasificat, cu citările din toate colectările');
select is((select d ->> 'manual_type' from listing, jsonb_array_elements(j -> 'domains') d where d ->> 'domain' = 'competitor1.test'), null, 'D2: tipul automat nu are rând al agenției');

delete from public.domain_types where domain = 'emag.test';
select is((public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') ->> 'domains_unclassified')::int, 2, 'D3: ștergerea clasificării întoarce domeniul la „neclasificat”');
select is(public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') -> 'domains' -> 0 ->> 'domain', 'emag.test', 'D3: … și îl urcă în capul listei, după citări');

select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is((public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') ->> 'can_edit')::boolean, true, 'D4: strategistul poate clasifica pe brandul lui');
select throws_ok($$ select public.brand_ai_domain_types('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'D4: … dar nu vede lista altui brand');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(coalesce((public.brand_ai_domain_types('20000000-0000-0000-0000-000000000012') ->> 'can_edit')::boolean, false), false, 'D5: account-ul vede lista brandului lui, fără drept de editare');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') $$, '42501', 'Clasificarea domeniilor este disponibilă doar echipei agenției', 'D6: clientul e refuzat');
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'D6: fără acces la brand, refuzat');
select throws_ok($$ select public.brand_ai_cited_sources('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) $$, '42501', null, 'D6: … și la sursele citate');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'D7: administratorul altui tenant, refuzat cu același mesaj');
reset role;
select throws_ok($$ select public.brand_ai_domain_types('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'D7: fără sesiune, refuzat');

-- A. Atributele funcțiilor -------------------------------------------------------------------------------------------------------------
select ok(not (select prosecdef from pg_proc where oid = 'public.brand_ai_domain_types(uuid)'::regprocedure), 'A1: brand_ai_domain_types e SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'public.brand_ai_cited_sources(uuid, date, date, text, text, text)'::regprocedure), 'A1: brand_ai_cited_sources e SECURITY INVOKER');
select ok(not (select prosecdef from pg_proc where oid = 'private.ai_cited_domains(uuid, uuid, date, date, text, text, date)'::regprocedure), 'A1: ai_cited_domains e SECURITY INVOKER');
select ok(not has_function_privilege('anon', 'public.brand_ai_domain_types(uuid)', 'execute'), 'A2: anon nu execută brand_ai_domain_types');
select ok(not has_function_privilege('anon', 'public.brand_ai_cited_sources(uuid, date, date, text, text, text)', 'execute'), 'A2: anon nu execută brand_ai_cited_sources');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'brand_ai_cited_sources'), 1,
  'A3: o singură semnătură pentru brand_ai_cited_sources (cea veche a fost înlocuită)');

select * from finish();
rollback;
