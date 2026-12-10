-- Decizia BZ: de unde vine o schimbare (`brand_metric_change_driver`) și alerta la scăderi bruște
-- (`metric_drop_candidates`, tipul `metric_drop` din `ops_notifications`). Date SINTETICE, doar aici.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · 1B = …0012 · T2 = 1000…0002 · brand 2A = 2000…0021
-- admin T1 = 3000…01 · strategist T1 (acces 1A) = …02 · account T1 (acces 1B) = …03 · client T1 (acces 1A) = …04
-- client fără acces = …05 · admin T2 = …11
begin;
-- „Azi” al testului e ziua din Europe/Bucharest, ca al funcțiilor (regula 9).
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Lunea săptămânii de acum p_back săptămâni: w(1) = ultima săptămână încheiată, w(2) = cea de dinainte.
create function pg_temp.w(p_back integer default 1) returns date language sql as $$
  select date_trunc('week', (now() at time zone 'Europe/Bucharest')::date::timestamp)::date - 7 * p_back
$$;
-- p_days zile de sesiuni pe un canal, din lunea dată.
create function pg_temp.week(p_brand uuid, p_monday date, p_channel text, p_sessions numeric, p_days integer default 7) returns void language sql as $$
  insert into public.web_daily (tenant_id, brand_id, date, channel_group, source_medium, landing_page, landing_page_md5, sessions, engaged_sessions,
                                source_id, collected_at, payload_hash, source_timezone, schema_version)
  select b.tenant_id, b.id, p_monday + g, p_channel, p_channel || ' / test', '/', md5('/'), p_sessions, p_sessions / 2,
         (select c.id from public.source_connections c where c.tenant_id = b.tenant_id and c.brand_id = b.id and c.provider = 'ga4'),
         now(), repeat('a', 64), 'Europe/Bucharest', 'test'
  from public.brands b cross join generate_series(0, p_days - 1) g where b.id = p_brand
$$;
create function pg_temp.driver(p_brand uuid, p_key text, p_start date, p_end date, p_cmp_start date, p_cmp_end date) returns jsonb language sql as $$
  select public.brand_metric_change_driver(p_brand, p_key, p_start, p_end, p_cmp_start, p_cmp_end) -> 'driver'
$$;
-- Candidații unui brand și ai unei metrici, din răspunsul alertelor.
create function pg_temp.cand(p_brand uuid, p_key text default 'ga4_sessions', p_threshold numeric default 30, p_week date default null, p_min_base numeric default 100)
returns jsonb language sql as $$
  select coalesce(jsonb_agg(c), '[]'::jsonb)
  from jsonb_array_elements(public.metric_drop_candidates(p_threshold, p_week, p_min_base) -> 'candidates') c
  where c ->> 'brand_id' = p_brand::text and c ->> 'metric_key' = p_key
$$;

-- 1A: 917 → 294 sesiuni (−67,9 %). Paid Search 700 → 70; Organic Search 140 → 154 (crește); Direct 70 → 70; Display 7 → nimic.
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(2), 'Paid Search', 100);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(2), 'Organic Search', 20);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(2), 'Direct', 10);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(2), 'Display', 1);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(1), 'Paid Search', 10);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(1), 'Organic Search', 22);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(1), 'Direct', 10);
-- 2A (alt client): 7.000 → 700, totul pe Email.
select pg_temp.week('20000000-0000-0000-0000-000000000021', pg_temp.w(2), 'Email', 1000);
select pg_temp.week('20000000-0000-0000-0000-000000000021', pg_temp.w(1), 'Email', 100);

-- ===== D. De unde vine schimbarea =====================================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', pg_temp.w(1), pg_temp.w(1) + 6, pg_temp.w(2), pg_temp.w(2) + 6),
  jsonb_build_object('dimension', 'channel', 'label', 'Paid Search', 'value', 70, 'comparison_value', 700, 'absolute_change', -630, 'relative_change', -90),
  'D1: la o scădere, canalul care a pierdut cel mai mult, cu valorile lui din cele două perioade');
select is(public.brand_metric_change_driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', pg_temp.w(1), pg_temp.w(1) + 6, pg_temp.w(2), pg_temp.w(2) + 6) - 'driver',
  jsonb_build_object('metric_key', 'ga4_sessions', 'period', jsonb_build_object('start', pg_temp.w(1), 'end', pg_temp.w(1) + 6),
                     'comparison_period', jsonb_build_object('start', pg_temp.w(2), 'end', pg_temp.w(2) + 6)),
  'D1: răspunsul poartă metrica și cele două perioade primite');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', pg_temp.w(2), pg_temp.w(2) + 6, pg_temp.w(1), pg_temp.w(1) + 6),
  jsonb_build_object('dimension', 'channel', 'label', 'Paid Search', 'value', 700, 'comparison_value', 70, 'absolute_change', 630, 'relative_change', 900),
  'D2: la o creștere, canalul care a câștigat cel mai mult');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'ga4_engaged_sessions', pg_temp.w(1), pg_temp.w(1) + 6, pg_temp.w(2), pg_temp.w(2) + 6) ->> 'label',
  'Paid Search', 'D2: aceeași defalcare pentru sesiunile cu interacțiune');
-- Doar Display, o zi față de aceeași zi: 1 → nimic. Canalul dispărut înseamnă zero raportat, într-o perioadă care are date.
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', pg_temp.w(1), pg_temp.w(1) + 6, pg_temp.w(2), pg_temp.w(2) + 6) is not null
          and (select sum(sessions) from public.web_daily where brand_id = '20000000-0000-0000-0000-000000000011' and channel_group = 'Display' and date >= pg_temp.w(1)) is null,
  true, 'D3: un canal fără rânduri în perioada curentă nu împiedică răspunsul');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', pg_temp.w(60), pg_temp.w(60) + 6, pg_temp.w(2), pg_temp.w(2) + 6),
  'null'::jsonb, 'D3: o perioadă fără niciun rând nu are total, deci nici răspuns (null, nu zero)');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', pg_temp.w(2), pg_temp.w(2) + 6, pg_temp.w(2), pg_temp.w(2) + 6),
  'null'::jsonb, 'D3: fără schimbare nu există canal de arătat');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'gsc_clicks', pg_temp.w(1), pg_temp.w(1) + 6, pg_temp.w(2), pg_temp.w(2) + 6),
  'null'::jsonb, 'D4: o metrică fără defalcare întoarce null, nu o eroare');
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000011', 'nu_exista', '2026-11-01', '2026-11-07', '2026-10-25', '2026-10-31') $$,
  '22023', null, 'D4: metrică necunoscută');
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', '2026-11-07', '2026-11-01', '2026-10-25', '2026-10-31') $$,
  '22023', null, 'D4: perioadă inversată');
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', '2026-11-01', '2026-11-07', null, '2026-10-31') $$,
  '22023', null, 'D4: perioadă de comparație lipsă');
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000012', 'ga4_sessions', '2026-11-01', '2026-11-07', '2026-10-25', '2026-10-31') $$,
  '42501', null, 'D5: strategistul fără acces la brandul 1B e refuzat');
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000021', 'ga4_sessions', '2026-11-01', '2026-11-07', '2026-10-25', '2026-10-31') $$,
  '42501', null, 'D5: brandul altui client e refuzat');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', pg_temp.w(1), pg_temp.w(1) + 6, pg_temp.w(2), pg_temp.w(2) + 6) ->> 'label',
  'Paid Search', 'D5: clientul cu acces la brand primește același răspuns');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', '2026-11-01', '2026-11-07', '2026-10-25', '2026-10-31') $$,
  '42501', null, 'D5: clientul fără acces e refuzat');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', '2026-11-01', '2026-11-07', '2026-10-25', '2026-10-31') $$,
  '42501', null, 'D5: adminul altui client e refuzat');
select is(pg_temp.driver('20000000-0000-0000-0000-000000000021', 'ga4_sessions', pg_temp.w(1), pg_temp.w(1) + 6, pg_temp.w(2), pg_temp.w(2) + 6),
  jsonb_build_object('dimension', 'channel', 'label', 'Email', 'value', 700, 'comparison_value', 7000, 'absolute_change', -6300, 'relative_change', -90),
  'D6: fiecare client își vede doar canalele lui');
reset role;
select tests.authenticate_as_anon();
select throws_ok($$ select public.brand_metric_change_driver('20000000-0000-0000-0000-000000000011', 'ga4_sessions', '2026-11-01', '2026-11-07', '2026-10-25', '2026-10-31') $$,
  '42501', null, 'D5: fără sesiune, refuz');
reset role;

-- ===== S. Ecranele primesc aceleași valori ca înainte ================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is((select jsonb_build_object('value', m -> 'value', 'comparison_value', m -> 'comparison_value', 'status', m -> 'status')
           from jsonb_array_elements(public.brand_metrics('20000000-0000-0000-0000-000000000011', array['ga4_sessions'], pg_temp.w(1), pg_temp.w(1) + 6) -> 'data') m),
  jsonb_build_object('value', 294, 'comparison_value', 917, 'status', 'ok'),
  'S1: brand_metrics trece prin același miez: valoarea, comparația și statusul săptămânii');
select throws_ok($$ select private.compute_metric_snapshot('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'nu_exista', '2026-11-01', '2026-11-07', 'custom', '{}') $$,
  '22023', null, 'S1: metrica necunoscută rămâne refuzată cu 22023');
select throws_ok($$ select public.metric_drop_candidates() $$, '42501', null, 'A1: un utilizator nu poate cere candidații alertelor');
reset role;

-- ===== A. Scăderile bruște ===========================================================================================================

select tests.authenticate_as_service_role();
select is((pg_temp.cand('20000000-0000-0000-0000-000000000011') -> 0) - 'relative_change',
  jsonb_build_object(
    'tenant_id', '10000000-0000-0000-0000-000000000001', 'brand_id', '20000000-0000-0000-0000-000000000011',
    'brand_name', (select name from public.brands where id = '20000000-0000-0000-0000-000000000011'),
    'metric_key', 'ga4_sessions', 'metric_name', (select name_ro from public.metric_definitions_current where metric_key = 'ga4_sessions'),
    'source', 'ga4', 'unit', 'count', 'value', 294, 'comparison_value', 917,
    'period', jsonb_build_object('start', pg_temp.w(1), 'end', pg_temp.w(1) + 6),
    'comparison_period', jsonb_build_object('start', pg_temp.w(2), 'end', pg_temp.w(2) + 6),
    'driver', jsonb_build_object('dimension', 'channel', 'label', 'Paid Search', 'value', 70, 'comparison_value', 700, 'absolute_change', -630, 'relative_change', -90)),
  'A2: scăderea săptămânii, cu brandul, clientul, valorile, perioadele și canalul');
select is(round((pg_temp.cand('20000000-0000-0000-0000-000000000011') -> 0 ->> 'relative_change')::numeric, 2), -67.94, 'A2: variația e cea calculată de registru');
select is(jsonb_array_length(pg_temp.cand('20000000-0000-0000-0000-000000000011')), 1, 'A2: o singură intrare per brand și metrică');
select is(pg_temp.cand('20000000-0000-0000-0000-000000000021') -> 0 ->> 'tenant_id', '10000000-0000-0000-0000-000000000002',
  'A2: fiecare candidat poartă clientul brandului său');
select is(pg_temp.cand('20000000-0000-0000-0000-000000000021') -> 0 -> 'driver' ->> 'label', 'Email', 'A2: canalul e al brandului, nu al altui client');
select is(public.metric_drop_candidates() - 'candidates',
  jsonb_build_object('threshold_percent', 30, 'min_base', 100, 'period', jsonb_build_object('start', pg_temp.w(1), 'end', pg_temp.w(1) + 6)),
  'A2: implicit: pragul de 30 %, baza minimă 100 și ultima săptămână încheiată');
select is(pg_temp.cand('20000000-0000-0000-0000-000000000011', 'ga4_sessions', 67), pg_temp.cand('20000000-0000-0000-0000-000000000011'), 'A3: sub scăderea reală, pragul o prinde');
select is(pg_temp.cand('20000000-0000-0000-0000-000000000011', 'ga4_sessions', 68), '[]'::jsonb, 'A3: peste scăderea reală, pragul n-o mai prinde');
select is(pg_temp.cand('20000000-0000-0000-0000-000000000011', 'ga4_sessions', 30, null, 918), '[]'::jsonb, 'A4: sub baza minimă a săptămânii de referință nu e semnal');
select is(jsonb_array_length(pg_temp.cand('20000000-0000-0000-0000-000000000011', 'ga4_sessions', 30, null, 917)), 1, 'A4: baza minimă e inclusivă');
select is(pg_temp.cand('20000000-0000-0000-0000-000000000011', 'ga4_sessions', 30, pg_temp.w(2)), '[]'::jsonb, 'A5: o săptămână fără date în cea de dinainte nu produce alertă');
select throws_ok($$ select public.metric_drop_candidates(30, pg_temp.w(1) + 1) $$, '22023', null, 'A6: săptămâna cerută trebuie să înceapă luni');
select throws_ok($$ select public.metric_drop_candidates(30, pg_temp.w(0)) $$, '22023', null, 'A6: săptămâna în curs e refuzată');
select throws_ok($$ select public.metric_drop_candidates(0) $$, '22023', null, 'A6: prag zero refuzat');
select throws_ok($$ select public.metric_drop_candidates(101) $$, '22023', null, 'A6: prag peste 100 refuzat');
select throws_ok($$ select public.metric_drop_candidates(30, null, -1) $$, '22023', null, 'A6: bază minimă negativă refuzată');
reset role;

-- O zi lipsă în săptămâna curentă (date parțiale): fără alertă, oricât de mare ar părea scăderea.
delete from public.web_daily where brand_id = '20000000-0000-0000-0000-000000000011' and date = pg_temp.w(1) + 6;
select tests.authenticate_as_service_role();
select is(pg_temp.cand('20000000-0000-0000-0000-000000000011'), '[]'::jsonb, 'A7: săptămâna curentă incompletă nu produce alertă');
reset role;
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(1) + 6, 'Paid Search', 10, 1);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(1) + 6, 'Organic Search', 22, 1);
select pg_temp.week('20000000-0000-0000-0000-000000000011', pg_temp.w(1) + 6, 'Direct', 10, 1);
-- O zi lipsă în săptămâna de referință: comparația e parțială, deci tot fără alertă.
delete from public.web_daily where brand_id = '20000000-0000-0000-0000-000000000011' and date = pg_temp.w(2) + 3;
select tests.authenticate_as_service_role();
select is(pg_temp.cand('20000000-0000-0000-0000-000000000011'), '[]'::jsonb, 'A7: săptămâna de referință incompletă nu produce alertă');
select is(jsonb_array_length(pg_temp.cand('20000000-0000-0000-0000-000000000021')), 1, 'A7: brandurile cu date complete rămân');
reset role;

-- Un brand arhivat nu primește alerte.
update public.brands set status = 'archived' where id = '20000000-0000-0000-0000-000000000021';
select tests.authenticate_as_service_role();
select is(pg_temp.cand('20000000-0000-0000-0000-000000000021'), '[]'::jsonb, 'A8: brandul arhivat e sărit');
reset role;

-- ===== N. Coada: tipul metric_drop ===================================================================================================

insert into public.ops_notifications (tenant_id, brand_id, kind, source, metric_key, period_start, subject, body) values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'metric_drop', 'ga4', 'ga4_sessions', pg_temp.w(1), 's', 'b');
select throws_ok(
  $$ insert into public.ops_notifications (tenant_id, brand_id, kind, source, metric_key, period_start, subject, body)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'metric_drop', 'ga4', 'ga4_sessions', pg_temp.w(1), 's2', 'b2') $$,
  '23505', null, 'N1: o singură alertă per brand, metrică și săptămână');
select lives_ok(
  $$ insert into public.ops_notifications (tenant_id, brand_id, kind, source, metric_key, period_start, subject, body)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'metric_drop', 'gsc', 'gsc_clicks', pg_temp.w(1), 's', 'b'),
            ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'metric_drop', 'ga4', 'ga4_sessions', pg_temp.w(2), 's', 'b'),
            ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'metric_drop', 'ga4', 'ga4_sessions', pg_temp.w(1), 's', 'b') $$,
  'N1: altă metrică, altă săptămână sau alt brand sunt alerte separate');
select throws_ok(
  $$ insert into public.ops_notifications (tenant_id, brand_id, kind, source, metric_key, period_start, subject, body)
     values ('10000000-0000-0000-0000-000000000001', null, 'metric_drop', 'ga4', 'ga4_sessions', pg_temp.w(3), 's', 'b') $$,
  '23514', null, 'N2: alerta de scădere cere brand');
select throws_ok(
  $$ insert into public.ops_notifications (tenant_id, brand_id, kind, source, subject, body)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'metric_drop', 'ga4', 's', 'b') $$,
  '23514', null, 'N2: alerta de scădere cere metrică și săptămână');
select throws_ok(
  $$ insert into public.ops_notifications (tenant_id, brand_id, kind, source, subject, body)
     values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'refresh_failed', 'ga4', 's', 'b') $$,
  '23514', null, 'N2: alerta de refresh cere în continuare rularea');
select throws_ok(
  $$ insert into public.ops_notifications (tenant_id, brand_id, kind, source, metric_key, period_start, subject, body)
     values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', 'metric_drop', 'ga4', 'ga4_sessions', pg_temp.w(4), 's', 'b') $$,
  '23503', null, 'N2: brandul trebuie să fie al clientului (FK compus)');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.ops_notifications where kind = 'metric_drop'), 4, 'N3: agency_admin vede alertele de scădere ale clientului său');
select throws_ok($$ update public.ops_notifications set status = 'sent', sent_at = now() where kind = 'metric_drop' $$, '42501', null, 'N3: coada nu se modifică de utilizatori');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is_empty($$ select 1 from public.ops_notifications $$, 'N3: strategistul nu vede coada');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is_empty($$ select 1 from public.ops_notifications $$, 'N3: clientul nu vede coada');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is_empty($$ select 1 from public.ops_notifications $$, 'N3: adminul altui client nu vede coada');
reset role;

select * from finish();
rollback;
