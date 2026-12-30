-- Decizia CF, etapa 3: SE Visible scrie întrebările urmărite în `keywords` (kind = 'ai_prompt') și răspunsurile în
-- tabelele AI existente. Ce se verifică: o întrebare AI nu devine cuvânt de căutare (nu schimbă sursa curentă a
-- cuvintelor, nu apare în lista de cuvinte, nu face un termen „urmărit”); întrebarea unui răspuns SE Visible e textul
-- întrebării lui, chiar dacă un cuvânt de căutare are același număr; subiectele SE Visible dau numele grupului fără să
-- atingă grupurile arhivei; nimic nu trece între clienți. Date SINTETICE, doar aici.
-- T1 = 1000…0001 · brand 1A = 2000…0011 (seranking …0061, sevisible …0071) · brand 1B = 2000…0012 (sevisible …0072)
-- conexiunea veche a lui T1 = 5000…0010 · admin T1 = 3000…01 · client T1 (acces 1A) = …04 · admin T2 = …11
begin;
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.t(p_back integer default 0) returns date language sql as $$ select (now() at time zone 'Europe/Bucharest')::date - p_back $$;
create function pg_temp.item(p_id uuid, p_group text default null) returns jsonb language sql as $$
  select i from jsonb_array_elements(public.brand_ai_answers('20000000-0000-0000-0000-000000000011', pg_temp.t(20), pg_temp.t(0), null, p_group) -> 'items') i
  where i ->> 'id' = p_id::text
$$;
create function pg_temp.term(p_brand uuid, p_term text) returns jsonb language sql as $$
  select t from jsonb_array_elements(public.brand_terms_status(p_brand) -> 'entities') e, jsonb_array_elements(e -> 'terms') t
  where e ->> 'kind' = 'brand' and t ->> 'term' = p_term
$$;

-- Un cuvânt de căutare al lui 1A (SE Ranking), citit acum o oră și observat ieri. Fără `kind`: rămâne cuvânt de căutare.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, search_volume, status, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000061', '123', '101', 'cuvant de cautare', 300, 'active', now() - interval '1 hour', repeat('a', 64), 't');
insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, url, rank, rank_status, keyword_status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000061', '123', '101', 'desktop', pg_temp.t(1), '1a.test', null, 4, 'ranked', 'active', '0', 0, now(), repeat('a', 64), 't');

-- Întrebările SE Visible ale lui 1A, citite acum (mai nou decât cuvântul de căutare). 101 are același număr ca el.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, kind, is_branded, group_ids, status, collected_at, payload_hash, schema_version)
values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000071', 'project-1a', '101', 'care e cel mai bun analgezic?', 'ai_prompt', false, '{sv-2}', 'active', now(), repeat('a', 64), 't'),
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000071', 'project-1a', '102', 'intrebare urmarita',            'ai_prompt', true,  '{sv-2}', 'active', now(), repeat('a', 64), 't'),
  -- 1B are doar întrebări AI, niciun cuvânt de căutare.
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-000000000072', 'project-1b', '201', 'doar intrebare',                'ai_prompt', null,  '{}',     'active', now(), repeat('a', 64), 't');
insert into public.brand_terms (tenant_id, brand_id, competitor, term, created_by)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, 'intrebare urmarita', '30000000-0000-0000-0000-000000000002'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', null, 'cuvant de cautare', '30000000-0000-0000-0000-000000000002');

-- Grupurile: unul din arhivă, cu numărul 2, și subiectul SE Visible cu numărul 2 (identificator `sv-2`), citit mai târziu.
insert into public.keyword_groups (tenant_id, brand_id, source_id, campaign_id, group_id, name, group_type, mapping_version, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1',          '2',    'Grup din arhiva', 'group', 1, now() - interval '20 days', repeat('a', 64), 't'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000071', 'project-1a', 'sv-2', 'Durere',          'group', 0, now(),                      repeat('a', 64), 't');

-- Un răspuns SE Visible de ieri la întrebarea 101 (competitorul 1 apare, brandul nu, o citare proprie) și unul din arhivă,
-- de acum 16 zile, la întrebarea cu același număr a sursei vechi, în grupul 2 al arhivei.
insert into public.ai_answers (id, tenant_id, brand_id, source_id, campaign_id, engine, surface, keyword_id, crawl_at, era, content, content_format, my_brand_present, any_brand_present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
values ('a0000000-0000-0000-0000-000000000681', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000071', 'project-1a', 'openai', 'ai_search', '101', pg_temp.t(1),  'question', 'Răspuns nou',  'markdown', false, true, 'brand_absent', 'sv-2', 0, now(), repeat('b', 64), 't'),
       ('a0000000-0000-0000-0000-000000000682', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1',          'openai', 'ai_search', '101', pg_temp.t(16), null,       'Răspuns vechi', 'markdown', false, null, 'brand_absent', '2',    1, now(), repeat('a', 64), 't');
insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, keyword_id, crawl_at, observed_domain, is_own_brand, present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000071', 'project-1a', 'openai', '101', pg_temp.t(1), '1a.test',          true,  false, 'brand_absent',  'sv-2', 0, now(), repeat('b', 64), 't'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000071', 'project-1a', 'openai', '101', pg_temp.t(1), 'competitor1.test', false, true,  'brand_present', 'sv-2', 0, now(), repeat('b', 64), 't');
insert into public.ai_citations (tenant_id, brand_id, source_id, engine, keyword_id, crawl_at, url, position, is_own_domain, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000071', 'openai', '101', pg_temp.t(1), 'https://1a.test/pagina', 1, true, now(), repeat('b', 64), 't');

-- ===== D. Coloana `kind` ====================================================================================================================

select is((select k.kind from public.keywords k where k.source_id = '50000000-0000-0000-0000-000000000061' and k.keyword_id = '101'), 'search',
  'D1: un cuvânt scris fără `kind` e cuvânt de căutare');
select throws_ok($$ update public.keywords set kind = 'altceva' where keyword_id = '102' $$, '23514', null, 'D2: alt fel de cuvânt e respins');

-- ===== H. Sursa curentă a cuvintelor ========================================================================================================

select is(private.brand_keyword_source('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011'), '50000000-0000-0000-0000-000000000061'::uuid,
  'H1: sursa curentă a cuvintelor lui 1A rămâne proiectul de poziții, deși întrebările AI au fost citite mai târziu');
select is(private.brand_keyword_source('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012'), null,
  'H2: un brand care are doar întrebări AI nu are sursă de cuvinte');

-- ===== K. Întrebările AI nu sunt cuvinte de căutare ==========================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select string_agg(k ->> 'keyword', ' | ' order by k ->> 'keyword')
           from jsonb_array_elements(public.brand_search_keywords('20000000-0000-0000-0000-000000000011', pg_temp.t(7), pg_temp.t(0)) -> 'keywords') k), 'cuvant de cautare',
  'K1: lista de cuvinte nu arată întrebările AI; numărul 101 e cuvântul de căutare, cu textul lui');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.term('20000000-0000-0000-0000-000000000011', 'cuvant de cautare') - 'id', '{"term": "cuvant de cautare", "tracked": true, "volume": 300}'::jsonb,
  'K2: termenul urmărit ca poziție rămâne urmărit după o colectare SE Visible');
select is(pg_temp.term('20000000-0000-0000-0000-000000000011', 'intrebare urmarita') - 'id', '{"term": "intrebare urmarita", "tracked": false, "volume": null}'::jsonb,
  'K3: un termen care e doar întrebare AI nu apare urmărit în căutări');

-- ===== A. Răspunsurile SE Visible în pagină ==================================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(private.ai_question('a0000000-0000-0000-0000-000000000681'), 'care e cel mai bun analgezic?',
  'A1: întrebarea unui răspuns SE Visible e textul întrebării lui, nu cuvântul de căutare cu același număr');
select is(private.ai_question('a0000000-0000-0000-0000-000000000682'), '101',
  'A1: răspunsul din arhivă nu primește textul întrebării SE Visible cu același număr');
select is(pg_temp.item('a0000000-0000-0000-0000-000000000681') - 'id' - 'collected_at',
  '{"engine": "chatgpt", "group": "Durere", "question": "care e cel mai bun analgezic?", "outcome": "not_mentioned", "pv_flag": null}'::jsonb,
  'A2: în listă, răspunsul SE Visible are platforma, subiectul ca grup și întrebarea lui');
select is(pg_temp.item('a0000000-0000-0000-0000-000000000682') ->> 'group', 'Grup din arhiva',
  'A2: grupul 2 al arhivei își păstrează numele, deși subiectul SE Visible are același număr');
select is((select count(*)::int from jsonb_array_elements(public.brand_ai_answers('20000000-0000-0000-0000-000000000011', pg_temp.t(20), pg_temp.t(0), null, 'Durere') -> 'items')), 1,
  'A3: filtrul pe subiect aduce doar răspunsurile lui');
select is(pg_temp.item('a0000000-0000-0000-0000-000000000681', 'Durere') ->> 'question', 'care e cel mai bun analgezic?', 'A3: și e răspunsul SE Visible');
select is(public.brand_ai_answer('20000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000681') -> 'citations',
  '[{"n": 1, "url": "https://1a.test/pagina", "owned": true, "title": "1a.test", "domain": "1a.test"}]'::jsonb,
  'A4: răspunsul deschis arată citările lui');
select is(public.brand_ai_answer('20000000-0000-0000-0000-000000000011', 'a0000000-0000-0000-0000-000000000681') -> 'entities_present',
  (select jsonb_build_array(m.id) from public.competitor_set_members m where m.brand_id = '20000000-0000-0000-0000-000000000011' and m.domain = 'competitor1.test'),
  'A4: și competitorul menționat, legat de setul de competitori prin domeniu');
select is((select (e ->> 'total_answers')::int from jsonb_array_elements(public.brand_ai_engines('20000000-0000-0000-0000-000000000011', pg_temp.t(7), pg_temp.t(0)) -> 'engines') e where e ->> 'engine' = 'chatgpt'), 1,
  'A5: răspunsul intră în totalurile pe platformă ale perioadei');

-- ===== I. Ultima zi a arhivei se găsește din index (decizia CF-28) ===================================================================
-- Colectorul întreabă ultima zi scrisă de altă conexiune în cele trei tabele; fără index pe zi, întrebarea pe citări a
-- depășit limita de timp la prima rulare reală (30 dec. 2026).

select has_index('public', 'ai_citations', 'ai_citations_brand_crawl_idx', array['tenant_id', 'brand_id', 'crawl_at', 'source_id'],
  'I1: citările au index pe (client, brand, zi, conexiune)');
select has_index('public', 'ai_answers', 'ai_answers_brand_crawl_idx', array['tenant_id', 'brand_id', 'crawl_at', 'engine'],
  'I1: răspunsurile au index pe (client, brand, zi, motor)');
select has_index('public', 'ai_brand_observations', 'ai_brand_observations_brand_crawl_idx', array['tenant_id', 'brand_id', 'crawl_at', 'engine'],
  'I1: prezențele au index pe (client, brand, zi, motor)');

-- ===== C. Nimic nu trece între clienți ======================================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is(private.ai_question('a0000000-0000-0000-0000-000000000681'), null, 'C1: adminul altui client nu citește întrebarea unui răspuns al lui 1A');
select is((select count(*)::int from public.keywords k where k.kind = 'ai_prompt'), 0, 'C1: nici întrebările urmărite ale altui client');
select throws_ok($$ select public.brand_ai_answers('20000000-0000-0000-0000-000000000011', current_date - 7, current_date) $$, '42501', null, 'C1: nici răspunsurile lui');

reset role;
select * from finish();
rollback;
