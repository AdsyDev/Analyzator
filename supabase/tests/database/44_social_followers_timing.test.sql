-- Etapa 3, felia 5 (decizia AQ): cardul „Interacțiuni pe postare”, urmăritorii pe săptămâni, momentele de publicare.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 (fără colectare socială)
-- T2 = 1000…0002 · brand 2A = 2000…0021
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici. Ora României: UTC+3 până pe 25 oct. 2026, UTC+2 după.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create temporary table ctx (k text primary key, conn uuid, run uuid) on commit drop;
grant all on ctx to public;
insert into public.source_connections (tenant_id, brand_id, provider, external_account_id) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable', 'ws-aq-1a'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'planable', 'ws-aq-2a');
insert into public.sync_runs (tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, rows_written, started_at, finished_at)
select c.tenant_id, c.brand_id, c.id, 'planable_analytics', '2026-08-01', '2026-11-22', 'succeeded', 10, now() - interval '1 minute', now()
from public.source_connections c where c.external_account_id in ('ws-aq-1a', 'ws-aq-2a');
insert into ctx
select case c.external_account_id when 'ws-aq-1a' then '1a' else '2a' end, c.id, r.id
from public.source_connections c join public.sync_runs r on r.source_connection_id = c.id where c.external_account_id in ('ws-aq-1a', 'ws-aq-2a');

create function pg_temp.f(p_k text, p_platform text, p_account text, p_date date, p_followers bigint)
returns void language sql as $$
  insert into public.social_daily (tenant_id, brand_id, platform, account_id, date, followers, collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
  select c.tenant_id, c.brand_id, p_platform, p_account, p_date, p_followers, now(), 'api', repeat('a', 64), 'Europe/Bucharest', 't', x.conn, x.run
  from ctx x join public.source_connections c on c.id = x.conn where x.k = p_k
$$;
create function pg_temp.p(p_k text, p_post text, p_published timestamptz, p_snapshot date, p_engagements bigint, p_platform text default 'instagram')
returns void language sql as $$
  insert into public.social_posts (tenant_id, brand_id, platform, account_id, post_id, snapshot_date, metrics_scope, published_at, engagements, collected_at, collection_method, payload_hash, source_timezone, schema_version, source_id, sync_run_id)
  select c.tenant_id, c.brand_id, p_platform, 'acc', p_post, p_snapshot, 'lifetime', p_published, p_engagements, now(), 'api', repeat('a', 64), 'Europe/Bucharest', 't', x.conn, x.run
  from ctx x join public.source_connections c on c.id = x.conn where x.k = p_k
$$;

-- Urmăritori. Perioada: luni 2 noiembrie – duminică 22 noiembrie 2026.
-- Instagram, două conturi: în săptămâna 2 al doilea nu are nicio observație.
select pg_temp.f('1a', 'instagram', 'ig1', '2026-11-03', 100);
select pg_temp.f('1a', 'instagram', 'ig1', '2026-11-08', 120);
select pg_temp.f('1a', 'instagram', 'ig1', '2026-11-12', 130);
select pg_temp.f('1a', 'instagram', 'ig1', '2026-11-20', 150);
select pg_temp.f('1a', 'instagram', 'ig2', '2026-11-04', 1000);
select pg_temp.f('1a', 'instagram', 'ig2', '2026-11-18', 1020);
-- Facebook, un cont: în săptămâna 3 rândul există, dar fără numărul de urmăritori.
select pg_temp.f('1a', 'facebook', 'fb1', '2026-11-02', 5000);
select pg_temp.f('1a', 'facebook', 'fb1', '2026-11-15', 5005);
select pg_temp.f('1a', 'facebook', 'fb1', '2026-11-17', null);
-- TikTok: niciun număr de urmăritori în perioadă. În afara perioadei și la alt client: nu intră.
select pg_temp.f('1a', 'tiktok', 'tt1', '2026-11-10', null);
select pg_temp.f('1a', 'instagram', 'ig1', '2026-10-20', 9000);
select pg_temp.f('2a', 'instagram', 'ig-t2', '2026-11-03', 70000);

-- Postări. Fiecare are ultima observație la cel puțin 7 zile de la publicare, în afara celor spuse altfel.
-- Luni 2 nov., 09:30 ora României: două observații, contează ultima (10).
select pg_temp.p('1a', 'm1', '2026-11-02 07:30+00', '2026-11-05', 1);
select pg_temp.p('1a', 'm1', '2026-11-02 07:30+00', '2026-11-10', 10);
-- Luni 9 nov., 10:59 (același interval) și 11:00 (intervalul următor, o singură postare).
select pg_temp.p('1a', 'm2', '2026-11-09 08:59+00', '2026-11-20', 20);
select pg_temp.p('1a', 'm3', '2026-11-09 09:00+00', '2026-11-20', 7);
-- Duminică 1 nov., 20:00 și duminică 8 nov., 22:59: ultimul interval.
select pg_temp.p('1a', 'd1', '2026-11-01 18:00+00', '2026-11-20', 6);
select pg_temp.p('1a', 'd2', '2026-11-08 20:59+00', '2026-11-20', 4);
-- 2 nov. 22:30 UTC = marți 3 nov., 00:30 ora României: în afara intervalelor.
select pg_temp.p('1a', 'n1', '2026-11-02 22:30+00', '2026-11-20', 30);
-- Ora de vară: 1 sept., 05:30 UTC = marți, 08:30 ora României (cu UTC+2 ar fi 07:30, în afara intervalelor).
select pg_temp.p('1a', 'v1', '2026-09-01 05:30+00', '2026-09-20', 40);
select pg_temp.p('1a', 'v2', '2026-09-08 05:10+00', '2026-09-20', 60);
-- Nu intră: postare prea nouă (3 zile), postare fără interacțiuni primite, postare dinaintea ferestrei de 90 de zile.
select pg_temp.p('1a', 'x1', '2026-11-18 09:00+00', '2026-11-21', 500);
select pg_temp.p('1a', 'x2', '2026-11-10 10:00+00', '2026-11-20', null);
select pg_temp.p('1a', 'x3', '2026-08-24 20:59+00', '2026-09-20', 900);
-- Prima clipă a ferestrei: 25 aug., 00:00 ora României = 24 aug., 21:00 UTC (marți, în afara intervalelor).
select pg_temp.p('1a', 'x4', '2026-08-24 21:00+00', '2026-09-20', 8);
-- Altă platformă a aceluiași brand și alt client, în aceeași celulă de luni dimineață.
select pg_temp.p('1a', 'fb-m', '2026-11-09 07:00+00', '2026-11-20', 100, 'facebook');
select pg_temp.p('2a', 't2-m', '2026-11-09 07:00+00', '2026-11-20', 7000);

-- F0. Funcțiile pure ---------------------------------------------------------------------------------------------------
select results_eq(
  $$ select metrics.publish_weekday(t)::int, metrics.publish_slot(t)::int from unnest(array[
       '2026-11-02 06:00+00', '2026-11-02 05:59+00', '2026-11-02 08:59+00', '2026-11-02 09:00+00', '2026-11-02 20:59+00', '2026-11-02 21:00+00',
       '2026-11-08 22:30+00', '2026-09-01 05:00+00', '2026-09-01 04:59+00']::timestamptz[]) with ordinality as x (t, n) order by n $$,
  $$ values (1, 0), (1, null), (1, 0), (1, 1), (1, 4), (1, null), (1, null), (2, 0), (2, null) $$,
  'F0: ziua și intervalul în ora României; marginile 08:00, 11:00, 23:00; duminică seara târziu e deja luni; ora de vară');
select is(metrics.publish_slot(null), null, 'F0: fără dată, fără interval');
select is(metrics.publish_weekday(null), null, 'F0: fără dată, fără zi');

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');

-- K1. Cardul „Interacțiuni pe postare” --------------------------------------------------------------------------------------
create temporary table k on commit drop as
  select public.brand_social('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-08', 'instagram') as j;
grant select on k to public;
select is((select round((j #>> '{interactions_per_post,value}')::numeric, 2) from k), round((10 + 4 + 30) / 3.0, 2),
  'K1: suma interacțiunilor / numărul postărilor, la ultima observație a fiecărei postări');
select is((select (j #>> '{interactions_per_post,posts}')::int from k), 3, 'K1: trei postări intră în medie');
select is((select (j #>> '{interactions_per_post,comparison_value}')::numeric from k), 6::numeric, 'K1: perioada de comparație, aceeași regulă');
select is((select round((j #>> '{interactions_per_post,change}')::numeric, 2) from k), round(100 * ((44 / 3.0) - 6) / 6, 2), 'K1: variația relativă, în procente');
select is((select j #>> '{interactions_per_post,status}' from k), 'ok', 'K1: starea');
select is((select (j #>> '{interactions_per_post,maturity_days}')::int from k), 7, 'K1: pragul de maturizare vine în răspuns');
select is((select jsonb_array_length(j -> 'kpis') from k), 5, 'K1: lista de carduri existentă rămâne cu cinci intrări');
select results_eq($$ select x ->> 'key' from k, jsonb_array_elements(j -> 'kpis') with ordinality as t (x, n) order by n $$,
  $$ values ('posts'), ('followers'), ('net_growth'), ('interactions'), ('reach') $$, 'K1: cheile și ordinea cardurilor existente nu se schimbă');

create temporary table k2 on commit drop as
  select public.brand_social('20000000-0000-0000-0000-000000000011', '2026-11-09', '2026-11-15', 'instagram') as j;
grant select on k2 to public;
select is((select (j #>> '{interactions_per_post,value}')::numeric from k2), 13.5, 'K1: postarea fără interacțiuni primite nu intră nici la numitor');
select is((select (j #>> '{interactions_per_post,posts}')::int from k2), 2, 'K1: două postări în medie');
select is((select (x ->> 'value')::numeric from k2, jsonb_array_elements(j -> 'kpis') x where x ->> 'key' = 'posts'), 3::numeric, 'K1: cardul „Postări” le numără pe toate trei');

create temporary table k3 on commit drop as
  select public.brand_social('20000000-0000-0000-0000-000000000011', '2026-11-16', '2026-11-22', 'instagram') as j;
grant select on k3 to public;
select is((select j #> '{interactions_per_post,value}' from k3), 'null'::jsonb, 'K1: doar o postare prea nouă: fără valoare, nu zero');
select is((select j #>> '{interactions_per_post,status}' from k3), 'unavailable', 'K1: starea „indisponibil”');
select is((select (j #>> '{interactions_per_post,posts}')::int from k3), 0, 'K1: nicio postare în medie');
select is((select j #> '{interactions_per_post,change}' from k3), 'null'::jsonb, 'K1: fără valoare, fără variație');
select is((select round((public.brand_social('20000000-0000-0000-0000-000000000011', '2026-11-09', '2026-11-15') #>> '{interactions_per_post,value}')::numeric, 2)), round(127 / 3.0, 2),
  'K1: fără filtru, toate platformele brandului (nu și postarea altui client)');

-- U1. Urmăritorii pe săptămâni --------------------------------------------------------------------------------------------
create temporary table u on commit drop as
  select public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') as r;
grant select on u to public;
select is((select (r ->> 'connected')::boolean from u), true, 'U1: social media e colectat');
select results_eq(
  $$ select (w ->> 'week_start')::date, (w ->> 'week_end')::date from u, jsonb_array_elements(r -> 'weeks') with ordinality as t (w, n) order by n $$,
  $$ values ('2026-11-02'::date, '2026-11-08'::date), ('2026-11-09', '2026-11-15'), ('2026-11-16', '2026-11-22') $$, 'U1: trei săptămâni');
select results_eq(
  $$ select s ->> 'platform', (s ->> 'accounts')::int, (s ->> 'latest')::bigint, s -> 'values' from u, jsonb_array_elements(r -> 'series') with ordinality as t (s, n) order by n $$,
  $$ values ('facebook', 1, 5005::bigint, '[5000, 5005, null]'::jsonb), ('instagram', 2, 1170, '[1120, null, 1170]') $$,
  'U1: ultima observație a fiecărui cont, însumată; săptămâna cu un cont lipsă e null; ordinea după ultima valoare');
select is((select (r ->> 'data_as_of')::date from u), '2026-11-20'::date, 'U1: ultima zi cu urmăritori din perioadă');
select is_empty($$ select 1 from u, jsonb_array_elements(r -> 'series') s where s ->> 'platform' = 'tiktok' $$, 'U1: platforma fără niciun număr de urmăritori nu are serie');
select results_eq(
  $$ select s ->> 'platform', s -> 'values' from jsonb_array_elements(public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-18') -> 'series') s order by 1 $$,
  $$ values ('facebook', '[null, 5005, null]'::jsonb), ('instagram', '[1120, null, null]') $$,
  'U1: săptămânile tăiate la perioadă numără doar observațiile din perioadă');
select results_eq(
  $$ select s ->> 'platform' from jsonb_array_elements(public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 'facebook') -> 'series') s $$,
  $$ values ('facebook') $$, 'U1: filtrul de platformă');
select is((select public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-12-01', '2026-12-07')),
  '{"connected": true, "weeks": [{"week_start": "2026-12-01", "week_end": "2026-12-06"}, {"week_start": "2026-12-07", "week_end": "2026-12-07"}], "series": [], "data_as_of": null}'::jsonb,
  'U1: perioadă fără observații: săptămânile vin, seriile nu');
select throws_ok($$ select public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-22', '2026-11-02') $$, '22023', null, 'U1: perioada inversată e refuzată');
select throws_ok($$ select public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 'Insta gram') $$, '22023', null, 'U1: platforma invalidă e refuzată');

-- M1. Momentele de publicare -----------------------------------------------------------------------------------------------
create temporary table m on commit drop as
  select public.brand_social_timing('20000000-0000-0000-0000-000000000011', 'instagram', '2026-11-22') as r;
grant select on m to public;
select is((select r -> 'window' from m), '{"start": "2026-08-25", "end": "2026-11-22"}'::jsonb, 'M1: fereastra de 90 de zile încheiată la data cerută');
select is((select (r ->> 'min_posts')::int from m), 2, 'M1: pragul de postări pe celulă vine în răspuns');
select results_eq(
  $$ select (c ->> 'weekday')::int, (c ->> 'slot')::int, (c ->> 'posts')::int, (c ->> 'interactions_per_post')::numeric
     from m, jsonb_array_elements(r -> 'cells') with ordinality as t (c, n) order by n $$,
  $$ values (1, 0, 2, 15::numeric), (1, 1, 1, null), (2, 0, 2, 50), (7, 4, 2, 5) $$,
  'M1: media pe celulă; o singură postare nu are medie; ora de vară; ultima observație a postării');
select is((select (r ->> 'posts')::int from m), 9, 'M1: postările luate în calcul (mature, cu interacțiuni, din fereastră)');
select is((select (r ->> 'outside_posts')::int from m), 2, 'M1: două postări publicate noaptea nu au celulă');
select is((select round((c ->> 'interactions_per_post')::numeric, 2) from jsonb_array_elements(public.brand_social_timing('20000000-0000-0000-0000-000000000011', null, '2026-11-22') -> 'cells') c
           where (c ->> 'weekday')::int = 1 and (c ->> 'slot')::int = 0), round((10 + 20 + 100) / 3.0, 2),
  'M1: fără filtru, toate platformele brandului (nu și postarea altui client)');
select is((select jsonb_array_length(public.brand_social_timing('20000000-0000-0000-0000-000000000011', 'instagram', '2026-08-30') -> 'cells')), 0,
  'M1: fereastră fără postări mature: nicio celulă');
select is((select public.brand_social_timing('20000000-0000-0000-0000-000000000011', 'instagram') -> 'window' ->> 'end'), ((now() at time zone 'Europe/Bucharest')::date)::text,
  'M1: fără dată, fereastra se încheie azi, în ora României');
select throws_ok($$ select public.brand_social_timing('20000000-0000-0000-0000-000000000011', 'Insta gram') $$, '22023', null, 'M1: platforma invalidă e refuzată');

-- S1. Accesul ------------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.brand_social_followers('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: urmăritorii, alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_social_followers('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: urmăritorii, brandul altui client e refuzat');
select throws_ok($$ select public.brand_social_timing('20000000-0000-0000-0000-000000000012') $$, '42501', null, 'S1: momentele, alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_social_timing('20000000-0000-0000-0000-000000000021') $$, '42501', null, 'S1: momentele, brandul altui client e refuzat');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is((select public.brand_social_followers('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22')), '{"connected": false}'::jsonb, 'S1: urmăritorii, brand fără colectare');
select is((select public.brand_social_timing('20000000-0000-0000-0000-000000000012')), '{"connected": false}'::jsonb, 'S1: momentele, brand fără colectare');
select throws_ok($$ select public.brand_social_timing('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'S1: account-ul cu acces doar la 1B nu vede 1A');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: urmăritorii, clientul fără acces la brand e refuzat');
select throws_ok($$ select public.brand_social_timing('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'S1: momentele, clientul fără acces la brand e refuzat');
select throws_ok($$ select public.brand_social('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: funcția înlocuită refuză în continuare clientul fără acces');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: adminul altui client nu vede brandul 1A');
select results_eq(
  $$ select s ->> 'platform', s -> 'values' from jsonb_array_elements(public.brand_social_followers('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-08') -> 'series') s $$,
  $$ values ('instagram', '[70000]'::jsonb) $$, 'S1: adminul T2 vede doar urmăritorii brandului lui');
select is((select (public.brand_social('20000000-0000-0000-0000-000000000021', '2026-11-09', '2026-11-15') #>> '{interactions_per_post,value}')::numeric), 7000::numeric,
  'S1: adminul T2 vede doar postările brandului lui');
reset role;

select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_social_followers('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: anon nu poate executa urmăritorii');
select throws_ok($$ select public.brand_social_timing('20000000-0000-0000-0000-000000000011') $$, '42501', null, 'S1: anon nu poate executa momentele');
select throws_ok($$ select public.brand_social('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: anon nu poate executa funcția înlocuită');
reset role;

select is((select bool_or(p.prosecdef) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('brand_social', 'brand_social_followers', 'brand_social_timing')), false, 'S1: toate trei sunt SECURITY INVOKER');
select is(has_function_privilege('anon', 'public.brand_social(uuid, date, date, text, text)', 'execute'), false, 'S1: anon nu are drept de execuție pe funcția înlocuită');
select is(has_function_privilege('anon', 'public.brand_social_followers(uuid, date, date, text)', 'execute'), false, 'S1: anon nu are drept de execuție pe urmăritori');
select is(has_function_privilege('anon', 'public.brand_social_timing(uuid, text, date)', 'execute'), false, 'S1: anon nu are drept de execuție pe momente');

select * from finish();
rollback;
