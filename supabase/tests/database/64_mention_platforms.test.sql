-- Decizia CC (10 dec. 2026): filtrul pe platformă al listei de mențiuni. `brand_mentions` numără mențiunile pe platformă, iar
-- `brand_mention_platforms` dă lista completă a platformelor brandului.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 2A = 2000…0021
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.today() returns date language sql stable as $$ select (now() at time zone 'Europe/Bucharest')::date $$;

insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable', 'ws-cc-1a'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'planable', 'ws-cc-1b'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'planable', 'ws-cc-2a');
insert into public.sync_runs (id, tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, rows_written, started_at, finished_at)
select ('6' || substr(c.id::text, 2))::uuid, c.tenant_id, c.brand_id, c.id, 'planable_listening', current_date - 35, current_date - 1, 'succeeded', 1, now(), now()
from public.source_connections c where c.external_account_id like 'ws-cc-%';

-- O mențiune: cheile `s:` sunt mențiunile fără link și fără text (numărate, dar neafișabile).
create function pg_temp.mention(p_tenant text, p_brand text, p_src text, p_id text, p_source text, p_day integer, p_language text default null, p_owned boolean default false,
                                p_reviewed text default null)
returns void language sql as $$
  insert into public.mentions (tenant_id, brand_id, native_id, url, source_name, published_at, text, sentiment, sentiment_reviewed_by, sentiment_reviewed_at, author_is_owned, language,
                               collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
  values (p_tenant::uuid, p_brand::uuid, p_id, case when p_id like 'h:%' then 'https://x.test/' || p_id end, p_source,
          ((pg_temp.today() - p_day)::timestamp + interval '12 hours') at time zone 'Europe/Bucharest',
          case when p_id like 'h:%' then 'O părere despre produs, cu text.' else '' end, coalesce(p_reviewed, 'unknown'),
          case when p_reviewed is not null then '30000000-0000-0000-0000-000000000001'::uuid end, case when p_reviewed is not null then now() end,
          p_owned, p_language,
          now(), 'api', repeat('a', 64), 'Europe/Bucharest', 't', p_src::uuid, ('6' || substr(p_src, 2))::uuid)
$$;

-- Brandul 1A, ultimele 5 zile: Instagram ×3 (una cu spații în nume, una din contul propriu), Facebook ×2 (una revizuită pozitiv),
-- web ×2 (una fără conținut), două fără nume de platformă (lipsă și doar spații). În plus: una în altă limbă, una în afara
-- perioadei și o platformă (TikTok) care există doar în afara perioadei.
select pg_temp.mention('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-0000000000e1', v.id, v.src, v.day, v.lang, v.own, v.rev)
from (values
  ('h:i1', 'instagram', 1, null, false, null), ('h:i2', '  instagram ', 2, null, false, null), ('h:i3', 'instagram', 2, null, true, null),
  ('h:f1', 'facebook', 3, null, false, null), ('h:f2', 'facebook', 3, null, false, 'positive'),
  ('s:w1', 'web', 1, null, false, null), ('h:w2', 'web', 4, null, false, null),
  ('h:n1', null, 5, null, false, null), ('h:n2', '   ', 5, null, false, null),
  ('h:en', 'instagram', 1, 'en', false, null),
  ('h:old', 'instagram', 40, null, false, null),
  ('h:tt', 'tiktok', 40, null, false, null)
) v (id, src, day, lang, own, rev);
select pg_temp.mention('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-0000000000e2', 'h:b' || g, 'youtube', 1)
from generate_series(1, 7) g;
select pg_temp.mention('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000e3', 'h:c' || g, 'reddit', 1)
from generate_series(1, 9) g;

create function pg_temp.feed(p_sentiment text default null, p_source text default null, p_page integer default 1, p_size integer default 20, p_author text default 'all', p_language text default 'ro')
returns jsonb language sql stable as $$
  select public.brand_mentions('20000000-0000-0000-0000-000000000011', pg_temp.today() - 5, pg_temp.today(), p_sentiment, p_source, p_page, p_size, p_author, p_language)
$$;
create function pg_temp.plats(p jsonb) returns text language sql immutable as $$
  select coalesce(string_agg((e ->> 'platform') || '=' || (e ->> 'total'), ', ' order by n), '') from jsonb_array_elements(p -> 'platforms') with ordinality u (e, n)
$$;

-- P1. Numărătoarea pe platformă ---------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.plats(pg_temp.feed()), 'instagram=3, facebook=2, necunoscută=2, web=1',
  'P1: mențiunile afișabile pe platformă, cele mai multe întâi; numele cu spații se adună la platforma lui, lipsa e „necunoscută”');
select is((pg_temp.feed() ->> 'total')::int, 8, 'P1: totalul listei fără filtru de platformă');
select is((select sum((e ->> 'total')::int)::int from jsonb_array_elements(pg_temp.feed() -> 'platforms') e), (pg_temp.feed() ->> 'total')::int,
  'P1: platformele se adună exact la totalul listei');
select is((pg_temp.feed() ->> 'without_content')::int, 1, 'P1: mențiunea fără conținut rămâne numărată separat, nu pe platformă');

-- P2. Filtrul de platformă nu schimbă numărătoarea; celelalte filtre o schimbă ---------------------------------------------
select is((pg_temp.feed(p_source => 'instagram') ->> 'total')::int, 3, 'P2: filtrul pe Instagram: trei mențiuni, inclusiv cea cu spații în nume');
select is(pg_temp.plats(pg_temp.feed(p_source => 'instagram')), 'instagram=3, facebook=2, necunoscută=2, web=1',
  'P2: cu o platformă aleasă, celelalte rămân în listă, cu aceleași numere');
select is((pg_temp.feed(p_source => 'necunoscută') ->> 'total')::int, 2, 'P2: mențiunile fără nume de platformă se pot filtra');
select is((select string_agg(distinct e ->> 'source_name', ',') from jsonb_array_elements(pg_temp.feed(p_source => 'necunoscută') -> 'items') e), 'necunoscută',
  'P2: cardul primește aceeași cheie ca filtrul');
select is((select string_agg(distinct e ->> 'source_name', ',') from jsonb_array_elements(pg_temp.feed(p_source => 'instagram') -> 'items') e), 'instagram',
  'P2: numele platformei ajunge pe card fără spațiile din sursă');
select is((pg_temp.feed(p_source => 'tiktok') ->> 'total')::int, 0, 'P2: o platformă fără mențiuni în perioadă: listă goală');
select is(pg_temp.plats(pg_temp.feed(p_source => 'tiktok')), 'instagram=3, facebook=2, necunoscută=2, web=1', 'P2: … dar platformele perioadei rămân, ca filtrul să poată fi schimbat');
select is(pg_temp.plats(pg_temp.feed(p_author => 'external')), 'facebook=2, instagram=2, necunoscută=2, web=1', 'P2: filtrul de autor schimbă numerele (fără contul propriu)');
select is(pg_temp.plats(pg_temp.feed(p_author => 'owned')), 'instagram=1', 'P2: doar conturile proprii');
select is(pg_temp.plats(pg_temp.feed(p_sentiment => 'positive')), 'facebook=1', 'P2: filtrul de sentiment schimbă numerele');
select is(pg_temp.plats(pg_temp.feed(p_sentiment => 'unreviewed')), 'instagram=3, necunoscută=2, facebook=1, web=1', 'P2: nerevizuitele, pe platformă');
select is(pg_temp.plats(pg_temp.feed(p_language => 'all')), 'instagram=4, facebook=2, necunoscută=2, web=1', 'P2: cu toate limbile intră și mențiunea în altă limbă');

-- P3. Paginarea ----------------------------------------------------------------------------------------------------------------
select is(jsonb_array_length(pg_temp.feed(p_page => 2, p_size => 3) -> 'items'), 3, 'P3: pagina a doua are trei mențiuni');
select is(jsonb_array_length(pg_temp.feed(p_page => 3, p_size => 3) -> 'items'), 2, 'P3: ultima pagină are restul');
select is(jsonb_array_length(pg_temp.feed(p_page => 4, p_size => 3) -> 'items'), 0, 'P3: după ultima pagină lista e goală');
select is((pg_temp.feed(p_page => 4, p_size => 3) ->> 'total')::int, 8, 'P3: … iar totalul rămâne, ca interfața să se poată întoarce la ultima pagină');
select is(pg_temp.plats(pg_temp.feed(p_page => 2, p_size => 3)), 'instagram=3, facebook=2, necunoscută=2, web=1', 'P3: numerele pe platformă nu depind de pagină');
select is(
  (select count(distinct e ->> 'id')::int from generate_series(1, 3) g, jsonb_array_elements(pg_temp.feed(p_page => g, p_size => 3) -> 'items') e), 8,
  'P3: paginile acoperă toate mențiunile, fără dubluri');

-- P4. Lista completă a platformelor brandului ---------------------------------------------------------------------------------
select is(public.brand_mention_platforms('20000000-0000-0000-0000-000000000011'), '["facebook", "instagram", "necunoscută", "tiktok", "web"]'::jsonb,
  'P4: toate platformele brandului, și cele din afara perioadei, o singură dată fiecare');

-- S1. Acces ------------------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.brand_mention_platforms('20000000-0000-0000-0000-000000000012') $$, '42501', null, 'S1: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_mention_platforms('20000000-0000-0000-0000-000000000021') $$, '42501', null, 'S1: brandul altui client e refuzat');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_mention_platforms('20000000-0000-0000-0000-000000000012'), '["youtube"]'::jsonb, 'S1: brandul 1B își vede doar platformele lui');
select is(pg_temp.plats(public.brand_mentions('20000000-0000-0000-0000-000000000012', pg_temp.today() - 5, pg_temp.today())), 'youtube=7', 'S1: … și doar mențiunile lui, pe platformă');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is(public.brand_mention_platforms('20000000-0000-0000-0000-000000000021'), '["reddit"]'::jsonb, 'S1: celălalt client își vede doar brandul lui');
select is(pg_temp.plats(public.brand_mentions('20000000-0000-0000-0000-000000000021', pg_temp.today() - 5, pg_temp.today())), 'reddit=9', 'S1: … cu numerele lui');
select throws_ok($$ select public.brand_mention_platforms('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'S1: administratorul altui client e refuzat');
select throws_ok($$ select pg_temp.feed() $$, '42501', null, 'S1: … și la lista de mențiuni');
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_mention_platforms('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'S1: clientul fără acces la brand e refuzat');
select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_mention_platforms('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'S1: anon nu poate executa funcția');

-- S2. Regimul funcțiilor -----------------------------------------------------------------------------------------------------
reset role;
select is((select prosecdef from pg_proc where oid = 'public.brand_mention_platforms(uuid)'::regprocedure), false, 'S2: brand_mention_platforms e SECURITY INVOKER');
select is((select provolatile::text from pg_proc where oid = 'public.brand_mention_platforms(uuid)'::regprocedure), 's', 'S2: brand_mention_platforms e STABLE');
select is((select prosecdef from pg_proc where oid = 'public.brand_mentions(uuid, date, date, text, text, integer, integer, text, text)'::regprocedure), false, 'S2: brand_mentions rămâne SECURITY INVOKER');
select is(has_function_privilege('anon', 'public.brand_mentions(uuid, date, date, text, text, integer, integer, text, text)', 'execute'), false, 'S2: anon nu are EXECUTE pe brand_mentions');
select is(has_function_privilege('authenticated', 'public.brand_mentions(uuid, date, date, text, text, integer, integer, text, text)', 'execute'), true, 'S2: authenticated păstrează EXECUTE pe brand_mentions');

select * from finish();
rollback;
