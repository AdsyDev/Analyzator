-- Etapa 5, punctul 10 (decizia BF): tipul sursei unei mențiuni și „De unde vin mențiunile”.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 2A = 2000…0021
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'Europe/Bucharest')::date $$;

insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id) values
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable', 'ws-bf-1a'),
  ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'planable', 'ws-bf-1b'),
  ('50000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'planable', 'ws-bf-2a');
insert into public.sync_runs (id, tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, rows_written, started_at, finished_at)
select ('6' || substr(c.id::text, 2))::uuid, c.tenant_id, c.brand_id, c.id, 'planable_listening', current_date - 35, current_date - 1, 'succeeded', 1, now(), now()
from public.source_connections c where c.external_account_id like 'ws-bf-%';

-- O mențiune: cheile `s:` sunt mențiunile fără link (și, aici, fără text).
create function pg_temp.mention(p_tenant text, p_brand text, p_src text, p_id text, p_source text, p_day integer, p_language text default null, p_owned boolean default false)
returns void language sql as $$
  insert into public.mentions (tenant_id, brand_id, native_id, url, source_name, published_at, text, sentiment, author_is_owned, language,
                               collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
  values (p_tenant::uuid, p_brand::uuid, p_id, case when p_id like 'h:%' then 'https://x.test/' || p_id end, p_source,
          ((pg_temp.today() - p_day)::timestamp + interval '12 hours') at time zone 'Europe/Bucharest',
          case when p_id like 'h:%' then 'O părere despre produs, cu text.' else '' end, 'unknown', p_owned, p_language,
          now(), 'api', repeat('a', 64), 'Europe/Bucharest', 't', p_src::uuid, ('6' || substr(p_src, 2))::uuid)
$$;

-- Brandul 1A, ultimele 5 zile: 4 de pe rețele (una din contul propriu), 2 de pe web fără conținut și una cu link, un forum,
-- o recenzie, o știre, un blog, o sursă nerecunoscută și una fără nume. În plus: una în altă limbă și una în afara perioadei.
select pg_temp.mention('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-0000000000c1', v.id, v.src, v.day, v.lang, v.own)
from (values
  ('h:i1', 'instagram', 1, null, false), ('h:i2', 'Instagram', 2, null, false), ('h:i3', 'instagram', 2, null, true),
  ('h:f1', 'facebook', 3, null, false),
  ('s:w1', 'web', 1, null, false), ('s:w2', 'web', 4, null, false), ('h:w3', 'web', 4, null, false),
  ('h:fo', 'Forum Sănătatea Ta', 2, null, false),
  ('h:re', 'Review farmacie online', 2, null, false),
  ('h:st', 'ȘTIRI locale', 3, null, false),
  ('h:bl', 'blogspot', 3, null, false),
  ('h:po', 'podcast', 5, null, false),
  ('h:nn', null, 5, null, false),
  ('h:en', 'instagram', 1, 'en', false),
  ('h:old', 'instagram', 40, null, false)
) v (id, src, day, lang, own);
select pg_temp.mention('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-0000000000c2', 'h:b' || g, 'tiktok', 1)
from generate_series(1, 7) g;
select pg_temp.mention('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000c3', 'h:c' || g, 'web', 1)
from generate_series(1, 9) g;

-- P1. Funcția pură -------------------------------------------------------------------------------------------------------
select results_eq(
  $$ select metrics.mention_source_type(c) from unnest(array[
       'instagram', 'Facebook (public)', 'TikTok', 'youtube', 'LinkedIn', 'threads', 'twitter', 'x', 'X (Twitter)', 'pinterest',
       'reddit', 'Forum Sănătatea Ta', 'Review farmacie online', 'Recenzii', 'ȘTIRI locale', 'Presă online', 'news', 'Blog personal',
       'web', ' Web ', 'podcast', 'webinar', 'xing', '', '   ', null]) with ordinality u (c, n) order by n $$,
  $$ values ('social'), ('social'), ('social'), ('social'), ('social'), ('social'), ('social'), ('social'), ('social'), ('social'),
            ('forum'), ('forum'), ('review'), ('review'), ('news'), ('news'), ('news'), ('blog'),
            ('web'), ('web'), ('other'), ('other'), ('other'), (null), (null), (null) $$,
  'P1: rețelele sunt „social”; un nume care își spune tipul îl primește; „web” rămâne web; restul e „other”; lipsa rămâne lipsă');
select is((select provolatile::text from pg_proc where oid = 'metrics.mention_source_type(text)'::regprocedure), 'i', 'P1: funcție pură (IMMUTABLE)');

-- P2. Mențiunile pe tipul sursei -------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) - 'types',
  '{"connected": true, "total": 13, "without_content": 2}'::jsonb,
  'P2: 13 mențiuni în perioadă (fără cea în altă limbă și fără cea din afara perioadei), 2 fără conținut');
select results_eq(
  $$ select t ->> 'type', (t ->> 'mentions')::int, round((t ->> 'share_pct')::numeric, 2), (t ->> 'without_content')::int
     from jsonb_array_elements(public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) -> 'types') with ordinality x (t, n)
     order by n $$,
  $$ values ('social', 4, 30.77, 0), ('web', 3, 23.08, 2), ('blog', 1, 7.69, 0), ('forum', 1, 7.69, 0), ('news', 1, 7.69, 0),
            ('other', 1, 7.69, 0), ('review', 1, 7.69, 0), ('unknown', 1, 7.69, 0) $$,
  'P2: tipurile în ordinea mențiunilor, cu ponderea din total; mențiunile de pe web nu sunt împărțite pe alte tipuri; contul propriu se numără, ca la „Mențiuni”');
select is(
  (select sum((t ->> 'mentions')::int)::int from jsonb_array_elements(public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) -> 'types') t),
  (public.brand_listening_overview('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) ->> 'total')::int,
  'P2: tipurile se adună la totalul din „Mențiuni pe zi” (aceeași bază)');
select is(public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 1, pg_temp.today() - 1),
  '{"connected": true, "total": 2, "without_content": 1, "types": [{"type": "social", "mentions": 1, "share_pct": 50, "without_content": 0}, {"type": "web", "mentions": 1, "share_pct": 50, "without_content": 1}]}'::jsonb,
  'P2: o singură zi; la egalitate, în ordinea numelui');
select is(public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 30, pg_temp.today() - 20),
  '{"connected": true, "total": 0, "without_content": 0, "types": []}'::jsonb,
  'P2: o perioadă fără mențiuni: zero și lista goală');
select throws_ok($$ select public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today(), pg_temp.today() - 1) $$, '22023', null, 'P2: perioada inversată e respinsă');
select throws_ok($$ select public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 500, pg_temp.today()) $$, '22023', null, 'P2: perioada prea lungă e respinsă');

-- S1. Acces ------------------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.brand_mention_source_types('20000000-0000-0000-0000-000000000012', pg_temp.today() - 5, pg_temp.today()) $$, '42501', null, 'S1: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_mention_source_types('20000000-0000-0000-0000-000000000021', pg_temp.today() - 5, pg_temp.today()) $$, '42501', null, 'S1: brandul altui client e refuzat');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is((public.brand_mention_source_types('20000000-0000-0000-0000-000000000012', pg_temp.today() - 5, pg_temp.today()) ->> 'total')::int, 7, 'S1: brandul 1B își vede doar mențiunile lui');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((public.brand_mention_source_types('20000000-0000-0000-0000-000000000021', pg_temp.today() - 5, pg_temp.today()) ->> 'total')::int, 9, 'S1: celălalt client își vede doar brandul lui');
select throws_ok($$ select public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) $$, '42501', null, 'S1: administratorul altui client e refuzat');
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) $$, '42501', null, 'S1: clientul fără acces la brand e refuzat');
select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_mention_source_types('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today()) $$, '42501', null, 'S1: anon nu poate executa funcția');

-- S2. Regimul funcției -------------------------------------------------------------------------------------------------------
reset role;
select is((select prosecdef from pg_proc where oid = 'public.brand_mention_source_types(uuid, date, date)'::regprocedure), false, 'S2: funcția e SECURITY INVOKER');
select is((select provolatile::text from pg_proc where oid = 'public.brand_mention_source_types(uuid, date, date)'::regprocedure), 's', 'S2: funcția e STABLE');

select * from finish();
rollback;
