-- Decizia CF, etapa 2: un brand are cuvinte din două surse (arhiva SEOmonitor și proiectul SE Ranking), iar numerele
-- cuvintelor din cele două surse nu au legătură între ele. Ce se verifică: lista de cuvinte a unei perioade vine dintr-o
-- singură sursă; același număr din altă sursă nu schimbă textul unui cuvânt sau al unei întrebări AI; un cuvânt fără semn
-- de brand de la sursă primește regula produsului pe termenii de brand; „urmărit” înseamnă urmărit în sursa curentă;
-- nimic nu trece între clienți. Date SINTETICE, doar aici.
-- T1 = 1000…0001 · brand 1A = 2000…0011 (seranking …0061) · brand 1B = 2000…0012 (seranking …0062)
-- conexiunea veche a lui T1 = 5000…0010 · admin T1 = 3000…01 · client T1 (acces 1A) = …04 · admin T2 = …11
begin;
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.t(p_back integer default 0) returns date language sql as $$ select (now() at time zone 'Europe/Bucharest')::date - p_back $$;
create function pg_temp.kw(p_start date, p_end date, p_type text default null) returns jsonb language sql as $$
  select public.brand_search_keywords('20000000-0000-0000-0000-000000000011', p_start, p_end, p_type) -> 'keywords'
$$;
create function pg_temp.names(p jsonb) returns text language sql as $$
  select string_agg(k ->> 'keyword', ' | ' order by lower(k ->> 'keyword') collate "C") from jsonb_array_elements(p) k
$$;
create function pg_temp.term(p_brand uuid, p_term text) returns jsonb language sql as $$
  select t from jsonb_array_elements(public.brand_terms_status(p_brand) -> 'entities') e, jsonb_array_elements(e -> 'terms') t
  where e ->> 'kind' = 'brand' and t ->> 'term' = p_term
$$;

-- Arhiva lui 1A (conexiunea veche): trei cuvinte, observate acum 20–15 zile. Cuvântul 502 are semnul sursei: nu e de brand.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '500', 'vechi unu',     null,  900, 'active', now() - interval '15 days', repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '501', 'urinal vechi',  null,  800, 'active', now() - interval '15 days', repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '502', 'urinal forum',  false, 700, 'active', now() - interval '15 days', repeat('a', 64), 't');
insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, url, rank, rank_status, keyword_status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', k, d, pg_temp.t(b), '1a.test', 'https://1a.test/' || k, 5, 'ranked', 'active', '7', 1, now(), repeat('a', 64), 't'
from unnest(array['500', '501', '502']) k, unnest(array['desktop', 'mobile']) d, generate_series(15, 20) b;

-- Proiectul SE Ranking al lui 1A: trei cuvinte, observate acum 5–1 zile. Cuvântul 500 are același număr ca unul din arhivă,
-- dar e alt cuvânt. Niciunul nu are semn de brand: SE Ranking nu îl dă.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000061', '123', '500', 'nou cu acelasi numar', null, 100, 'active', now(), repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000061', '123', '777', 'Urinal preț',          null, 300, 'active', now(), repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000061', '123', '778', 'antiurinal',           null, 200, 'active', now(), repeat('a', 64), 't');
insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, url, rank, rank_status, keyword_status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000061', '123', k, d, pg_temp.t(b), '1a.test', null, 3 + b, 'ranked', 'active', '0', 0, now(), repeat('a', 64), 't'
from unnest(array['500', '777', '778']) k, unnest(array['desktop', 'mobile']) d, generate_series(1, 5) b;

-- 1B are doar arhivă: un cuvânt, observat acum 20 de zile.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-000000000010', '2', '600', 'doar arhiva', null, 50, 'active', now() - interval '20 days', repeat('a', 64), 't');

-- Un răspuns AI din arhivă, la întrebarea cu numărul 500 a sursei vechi; competitorul 1 apare în el, brandul nu.
insert into public.ai_answers (id, tenant_id, brand_id, source_id, campaign_id, engine, surface, keyword_id, crawl_at, content, my_brand_present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
values ('a0000000-0000-0000-0000-000000000067', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'openai', 'ai_search', '500', pg_temp.t(16), 'Răspuns', false, 'brand_absent', '7', 1, now(), repeat('a', 64), 't'),
       ('a0000000-0000-0000-0000-000000000068', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'openai', 'ai_search', '999', pg_temp.t(16), 'Răspuns', false, 'brand_absent', '7', 1, now(), repeat('a', 64), 't');
insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, keyword_id, crawl_at, observed_domain, is_own_brand, present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'openai', '500', pg_temp.t(16), 'competitor1.test', false, true, 'brand_present', '7', 1, now(), repeat('a', 64), 't');

-- ===== H. Sursa curentă a cuvintelor =====================================================================================================

select is(private.brand_keyword_source('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011'), '50000000-0000-0000-0000-000000000061'::uuid,
  'H1: după prima colectare SE Ranking, sursa curentă a lui 1A e proiectul SE Ranking');
select is(private.brand_keyword_source('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012'), '50000000-0000-0000-0000-000000000010'::uuid,
  'H1: cât timp există doar arhiva, sursa curentă a lui 1B e conexiunea veche');
select is(private.brand_keyword_source('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021'), null,
  'H1: un brand fără cuvinte nu are sursă');
select is(private.brand_keyword_source('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011'), null,
  'H1: brandul cerut sub alt client nu întoarce nimic');

-- ===== K. Lista de cuvinte ================================================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');

select is(pg_temp.names(pg_temp.kw(pg_temp.t(20), pg_temp.t(15))), 'urinal forum | urinal vechi | vechi unu',
  'K1: o perioadă din arhivă arată cuvintele arhivei, cu textul lor');
select is(pg_temp.names(pg_temp.kw(pg_temp.t(5), pg_temp.t(1))), 'antiurinal | nou cu acelasi numar | Urinal preț',
  'K2: o perioadă de după schimbare arată cuvintele SE Ranking; numărul 500 e cuvântul nou, nu cel vechi');
select is(pg_temp.names(pg_temp.kw(pg_temp.t(20), pg_temp.t(1))), 'antiurinal | nou cu acelasi numar | Urinal preț',
  'K3: o perioadă peste schimbare arată o singură sursă, cea a ultimei zile observate: niciun cuvânt de două ori');
select is((select (k ->> 'rank_mobile')::int from jsonb_array_elements(pg_temp.kw(pg_temp.t(20), pg_temp.t(1))) k where k ->> 'id' = '500'), 4,
  'K3: poziția e a cuvântului nou (ultima zi), nu a celui vechi cu același număr');
select is((select (k ->> 'change_mobile')::int from jsonb_array_elements(pg_temp.kw(pg_temp.t(20), pg_temp.t(1))) k where k ->> 'id' = '500'), 4,
  'K3: schimbarea se calculează doar din observațiile sursei noi (de la 8 la 4), nu față de poziția cuvântului vechi');
select is((select (k ->> 'volume')::int from jsonb_array_elements(pg_temp.kw(pg_temp.t(20), pg_temp.t(15))) k where k ->> 'id' = '500'), 900,
  'K1: volumul cuvântului vechi rămâne al lui');
select is(pg_temp.kw(pg_temp.t(12), pg_temp.t(8)), '[]'::jsonb, 'K4: o perioadă fără nicio observație nu are cuvinte');

-- Semnul de brand. Fără termeni de brand, un cuvânt fără semn de la sursă nu e de brand.
select is((select bool_or((k ->> 'is_brand')::boolean) from jsonb_array_elements(pg_temp.kw(pg_temp.t(5), pg_temp.t(1))) k), false,
  'K5: fără termeni de brand, niciun cuvânt SE Ranking nu e marcat de brand');
reset role;
insert into public.brand_terms (tenant_id, brand_id, competitor, term, created_by)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, 'Urinal', '30000000-0000-0000-0000-000000000002'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, 'vechi unu', '30000000-0000-0000-0000-000000000002'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, 'urinal pret', '30000000-0000-0000-0000-000000000002'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', null, 'doar arhiva', '30000000-0000-0000-0000-000000000002');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.names(pg_temp.kw(pg_temp.t(5), pg_temp.t(1), 'brand')), 'Urinal preț',
  'K6: cu termenul „urinal”, cuvântul care începe cu el e de brand; „antiurinal” nu (regula produsului, la început de cuvânt)');
select is(pg_temp.names(pg_temp.kw(pg_temp.t(5), pg_temp.t(1), 'nonbrand')), 'antiurinal | nou cu acelasi numar',
  'K6: restul sunt generice');
select is(pg_temp.names(pg_temp.kw(pg_temp.t(20), pg_temp.t(15), 'brand')), 'urinal vechi | vechi unu',
  'K7: în arhivă, semnul sursei are întâietate: „urinal forum”, marcat de sursă ca generic, rămâne generic');
select is((select (k ->> 'is_brand')::boolean from jsonb_array_elements(pg_temp.kw(pg_temp.t(20), pg_temp.t(15))) k where k ->> 'id' = '502'), false,
  'K7: iar pagina îl arată generic');

-- ===== S. Termenii de brand: „urmărit” = în sursa curentă ===================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.term('20000000-0000-0000-0000-000000000011', 'urinal pret') - 'id', '{"term": "urinal pret", "tracked": true, "volume": 300}'::jsonb,
  'S1: termenul urmărit în SE Ranking apare urmărit, cu volumul de acolo');
select is(pg_temp.term('20000000-0000-0000-0000-000000000011', 'vechi unu') - 'id', '{"term": "vechi unu", "tracked": false, "volume": null}'::jsonb,
  'S1: termenul urmărit doar în arhivă nu mai apare urmărit după trecerea la SE Ranking');
select is(pg_temp.term('20000000-0000-0000-0000-000000000012', 'doar arhiva') - 'id', '{"term": "doar arhiva", "tracked": true, "volume": 50}'::jsonb,
  'S2: la un brand încă nelegat de SE Ranking, arhiva rămâne sursa curentă');
select is((select (s ->> 'volume')::numeric from private.search_share('20000000-0000-0000-0000-000000000011', '10000000-0000-0000-0000-000000000001',
             (select cs.id from public.competitor_sets cs where cs.brand_id = '20000000-0000-0000-0000-000000000011' order by cs.effective_from desc limit 1)) x,
           lateral to_jsonb(x) s where x.kind = 'brand'), 300::numeric,
  'S3: cota de căutare adună doar volumele sursei curente (300), nu și pe cele din arhivă (900)');

-- ===== A. Întrebarea unui răspuns AI ========================================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(private.ai_question('a0000000-0000-0000-0000-000000000067'), 'vechi unu',
  'A1: întrebarea e cuvântul scris de aceeași conexiune ca răspunsul, nu cuvântul SE Ranking cu același număr');
select is(private.ai_question('a0000000-0000-0000-0000-000000000068'), '999',
  'A1: fără cuvânt de la aceeași conexiune rămâne identificatorul');
select is(public.brand_ai_answer('20000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000067') ->> 'question', 'vechi unu',
  'A2: răspunsul deschis arată întrebarea din arhivă');
select is((select string_agg(i ->> 'question', ' | ' order by i ->> 'question')
           from jsonb_array_elements(public.brand_ai_answers('20000000-0000-0000-0000-000000000011', pg_temp.t(20), pg_temp.t(10)) -> 'items') i), '999 | vechi unu',
  'A2: la fel lista de răspunsuri');
select is(public.brand_competition_gaps('20000000-0000-0000-0000-000000000011', pg_temp.t(20), pg_temp.t(10)) -> 'gaps' -> 0 ->> 'subject', 'vechi unu (ChatGPT)',
  'A3: golul față de competitori numește întrebarea din arhivă');
select is(jsonb_array_length(public.brand_competition_gaps('20000000-0000-0000-0000-000000000011', pg_temp.t(20), pg_temp.t(10)) -> 'gaps'), 1,
  'A3: și rămâne un singur gol pentru întrebare și motor');

-- ===== C. Nimic nu trece între clienți și între roluri =====================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_search_keywords('20000000-0000-0000-0000-000000000011', current_date - 7, current_date) $$, '42501', null,
  'C1: adminul altui client nu citește cuvintele lui 1A');
select is(private.ai_question('a0000000-0000-0000-0000-000000000067'), null, 'C1: nici întrebarea unui răspuns al lui 1A');
select is(private.brand_keyword_source('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011'), null,
  'C1: nici sursa cuvintelor lui');
reset role;
select is(has_function_privilege('anon', 'private.ai_question(uuid)', 'execute'), false, 'C2: anon nu execută ai_question');
select is(has_function_privilege('anon', 'private.brand_keyword_source(uuid, uuid)', 'execute'), false, 'C2: nici brand_keyword_source');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' and p.proname in ('ai_question', 'brand_keyword_source') and not p.prosecdef), 2,
  'C2: cele două ajutoare rulează cu drepturile apelantului (RLS rămâne în vigoare)');

select * from finish();
rollback;
