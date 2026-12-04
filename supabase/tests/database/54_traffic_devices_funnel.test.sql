-- Etapa 5, punctul 7 (decizia BD): traficul pe dispozitive și treptele „De la vizită la acțiune”.
-- T1 = 1000…0001 · brand 1A = 2000…0011 (ga4 = 5000…0011) · brand 1B = 2000…0012 (ga4 = 5000…0012) · T2 2A = 2000…0021 (ga4 = 5000…0021)
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005 · admin T2 = 3000…0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- O zi de trafic (web_daily), ca să existe „zile cu trafic colectat”.
create function pg_temp.t(p_tenant text, p_brand text, p_src text, p_date date, p_sessions bigint)
returns void language sql as $$
  insert into public.web_daily (tenant_id, brand_id, date, channel_group, source_medium, landing_page, landing_page_md5, sessions, engaged_sessions, key_events, source_id, collected_at, payload_hash, source_timezone, schema_version, window_days)
  values (p_tenant::uuid, p_brand::uuid, p_date, 'Direct', '(direct) / (none)', '/', md5('/'), p_sessions, null, null, p_src::uuid, now(), repeat('a', 64), 'Europe/Bucharest', 't', 1)
$$;
-- Un rând al raportului pe dispozitive.
create function pg_temp.d(p_tenant text, p_brand text, p_src text, p_date date, p_device text, p_sessions bigint, p_engaged bigint, p_rate numeric)
returns void language sql as $$
  insert into public.web_device_daily (tenant_id, brand_id, date, device_category, sessions, engaged_sessions, session_key_event_rate, source_id, collected_at, payload_hash, source_timezone, schema_version)
  values (p_tenant::uuid, p_brand::uuid, p_date, p_device, p_sessions, p_engaged, p_rate, p_src::uuid, now(), repeat('b', 64), 'Europe/Bucharest', 't')
$$;

-- Brandul 1A, 2–4 noiembrie 2026: trei zile cu trafic, toate cu defalcare. 1 noiembrie: trafic fără defalcare.
select pg_temp.t('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', d::date, 100)
from (values ('2026-11-01'), ('2026-11-02'), ('2026-11-03'), ('2026-11-04')) v (d);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-02', 'mobile', 60, 30, 0.1);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-02', 'desktop', 30, 21, 0.2);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-03', 'mobile', 40, 10, 0.05);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-03', 'tablet', 8, 4, 0);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-03', 'smart tv', 2, 0, 0);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-04', 'desktop', 60, 45, 1.0 / 3);
-- 10 noiembrie: rata lipsește (metrica nu a venit). 11 noiembrie: rata a venit rotunjită, produsul nu e un întreg.
select pg_temp.t('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', d::date, 100)
from (values ('2026-11-10'), ('2026-11-11')) v (d);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-10', 'mobile', 50, 20, null);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-11', 'mobile', 30, 12, 0.11);
-- Alt brand al aceluiași client și brandul altui client, în aceleași zile.
select pg_temp.t('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-000000000012', '2026-11-02', 900);
select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-000000000012', '2026-11-02', 'desktop', 900, 900, 1);
select pg_temp.t('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000021', '2026-11-02', 7000);
select pg_temp.d('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-000000000021', '2026-11-02', 'mobile', 7000, 7000, 1);

-- P1. Funcțiile pure ---------------------------------------------------------------------------------------------------
select results_eq(
  $$ select metrics.device_group(c) from unnest(array['mobile', 'Desktop', ' tablet ', 'smart tv', 'wearable', '', null]) with ordinality u (c, n) order by n $$,
  $$ values ('mobile'), ('desktop'), ('tablet'), ('other'), ('other'), (null), (null) $$,
  'P1: trei grupe cunoscute; orice altă categorie e „other”; lipsa rămâne lipsă');
select is(metrics.key_event_sessions(60, 0.1), 6::numeric, 'P1: 60 de sesiuni × 10 % = 6');
select is(metrics.key_event_sessions(60, 1.0 / 3), 20::numeric, 'P1: o rată periodică, dată cu toate zecimalele, dă întregul');
select is(metrics.key_event_sessions(40, 0), 0::numeric, 'P1: rata zero e zero real');
select is(metrics.key_event_sessions(0, 0), 0::numeric, 'P1: zero sesiuni, zero sesiuni cu eveniment cheie');
select is(metrics.key_event_sessions(30, 0.11), null, 'P1: produs care nu e întreg (3,3): rata a venit rotunjită, fără valoare');
select is(metrics.key_event_sessions(null, 0.1), null, 'P1: fără sesiuni, fără valoare');
select is(metrics.key_event_sessions(60, null), null, 'P1: fără rată, fără valoare (nu zero)');
select is(metrics.key_event_sessions(60, 1.2), null, 'P1: o rată peste 1 nu e o rată');
select is((select provolatile::text from pg_proc where oid = 'metrics.key_event_sessions(numeric, numeric)'::regprocedure), 'i', 'P1: funcție pură (IMMUTABLE)');
select is((select provolatile::text from pg_proc where oid = 'metrics.device_group(text)'::regprocedure), 'i', 'P1: funcție pură (IMMUTABLE)');

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');

-- P2. Dispozitivele și treptele, pe o perioadă acoperită complet -------------------------------------------------------
create temporary table r on commit drop as
  select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04') as j;
grant select on r to public;
select is((select (j ->> 'connected')::boolean from r), true, 'P2: traficul pe site e colectat');
select is((select (j ->> 'complete')::boolean from r), true, 'P2: fiecare zi cu trafic are și defalcarea pe dispozitive');
select is((select j -> 'coverage' from r), '{"traffic_days": 3, "missing_days": 0, "covered_from": "2026-11-02"}'::jsonb, 'P2: acoperirea perioadei');
select is((select (j ->> 'sessions')::numeric from r), 200::numeric, 'P2: totalul sesiunilor din raportul pe dispozitive');
select results_eq(
  $$ select x ->> 'device', (x ->> 'sessions')::numeric, round((x ->> 'share_pct')::numeric, 1) from r, jsonb_array_elements(j -> 'devices') with ordinality e (x, n) order by n $$,
  $$ values ('mobile', 100::numeric, 50.0), ('desktop', 90, 45.0), ('tablet', 8, 4.0), ('other', 2, 1.0) $$,
  'P2: dispozitivele în ordinea sesiunilor, cu ponderea din total; „smart tv” e la „other”');
select is((select sum((x ->> 'sessions')::numeric) from r, jsonb_array_elements(j -> 'devices') x), (select (j -> 'funnel' ->> 'sessions')::numeric from r),
  'P2: dispozitivele se adună la prima treaptă');
select is((select (j -> 'funnel') - 'engaged_pct' - 'key_event_pct' from r), '{"sessions": 200, "engaged_sessions": 110, "key_event_sessions": 34}'::jsonb,
  'P2: treptele: 200 de sesiuni, 110 cu implicare, 6 + 6 + 2 + 0 + 0 + 20 = 34 cu eveniment cheie');
select is((select round((j -> 'funnel' ->> 'engaged_pct')::numeric, 2) from r), 55.00, 'P2: 110 din 200');
select is((select round((j -> 'funnel' ->> 'key_event_pct')::numeric, 2) from r), 17.00, 'P2: 34 din 200, din toate sesiunile, nu din cele cu implicare');
select is((select j ->> 'data_as_of' from r), '2026-11-04', 'P2: ultima zi cu date din perioadă');
select is((select j -> 'device' from r), 'null'::jsonb, 'P2: fără filtru de dispozitiv');

-- P3. Filtrul de dispozitiv se aplică doar treptelor -----------------------------------------------------------------
create temporary table m on commit drop as
  select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04', 'mobile') as j;
grant select on m to public;
select is((select (j -> 'funnel') - 'engaged_pct' - 'key_event_pct' from m), '{"sessions": 100, "engaged_sessions": 40, "key_event_sessions": 8}'::jsonb, 'P3: treptele doar pe mobil');
select is((select j ->> 'device' from m), 'mobile', 'P3: răspunsul spune pe ce dispozitiv sunt treptele');
select is((select j -> 'devices' from m), (select j -> 'devices' from r), 'P3: împărțirea pe dispozitive rămâne întreagă');
select is(
  (public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-04', 'tablet') -> 'funnel'),
  '{"sessions": null, "engaged_sessions": null, "key_event_sessions": null, "engaged_pct": null, "key_event_pct": null}'::jsonb,
  'P3: niciun rând pe tabletă în perioadă: treptele sunt lipsă, nu zero');
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04', 'other') $$, '22023', null, 'P3: filtrul acceptă doar cele trei dispozitive ale paginii');
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04', 'Mobile') $$, '22023', null, 'P3: valoarea filtrului e exactă');

-- P4. Acoperire incompletă: niciun număr ----------------------------------------------------------------------------
create temporary table p on commit drop as
  select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-01', '2026-11-04') as j;
grant select on p to public;
select is((select (j ->> 'complete')::boolean from p), false, 'P4: 1 noiembrie are trafic, dar nu are defalcare');
select is((select j -> 'coverage' from p), '{"traffic_days": 4, "missing_days": 1, "covered_from": "2026-11-02"}'::jsonb, 'P4: câte zile lipsesc și de când există defalcarea');
select is((select jsonb_build_array(j -> 'sessions', j -> 'devices', j -> 'funnel', j -> 'data_as_of') from p), '[null, [], null, null]'::jsonb,
  'P4: fără numere pe o parte din perioadă');
select is(
  (public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-05', '2026-11-08') - 'coverage'),
  '{"connected": true, "complete": true, "device": null, "sessions": null, "devices": [], "data_as_of": null,
    "funnel": {"sessions": null, "engaged_sessions": null, "key_event_sessions": null, "engaged_pct": null, "key_event_pct": null}}'::jsonb,
  'P4: perioadă fără nicio zi de trafic: nimic lipsă din acoperire, dar nici valori (null, nu zero)');

-- P5. O rată lipsă sau rotunjită lasă treapta a treia fără valoare ---------------------------------------------------
select is(
  (public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-10', '2026-11-10') -> 'funnel') - 'engaged_pct',
  '{"sessions": 50, "engaged_sessions": 20, "key_event_sessions": null, "key_event_pct": null}'::jsonb,
  'P5: fără rată de la sursă: primele două trepte rămân, a treia e lipsă');
select is(
  (public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-11', '2026-11-11') -> 'funnel' -> 'key_event_sessions'), 'null'::jsonb,
  'P5: rată rotunjită: nu refacem un număr aproximativ');
select is(
  (public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-11') -> 'funnel') - 'engaged_pct' - 'key_event_pct',
  '{"sessions": 280, "engaged_sessions": 142, "key_event_sessions": null}'::jsonb,
  'P5: o singură zi fără valoare lasă toată treapta fără valoare (nu adunăm doar ce avem)');

select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-02') $$, '22023', null, 'P5: perioada inversată e refuzată');
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2025-01-01', '2026-11-02') $$, '22023', null, 'P5: perioada prea lungă e refuzată');

-- S1. Acces --------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-04') $$, '42501', null, 'S1: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-04') $$, '42501', null, 'S1: brandul altui client e refuzat');
select is((select count(distinct brand_id)::int from public.web_device_daily), 1, 'S1: clientul citește din tabelă doar rândurile brandului lui (RLS)');
select throws_ok(
  $$ insert into public.web_device_daily (tenant_id, brand_id, date, device_category, sessions, source_id, collected_at, payload_hash, source_timezone, schema_version)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-11-20', 'mobile', 1, '50000000-0000-0000-0000-000000000011', now(), repeat('c', 64), 'Europe/Bucharest', 't') $$,
  '42501', null, 'S1: clientul nu poate scrie în tabelă');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok(
  $$ insert into public.web_device_daily (tenant_id, brand_id, date, device_category, sessions, source_id, collected_at, payload_hash, source_timezone, schema_version)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '2026-11-20', 'mobile', 1, '50000000-0000-0000-0000-000000000011', now(), repeat('c', 64), 'Europe/Bucharest', 't') $$,
  '42501', null, 'S1: nici administratorul agenției nu scrie din aplicație (scrie doar workerul)');
select throws_ok($$ update public.web_device_daily set sessions = 0 $$, '42501', null, 'S1: nimeni nu modifică din aplicație');
select throws_ok($$ delete from public.web_device_daily $$, '42501', null, 'S1: nimeni nu șterge din aplicație');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is((public.brand_traffic_devices('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-04') ->> 'sessions')::numeric, 900::numeric, 'S1: brandul 1B își vede doar sesiunile lui');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((public.brand_traffic_devices('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-04') ->> 'sessions')::numeric, 7000::numeric, 'S1: celălalt client își vede doar brandul lui');
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04') $$, '42501', null, 'S1: administratorul altui client e refuzat');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04') $$, '42501', null, 'S1: clientul fără acces la brand e refuzat');
reset role;

set local role anon;
select throws_ok($$ select public.brand_traffic_devices('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-04') $$, '42501', null, 'S1: anon nu poate executa funcția');
select throws_ok($$ select 1 from public.web_device_daily $$, '42501', null, 'S1: anon nu citește tabela');
reset role;

-- S2. Constrângeri, politici și regimul funcției ---------------------------------------------------------------------------
select throws_ok(
  $$ select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-20', 'Mobile', 1, 1, 0) $$,
  '23514', null, 'S2: categoria se păstrează cu litere mici');
select throws_ok(
  $$ select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-20', 'mobile', 1, 1, 1.5) $$,
  '23514', null, 'S2: rata e între 0 și 1');
select throws_ok(
  $$ select pg_temp.d('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-02', 'mobile', 1, 1, 0) $$,
  '23505', null, 'S2: un singur rând pe zi și dispozitiv');
select throws_ok(
  $$ select pg_temp.d('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-20', 'mobile', 1, 1, 0) $$,
  '23503', null, 'S2: brandul trebuie să fie al clientului de pe rând (FK compus)');
select results_eq(
  $$ select cmd::text from pg_policies where schemaname = 'public' and tablename = 'web_device_daily' order by 1 $$,
  $$ values ('DELETE'), ('INSERT'), ('SELECT'), ('UPDATE') $$,
  'S2: politici explicite pe cele patru comenzi');
select is((select relrowsecurity from pg_class where oid = 'public.web_device_daily'::regclass), true, 'S2: RLS activ');
select is((select prosecdef from pg_proc where oid = 'public.brand_traffic_devices(uuid, date, date, text)'::regprocedure), false, 'S2: funcția e SECURITY INVOKER');
select is((select provolatile::text from pg_proc where oid = 'public.brand_traffic_devices(uuid, date, date, text)'::regprocedure), 's', 'S2: funcția e STABLE');

select * from finish();
rollback;
