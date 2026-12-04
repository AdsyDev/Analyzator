-- Etapa 5, punctul 9 (decizia BE): jurnalul revizuirilor de sentiment, eticheta sursei și „Timp până la revizuire”.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 2A = 2000…0021
-- admin T1 = 3000…0001 · strategist T1 (acces 1A) = 3000…0002 · account T1 (acces 1B) = 3000…0003 · client T1 (acces 1A) = 3000…0004
-- client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'Europe/Bucharest')::date $$;

insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id) values
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable', 'ws-be-1a'),
  ('50000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'planable', 'ws-be-1b'),
  ('50000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'planable', 'ws-be-2a');
-- Câte o rulare pe conexiune (aceeași terminație a id-ului), cerută de proveniența mențiunilor.
insert into public.sync_runs (id, tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, rows_written, started_at, finished_at)
select ('6' || substr(c.id::text, 2))::uuid, c.tenant_id, c.brand_id, c.id, 'planable_listening', current_date - 35, current_date - 1, 'succeeded', 1, now(), now()
from public.source_connections c where c.external_account_id like 'ws-be-%';

-- O mențiune: `p_seen_hours` = cu câte ore în urmă a intrat (NULL = moment necunoscut, ca la mențiunile vechi).
create function pg_temp.mention(p_tenant text, p_brand text, p_src text, p_id text, p_text text, p_sentiment text, p_owned boolean, p_seen_hours numeric)
returns void language sql as $$
  insert into public.mentions (tenant_id, brand_id, native_id, url, source_name, published_at, text, sentiment, author_is_owned,
                               collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id, first_seen_at)
  values (p_tenant::uuid, p_brand::uuid, p_id, case when p_id like 'h:%' then 'https://x.test/' || p_id end, 'instagram',
          ((pg_temp.today() - 2)::timestamp + interval '12 hours') at time zone 'Europe/Bucharest', p_text, p_sentiment, p_owned,
          now(), 'api', repeat('a', 64), 'Europe/Bucharest', 't', p_src::uuid, ('6' || substr(p_src, 2))::uuid,
          case when p_seen_hours is null then null else now() - make_interval(secs => (p_seen_hours * 3600)::double precision) end)
$$;

-- Brandul 1A: patru mențiuni externe cu conținut, una fără conținut și una din contul propriu.
select pg_temp.mention('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-0000000000b1', v.id, v.txt, v.s, v.own, v.h)
from (values
  ('h:a', 'Am încercat produsul și nu m-a ajutat deloc la durerile de genunchi.', 'negative', false, 2::numeric),
  ('h:b', 'Recomand cu drag, mi-a trecut rigiditatea de dimineață.', 'positive', false, 4),
  ('h:c', 'A folosit cineva produsul acesta pentru articulații?', 'unknown', false, 10),
  ('h:old', 'O mențiune intrată înainte să se țină momentul intrării.', 'neutral', false, null),
  ('s:empty', '', 'positive', false, 1),
  ('h:own', 'Postarea noastră despre mișcare și ritmul de zi cu zi.', 'negative', true, 1)
) v (id, txt, s, own, h);
-- Alt brand al aceluiași client (aceeași cheie naturală) și brandul altui client.
select pg_temp.mention('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-0000000000b2', v.id, 'O părere despre brandul 1B, cu text.', 'neutral', false, v.h)
from (values ('h:a', 1::numeric), ('h:b', 3)) v (id, h);
select pg_temp.mention('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000b3', 'h:a', 'O părere despre brandul celuilalt client.', 'positive', false, 5);

create temporary table kept (k text primary key, v jsonb) on commit drop;
grant all on kept to public;

-- P1. Funcția pură și momentul intrării --------------------------------------------------------------------------------
select is(metrics.review_delay_seconds('2026-12-01 10:00+02', '2026-12-01 12:30+02'), 9000::numeric, 'P1: două ore și jumătate = 9000 de secunde');
select is(metrics.review_delay_seconds('2026-12-01 10:00+02', '2026-12-01 10:00+02'), 0::numeric, 'P1: revizuită în clipa intrării: zero real');
select is(metrics.review_delay_seconds(null, '2026-12-01 12:30+02'), null, 'P1: fără momentul intrării, fără valoare');
select is(metrics.review_delay_seconds('2026-12-01 10:00+02', null), null, 'P1: fără revizuire, fără valoare');
select is(metrics.review_delay_seconds('2026-12-02 10:00+02', '2026-12-01 10:00+02'), null, 'P1: revizuire înaintea intrării: fără valoare, nu negativ');
select is((select provolatile::text from pg_proc where oid = 'metrics.review_delay_seconds(timestamptz, timestamptz)'::regprocedure), 'i', 'P1: funcție pură (IMMUTABLE)');

insert into public.mentions (tenant_id, brand_id, native_id, url, source_name, published_at, text, sentiment, collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'h:new', 'https://x.test/new', 'facebook', now() - interval '3 days', 'O mențiune nouă.', 'unknown',
        now(), 'api', repeat('a', 64), 'Europe/Bucharest', 't', '50000000-0000-0000-0000-0000000000b2', '60000000-0000-0000-0000-0000000000b2');
select is((select first_seen_at from public.mentions where brand_id = '20000000-0000-0000-0000-000000000012' and native_id = 'h:new'), now(),
  'P1: o mențiune nouă primește momentul intrării fără să-l trimită nimeni');
update public.mentions set first_seen_at = now() - interval '9 days', collected_at = now() + interval '1 minute'
where brand_id = '20000000-0000-0000-0000-000000000011' and native_id in ('h:a', 'h:old');
select is((select first_seen_at from public.mentions where brand_id = '20000000-0000-0000-0000-000000000011' and native_id = 'h:a'), now() - interval '2 hours',
  'P1: o colectare ulterioară nu schimbă momentul intrării');
select is((select first_seen_at from public.mentions where brand_id = '20000000-0000-0000-0000-000000000011' and native_id = 'h:old'), null,
  'P1: momentul necunoscut rămâne necunoscut, nu se completează mai târziu');

-- Sentimentul automat de dinaintea oricărei revizuiri: 2 pozitive (h:b, s:empty), 1 neutră, 1 negativă, 1 fără etichetă.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
insert into kept values ('auto', public.brand_listening_overview('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) -> 'auto_sentiment');
select is((select (v ->> 'positive')::int from kept where k = 'auto'), 2, 'P1: sentimentul automat, înainte: 2 pozitive');
select is((select (v ->> 'negative')::int from kept where k = 'auto'), 1, 'P1: sentimentul automat, înainte: 1 negativă');
select is((select (v ->> 'unknown')::int from kept where k = 'auto'), 1, 'P1: sentimentul automat, înainte: 1 fără etichetă');

-- R1. Revizuirea ---------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select lives_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'positive') $$,
  'R1: strategistul etichetează o mențiune a brandului lui');
select results_eq(
  $$ select sentiment, sentiment_reviewed_by::text, sentiment_reviewed_at = now(), source_sentiment from public.mentions
     where brand_id = '20000000-0000-0000-0000-000000000011' and native_id = 'h:a' $$,
  $$ values ('positive', '30000000-0000-0000-0000-000000000002', true, 'negative') $$,
  'R1: triggerul pune eticheta, cine și când; eticheta sursei se păstrează separat');
select results_eq(
  $$ select tenant_id::text, actor_id::text, sentiment, from_sentiment, occurred_at = now() from public.mention_reviews
     where brand_id = '20000000-0000-0000-0000-000000000011' and mention_native_id = 'h:a' $$,
  $$ values ('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'positive', null::text, true) $$,
  'R1: rândul din jurnal are clientul, autorul și momentul puse de trigger; prima revizuire nu are etichetă anterioară');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'positive') $$,
  '23514', null, 'R1: aceeași etichetă a doua oară e respinsă (jurnalul ține doar schimbări)');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 's:empty', 'neutral') $$,
  '23514', null, 'R1: o mențiune fără text și fără link nu poate fi revizuită');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:nu-exista', 'neutral') $$,
  'P0002', null, 'R1: o mențiune care nu există e respinsă');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:b', 'unknown') $$,
  '23514', null, 'R1: eticheta e pozitiv, neutru sau negativ');
select is((select sentiment_reviewed_by from public.mentions where brand_id = '20000000-0000-0000-0000-000000000011' and native_id = 'h:b'), null,
  'R1: o inserare respinsă nu lasă nimic pe mențiune');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment, actor_id) values ('20000000-0000-0000-0000-000000000011', 'h:b', 'neutral', '30000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'R1: autorul nu se poate trimite (îl pune triggerul)');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment, occurred_at) values ('20000000-0000-0000-0000-000000000011', 'h:b', 'neutral', now() - interval '3 days') $$,
  '42501', null, 'R1: momentul nu se poate trimite');
select throws_ok($$ insert into public.mention_reviews (tenant_id, brand_id, mention_native_id, sentiment) values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', 'h:b', 'neutral') $$,
  '42501', null, 'R1: clientul de pe rând nu se poate trimite');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000012', 'h:a', 'negative') $$,
  '42501', null, 'R1: strategistul nu revizuiește în brandul la care nu are acces');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000021', 'h:a', 'negative') $$,
  '42501', null, 'R1: nici în brandul altui client');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values (null, 'h:a', 'negative') $$,
  '42501', null, 'R1: fără brand, fără revizuire');
select lives_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values
    ('20000000-0000-0000-0000-000000000011', 'h:b', 'negative'), ('20000000-0000-0000-0000-000000000011', 'h:c', 'positive'), ('20000000-0000-0000-0000-000000000011', 'h:old', 'negative') $$,
  'R1: mai multe mențiuni într-o singură inserare');

-- Administratorul agenției schimbă eticheta: un rând nou, cu eticheta anterioară.
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select lives_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'neutral') $$,
  'R1: administratorul agenției schimbă eticheta');
select results_eq(
  $$ select sentiment, sentiment_reviewed_by::text, source_sentiment from public.mentions where brand_id = '20000000-0000-0000-0000-000000000011' and native_id = 'h:a' $$,
  $$ values ('neutral', '30000000-0000-0000-0000-000000000001', 'negative') $$,
  'R1: eticheta nouă e pe mențiune; eticheta sursei rămâne cea de la început, nu cea a primei revizuiri');
select results_eq(
  $$ select sentiment, from_sentiment from public.mention_reviews where brand_id = '20000000-0000-0000-0000-000000000011' and mention_native_id = 'h:a' order by id $$,
  $$ values ('positive', null::text), ('neutral', 'positive') $$,
  'R1: jurnalul are ambele rânduri, al doilea cu eticheta anterioară');
select lives_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values
    ('20000000-0000-0000-0000-000000000012', 'h:a', 'positive'), ('20000000-0000-0000-0000-000000000012', 'h:b', 'negative') $$,
  'R1: administratorul revizuiește în orice brand al clientului lui');
select is((select count(*)::int from public.mentions where brand_id = '20000000-0000-0000-0000-000000000021' and sentiment_reviewed_by is not null), 0,
  'R1: aceeași cheie naturală în brandul altui client rămâne neatinsă');

-- R2. Cine nu revizuiește ---------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000012', 'h:new', 'neutral') $$,
  '42501', null, 'R2: rolul account nu revizuiește, nici în brandul lui (AU-1)');
select is((public.brand_mention_review_summary('20000000-0000-0000-0000-000000000012', pg_temp.today(), pg_temp.today()) ->> 'can_review')::boolean, false,
  'R2: rolul account primește can_review = false');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'negative') $$,
  '42501', null, 'R2: clientul nu revizuiește');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:nu-exista', 'negative') $$,
  '42501', null, 'R2: cine nu revizuiește primește același refuz și pentru o mențiune care nu există');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'negative') $$,
  '42501', null, 'R2: administratorul altui client nu revizuiește aici');
select is((select count(*)::int from public.mention_reviews), 0, 'R2: și nu vede jurnalul altui client');
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'negative') $$,
  '42501', null, 'R2: clientul fără acces la brand nu revizuiește');
select is((select count(*)::int from public.mention_reviews), 0, 'R2: și nu vede jurnalul');
select tests.authenticate_as_service_role();
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'negative') $$,
  '42501', null, 'R2: workerul nu revizuiește (revizuirea e a unui om)');
select tests.authenticate_as_anon();
select throws_ok($$ insert into public.mention_reviews (brand_id, mention_native_id, sentiment) values ('20000000-0000-0000-0000-000000000011', 'h:a', 'negative') $$,
  '42501', null, 'R2: anon nu scrie');
select throws_ok($$ select 1 from public.mention_reviews $$, '42501', null, 'R2: anon nu citește');
select throws_ok($$ select public.brand_mention_review_summary('20000000-0000-0000-0000-000000000011', pg_temp.today(), pg_temp.today()) $$, '42501', null,
  'R2: anon nu poate executa funcția');

-- R3. Jurnalul nu se modifică ------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ update public.mention_reviews set sentiment = 'positive' $$, '42501', null, 'R3: nici administratorul nu modifică jurnalul');
select throws_ok($$ delete from public.mention_reviews $$, '42501', null, 'R3: nici nu șterge din el');
select tests.authenticate_as_service_role();
select throws_ok($$ update public.mention_reviews set sentiment = 'positive' $$, '42501', null, 'R3: nici workerul nu modifică jurnalul (doar adăugare)');
select throws_ok($$ delete from public.mention_reviews $$, '42501', null, 'R3: nici nu șterge din el');
reset role;
select throws_ok($$ delete from public.mentions where brand_id = '20000000-0000-0000-0000-000000000011' and native_id = 'h:a' $$, '23503', null,
  'R3: o mențiune revizuită nu se poate șterge de sub jurnal');

-- S1. Rezumatul și timpul până la revizuire ----------------------------------------------------------------------------------
-- 1A: prima revizuire azi pentru h:a (intrată acum 2 ore), h:b (4), h:c (10) și h:old (necunoscut). Mediana celor trei: 4 ore.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(public.brand_mention_review_summary('20000000-0000-0000-0000-000000000011', pg_temp.today(), pg_temp.today()) - 'connected',
  '{"can_review": false, "reviewed": 4, "measured": 3, "unmeasured": 1, "median_seconds": 14400}'::jsonb,
  'S1: clientul vede rezultatul: 4 revizuite, 3 măsurabile, mediana 4 ore; eticheta schimbată nu se numără de două ori');
select is((select count(*)::int from public.mention_reviews), 5, 'S1: clientul citește jurnalul brandului lui (5 rânduri), nu și al altui brand');
select is(public.brand_mention_review_summary('20000000-0000-0000-0000-000000000011', pg_temp.today() - 30, pg_temp.today() - 1) - 'connected',
  '{"can_review": false, "reviewed": 0, "measured": 0, "unmeasured": 0, "median_seconds": null}'::jsonb,
  'S1: o perioadă fără revizuiri: zero revizuite și mediana lipsă, nu zero');
select throws_ok($$ select public.brand_mention_review_summary('20000000-0000-0000-0000-000000000012', pg_temp.today(), pg_temp.today()) $$, '42501', null,
  'S1: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_mention_review_summary('20000000-0000-0000-0000-000000000021', pg_temp.today(), pg_temp.today()) $$, '42501', null,
  'S1: brandul altui client e refuzat');
select throws_ok($$ select public.brand_mention_review_summary('20000000-0000-0000-0000-000000000011', pg_temp.today(), pg_temp.today() - 1) $$, '22023', null,
  'S1: perioada inversată e respinsă');
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is((public.brand_mention_review_summary('20000000-0000-0000-0000-000000000011', pg_temp.today(), pg_temp.today()) ->> 'can_review')::boolean, true,
  'S1: strategistul primește can_review = true');
-- 1B: două mențiuni, intrate acum 1 și 3 ore: mediana e la mijloc, 2 ore.
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(public.brand_mention_review_summary('20000000-0000-0000-0000-000000000012', pg_temp.today(), pg_temp.today()) - 'connected',
  '{"can_review": true, "reviewed": 2, "measured": 2, "unmeasured": 0, "median_seconds": 7200}'::jsonb,
  'S1: număr par de mențiuni: mediana e media celor două din mijloc; brandul 1B își vede doar revizuirile lui');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_mention_review_summary('20000000-0000-0000-0000-000000000011', pg_temp.today(), pg_temp.today()) $$, '42501', null,
  'S1: administratorul altui client e refuzat');

-- S2. Ce văd ecranele după revizuire -------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(public.brand_listening_overview('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) -> 'auto_sentiment',
  (select v from kept where k = 'auto'),
  'S2: sentimentul automat e același ca înainte de revizuiri (citește eticheta sursei, nu pe a omului)');
select results_eq(
  $$ select (d ->> 'total')::int, (d ->> 'positive')::int, (d ->> 'neutral')::int, (d ->> 'negative')::int, (d ->> 'unreviewed')::int
     from public.brand_mention_sentiment('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) d $$,
  $$ values (4, 1, 1, 2, 0) $$,
  'S2: distribuția revizuită: 1 pozitivă, 1 neutră, 2 negative; nimic de revizuit');
select results_eq(
  $$ select i ->> 'sentiment', i ->> 'reviewed_by'
     from jsonb_array_elements(public.brand_mentions('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) -> 'items') i
     where i ->> 'id' = 'h:a' $$,
  $$ values ('neutral', 'utilizator 30000000') $$,
  'S2: lista arată eticheta și cine a revizuit, fără nume');
-- O mențiune revizuită pe altă cale, fără eticheta sursei păstrată: la sentimentul automat e „fără etichetă”, nu cu eticheta omului.
reset role;
update public.mentions set sentiment = 'negative', sentiment_reviewed_by = '30000000-0000-0000-0000-000000000001', sentiment_reviewed_at = now()
where brand_id = '20000000-0000-0000-0000-000000000011' and native_id = 's:empty';
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select results_eq(
  $$ select (s ->> 'positive')::int, (s ->> 'negative')::int, (s ->> 'unknown')::int
     from (select public.brand_listening_overview('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) -> 'auto_sentiment' as s) x $$,
  $$ values (1, 1, 2) $$,
  'S2: fără eticheta sursei păstrată, mențiunea trece la „fără etichetă”; eticheta omului nu intră în sentimentul automat');

-- S3. Politici și regimul funcțiilor --------------------------------------------------------------------------------------------
reset role;
select results_eq(
  $$ select cmd::text collate "C" from pg_policies where schemaname = 'public' and tablename = 'mention_reviews' order by 1 $$,
  $$ values ('DELETE'::text collate "C"), ('INSERT'), ('SELECT'), ('UPDATE') $$,
  'S3: politici explicite pe cele patru comenzi');
select is((select relrowsecurity from pg_class where oid = 'public.mention_reviews'::regclass), true, 'S3: RLS activ');
select is((select prosecdef from pg_proc where oid = 'public.brand_mention_review_summary(uuid, date, date)'::regprocedure), false, 'S3: funcția e SECURITY INVOKER');
select is((select provolatile::text from pg_proc where oid = 'public.brand_mention_review_summary(uuid, date, date)'::regprocedure), 's', 'S3: funcția e STABLE');
select is((select prosecdef from pg_proc where oid = 'public.brand_listening_overview(uuid, date, date)'::regprocedure), false, 'S3: brand_listening_overview a rămas SECURITY INVOKER');
select is((select proconfig::text from pg_proc where oid = 'private.apply_mention_review()'::regprocedure), '{"search_path=\"\""}', 'S3: triggerul are search_path gol');
select is(has_function_privilege('authenticated', 'private.apply_mention_review()', 'execute'), false, 'S3: triggerul nu poate fi apelat direct');
select is(has_table_privilege('authenticated', 'public.mentions', 'update'), false, 'S3: scrierea directă pe mențiuni rămâne închisă utilizatorilor');

select * from finish();
rollback;
