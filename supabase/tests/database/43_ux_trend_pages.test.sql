-- Etapa 3, felia 4 (decizia AP): evoluția semnelor de frustrare pe săptămâni și paginile cu semne de frustrare.
-- T1 = 1000…0001 · brand 1A = 2000…0011 (comportament pe site = 5000…0031) · brand 1B = 2000…0012 (fără colectare)
-- T2 = 1000…0002 · brand 2A = 2000…0021 (comportament pe site = 5000…0032)
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.c(p_tenant text, p_brand text, p_src text, p_date date, p_dim text, p_value text, p_sessions bigint, p_dead numeric, p_rage numeric, p_scroll numeric, p_window smallint default 1)
returns void language sql as $$
  insert into public.clarity_daily (tenant_id, brand_id, date, dimension, dimension_value, sessions, dead_click_count, rage_click_count, scroll_depth,
                                    source_id, collected_at, payload_hash, window_days, schema_version)
  values (p_tenant::uuid, p_brand::uuid, p_date, p_dim, p_value, p_sessions, p_dead, p_rage, p_scroll, p_src::uuid, now(), repeat('a', 64), p_window, 't')
$$;
create function pg_temp.a(p_date date, p_dim text, p_value text, p_sessions bigint, p_dead numeric, p_rage numeric, p_scroll numeric, p_window smallint default 1)
returns void language sql as $$
  select pg_temp.c('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000031',
                   p_date, p_dim, p_value, p_sessions, p_dead, p_rage, p_scroll, p_window)
$$;

-- Zile fixe: luni 2 noiembrie 2026 – duminică 22 noiembrie 2026.
-- Tot site-ul. Săptămâna 1: marți 10 % clickuri fără efect, miercuri 40 %: media ponderilor zilnice ar da 25 %, totalurile dau 15 %.
-- Miercuri sursa nu a confirmat clickurile repetate (NULL): ziua nu intră nici la numitorul lor.
select pg_temp.a('2026-11-03', 'all', 'all', 1000, 100, 20, 50);
select pg_temp.a('2026-11-04', 'all', 'all', 200, 80, null, 50);
-- Săptămâna 2 (9-15 nov.): nicio zi colectată.
-- Săptămâna 3: o zi cu zero semne (zero măsurat), un agregat de recuperare pe 2 zile (nu e o zi reală) și o zi fără numărul de sesiuni.
select pg_temp.a('2026-11-17', 'all', 'all', 500, 0, 0, 50);
select pg_temp.a('2026-11-18', 'all', 'all', 9999, 9999, 9999, 50, 2::smallint);
select pg_temp.a('2026-11-19', 'all', 'all', null, 5, 5, null);
-- În afara perioadei.
select pg_temp.a('2026-10-20', 'all', 'all', 7000, 7000, 7000, 50);

-- Pagini.
-- /a: 60 + 40 sesiuni; clickuri fără efect 12 + 8 = 20 %; clickuri repetate 3 din cele 60 confirmate = 5 %; derulare (40×60 + 60×40) / 100 = 48.
select pg_temp.a('2026-11-03', 'page', 'https://brand.test/a', 60, 12, 3, 40);
select pg_temp.a('2026-11-04', 'page', 'https://brand.test/a', 40, 8, null, 60);
select pg_temp.a('2026-11-05', 'page', 'https://brand.test/a', 5000, 5000, 5000, 99, 3::smallint);
-- /b: 300 sesiuni, 5 % și 10 %, derulare neprimită.
select pg_temp.a('2026-11-03', 'page', 'https://brand.test/b', 300, 15, 30, null);
-- /c: 49 de sesiuni, sub prag, deși toate au clickuri fără efect.
select pg_temp.a('2026-11-03', 'page', 'https://brand.test/c', 49, 49, 0, 10);
-- /d: exact la prag; clickurile fără efect neconfirmate (NULL): pagina rămâne în listă, la urmă.
select pg_temp.a('2026-11-04', 'page', 'https://brand.test/d', 50, null, 1, 30);
-- /e: zero semne, zero derulare: zero măsurat.
select pg_temp.a('2026-11-17', 'page', 'https://brand.test/e', 80, 0, 0, 0);
-- Nu sunt pagini: URL lipsă, zero sesiuni, sesiuni neprimite.
select pg_temp.a('2026-11-03', 'page', '(unknown)', 5000, 2500, 2500, 50);
select pg_temp.a('2026-11-03', 'page', 'https://brand.test/zero', 0, 0, 0, null);
select pg_temp.a('2026-11-03', 'page', 'https://brand.test/null', null, 4, 4, null);
-- Altă dimensiune și altă perioadă.
select pg_temp.a('2026-11-03', 'device', 'mobile', 900, 900, 900, 50);
select pg_temp.a('2026-10-20', 'page', 'https://brand.test/a', 9000, 9000, 9000, 50);
-- Alt client, aceleași zile.
select pg_temp.c('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000032', '2026-11-03', 'all', 'all', 4000, 4000, 4000, 50);
select pg_temp.c('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000032', '2026-11-03', 'page', 'https://alt.test/x', 4000, 4000, 4000, 50);

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');

-- T1. Evoluția pe săptămâni --------------------------------------------------------------------------------------------
create temporary table t on commit drop as
  select public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') as r;
grant select on t to public;
select is((select (r ->> 'connected')::boolean from t), true, 'T1: comportamentul pe site e colectat');
select is((select jsonb_array_length(r -> 'weeks') from t), 3, 'T1: trei săptămâni în perioadă');
select results_eq(
  $$ select (w ->> 'week_start')::date, (w ->> 'week_end')::date, (w ->> 'collected_days')::int, (w ->> 'sessions')::bigint,
            round((w ->> 'dead_click_pct')::numeric, 2), round((w ->> 'rage_click_pct')::numeric, 2)
     from t, jsonb_array_elements(r -> 'weeks') w order by 1 $$,
  $$ values ('2026-11-02'::date, '2026-11-08'::date, 2, 1200::bigint, 15.00, 2.00),
            ('2026-11-09', '2026-11-15', 0, null, null, null),
            ('2026-11-16', '2026-11-22', 1, 500, 0.00, 0.00) $$,
  'T1: ponderea din totaluri; ziua fără valoare confirmată nu intră la numitor; săptămâna necolectată e null; zero măsurat e 0');
select is((select jsonb_typeof(r -> 'weeks' -> 1 -> 'dead_click_pct') from t), 'null', 'T1: săptămâna fără colectare are null, nu 0');
select is((select jsonb_typeof(r -> 'weeks' -> 2 -> 'dead_click_pct') from t), 'number', 'T1: săptămâna cu zero semne are 0, nu null');
select results_eq(
  $$ select (w ->> 'week_start')::date, (w ->> 'week_end')::date
     from jsonb_array_elements(public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-18') -> 'weeks') w order by 1 $$,
  $$ values ('2026-11-04'::date, '2026-11-08'::date), ('2026-11-09', '2026-11-15'), ('2026-11-16', '2026-11-18') $$,
  'T1: prima și ultima săptămână sunt tăiate la capetele perioadei');
select is((select round((public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-18') -> 'weeks' -> 0 ->> 'dead_click_pct')::numeric, 2)), 40.00,
  'T1: săptămâna tăiată numără doar zilele din perioadă');
select is((select public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-18') -> 'weeks' -> 0 -> 'rage_click_pct'), 'null'::jsonb,
  'T1: fără nicio zi cu valoare confirmată, ponderea e null');
select throws_ok($$ select public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2026-11-22', '2026-11-02') $$, '22023', null, 'T1: perioada inversată e refuzată');
select throws_ok($$ select public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2025-01-01', '2026-11-02') $$, '22023', null, 'T1: perioada peste 400 de zile e refuzată');
select throws_ok($$ select public.brand_ux_trend('20000000-0000-0000-0000-000000000011', null, '2026-11-02') $$, '22023', null, 'T1: perioada fără început e refuzată');

-- P1. Paginile ---------------------------------------------------------------------------------------------------------
create temporary table p on commit drop as
  select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') as r;
grant select on p to public;
select is((select (r ->> 'connected')::boolean from p), true, 'P1: comportamentul pe site e colectat');
select is((select (r ->> 'min_sessions')::int from p), 50, 'P1: pragul implicit e 50 de sesiuni');
select is((select (r ->> 'total_pages')::int from p), 5, 'P1: cinci pagini cu sesiuni; URL-ul lipsă, pagina cu zero sesiuni și cea fără sesiuni nu se numără');
select is((select (r ->> 'eligible_pages')::int from p), 4, 'P1: patru pagini peste prag');
select is((select (r ->> 'data_as_of')::date from p), '2026-11-17'::date, 'P1: ultima zi cu pagini din perioadă');
select results_eq(
  $$ select x.ord::int, x.pg ->> 'url', (x.pg ->> 'sessions')::bigint, round((x.pg ->> 'dead_click_pct')::numeric, 2),
            round((x.pg ->> 'rage_click_pct')::numeric, 2), round((x.pg ->> 'scroll_depth')::numeric, 2)
     from p, jsonb_array_elements(r -> 'pages') with ordinality as x (pg, ord) order by 1 $$,
  $$ values (1, 'https://brand.test/a', 100::bigint, 20.00, 5.00, 48.00),
            (2, 'https://brand.test/b', 300, 5.00, 10.00, null),
            (3, 'https://brand.test/e', 80, 0.00, 0.00, 0.00),
            (4, 'https://brand.test/d', 50, null, 2.00, 30.00) $$,
  'P1: ponderi din totaluri, derulare ponderată cu sesiunile, ordine după clickurile fără efect, pagina fără valoare la urmă');
select is((select jsonb_typeof(r -> 'pages' -> 2 -> 'scroll_depth') from p), 'number', 'P1: derularea zero măsurată e 0, nu null');
select is((select jsonb_typeof(r -> 'pages' -> 1 -> 'scroll_depth') from p), 'null', 'P1: derularea neprimită e null, nu 0');
select is_empty(
  $$ select 1 from p, jsonb_array_elements(r -> 'pages') pg where pg ->> 'url' in ('(unknown)', 'https://alt.test/x', 'https://brand.test/c') $$,
  'P1: URL-ul lipsă, pagina altui client și pagina sub prag nu apar');

select results_eq(
  $$ select pg ->> 'url' from jsonb_array_elements(public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 50, 2) -> 'pages') with ordinality as x (pg, ord) order by ord $$,
  $$ values ('https://brand.test/a'), ('https://brand.test/b') $$,
  'P1: limita taie lista după ordonare');
select is((select (public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 50, 2) ->> 'eligible_pages')::int), 4,
  'P1: numărul paginilor peste prag nu depinde de limită');
select is((select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 1) -> 'pages' -> 0 ->> 'url'), 'https://brand.test/c',
  'P1: cu pragul coborât, pagina cu 49 de sesiuni intră prima');
select is((select (public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 301) ->> 'eligible_pages')::int), 0,
  'P1: cu pragul peste toate paginile, lista e goală');
select is((select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 301) -> 'pages'), '[]'::jsonb, 'P1: lista goală e [], nu null');

-- Perioadă fără nicio pagină colectată.
select is((select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-09', '2026-11-15')),
  '{"connected": true, "min_sessions": 50, "total_pages": 0, "eligible_pages": 0, "pages": [], "data_as_of": null}'::jsonb,
  'P1: perioada fără pagini colectate: zero pagini, fără dată');

select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-22', '2026-11-02') $$, '22023', null, 'P1: perioada inversată e refuzată');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 0) $$, '22023', null, 'P1: pragul zero e refuzat');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 50, 0) $$, '22023', null, 'P1: limita zero e refuzată');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 50, 201) $$, '22023', null, 'P1: limita peste 200 e refuzată');

-- S1. Accesul ------------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.brand_ux_trend('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: evoluția, alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_ux_trend('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: evoluția, brandul altui client e refuzat');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: paginile, alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: paginile, brandul altui client e refuzat');
reset role;

-- Brand fără colectare: răspuns „neconectat”, nu listă goală.
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is((select public.brand_ux_trend('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22')), '{"connected": false}'::jsonb, 'S1: evoluția, brand fără colectare');
select is((select public.brand_ux_pages('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22')), '{"connected": false}'::jsonb, 'S1: paginile, brand fără colectare');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: account-ul cu acces doar la 1B nu vede 1A');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: evoluția, clientul fără acces la brand e refuzat');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: paginile, clientul fără acces la brand e refuzat');
reset role;

-- Adminul altui client: își vede doar brandul lui, cu datele lui.
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: adminul altui client nu vede brandul 1A');
select results_eq(
  $$ select pg ->> 'url', (pg ->> 'sessions')::bigint from jsonb_array_elements(public.brand_ux_pages('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') -> 'pages') pg $$,
  $$ values ('https://alt.test/x', 4000::bigint) $$,
  'S1: adminul T2 vede doar paginile brandului lui');
select is((select (public.brand_ux_trend('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') -> 'weeks' -> 0 ->> 'sessions')::bigint), 4000::bigint,
  'S1: adminul T2 vede doar sesiunile brandului lui');
reset role;

select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_ux_trend('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: anon nu poate executa evoluția');
select throws_ok($$ select public.brand_ux_pages('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: anon nu poate executa paginile');
reset role;

select is((select bool_or(p.prosecdef) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('brand_ux_trend', 'brand_ux_pages')), false, 'S1: ambele funcții sunt SECURITY INVOKER');
select is(has_function_privilege('anon', 'public.brand_ux_trend(uuid, date, date)', 'execute'), false, 'S1: anon nu are drept de execuție pe evoluție');
select is(has_function_privilege('anon', 'public.brand_ux_pages(uuid, date, date, integer, integer)', 'execute'), false, 'S1: anon nu are drept de execuție pe pagini');

select * from finish();
rollback;
