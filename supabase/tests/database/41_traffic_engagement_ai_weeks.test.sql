-- Etapa 3, felia 2 (decizia AN): rata de implicare în registru și vizitele din asistenții AI pe săptămâni.
-- T1 = 1000…0001 · brand 1A = 2000…0011 (ga4 = 5000…0011) · brand 1B = 2000…0012 (ga4 = 5000…0012)
-- client T1 (acces 1A) = 3000…0004 · account T1 (acces 1B) = 3000…0003 · client fără acces = 3000…0005
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.w(p_brand text, p_src text, p_date date, p_channel text, p_source text, p_sessions bigint, p_engaged bigint)
returns void language sql as $$
  insert into public.web_daily (tenant_id, brand_id, date, channel_group, source_medium, landing_page, landing_page_md5, sessions, engaged_sessions, key_events, source_id, collected_at, payload_hash, source_timezone, schema_version, window_days)
  values ('10000000-0000-0000-0000-000000000001', p_brand::uuid, p_date, p_channel, p_source, '/', md5('/'), p_sessions, p_engaged, null,
          p_src::uuid, now(), repeat('a', 64), 'Europe/Bucharest', 't', 1)
$$;
-- Zile fixe: luni 2 noiembrie 2026 – duminică 22 noiembrie 2026.
-- Săptămâna 1: trafic și vizite din AI. Ziua de marți are rata 10 %, cea de miercuri 90 %: media ratelor ar da 50 %.
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-03', 'Organic Search', 'google / organic', 900, 90);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-04', 'Organic Search', 'google / organic', 80, 72);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-03', 'Referral', 'chatgpt.com / referral', 12, 9);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-04', 'Referral', 'chat.openai.com / referral', 8, 5);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-04', 'Referral', 'perplexity.ai / referral', 5, 4);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-04', 'Referral', 'claude.ai / referral', 2, 1);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-04', 'Referral', 'gemini.google.com / referral', 1, 1);
-- Săptămâna 2 (9-15 nov.): nicio zi colectată.
-- Săptămâna 3: trafic colectat, fără nicio vizită din AI în afară de una din Perplexity.
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-17', 'Direct', '(direct) / (none)', 40, 10);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-11-18', 'Referral', 'perplexity.ai / referral', 3, 3);
-- Alt brand al aceluiași client și o zi din afara perioadei.
select pg_temp.w('20000000-0000-0000-0000-000000000012', '50000000-0000-0000-0000-000000000012', '2026-11-04', 'Referral', 'chatgpt.com / referral', 700, 700);
select pg_temp.w('20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000011', '2026-10-20', 'Referral', 'chatgpt.com / referral', 500, 500);

-- R1. Registrul ---------------------------------------------------------------------------------------------------
select results_eq(
  $$ select version, name_ro, tech_label, unit::text, primary_source::text, aggregation::text, multiplier::numeric, direction::text, lifecycle::text
     from public.metric_definitions_current where metric_key = 'ga4_engagement_rate' $$,
  $$ values (2, 'Rata de implicare', 'Engagement rate', 'percent', 'ga4', 'ratio', 100::numeric, 'higher_is_better', 'active') $$,
  'R1: rata de implicare e în registru, ca raport din totaluri (versiunea 2 schimbă doar toleranța, decizia BK)');
select is((select count(*)::int from public.metric_definitions where metric_key like 'ga4\_%' and version = 1 and valid_from = '2026-12-03'), 1,
  'R1: singura metrică nouă a migrației');
select is_empty(
  $$ select metric_key from public.metric_definitions_current where metric_key = 'ga4_engagement_rate'
     and concat_ws(' ', name_ro, tech_label, help_ro, formula_ro) ~* '(ga4|google analytics|—)' $$,
  'R1: textele definiției nu numesc instrumentul și nu folosesc linia lungă');

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');

-- R2. Valoarea cardului: din totaluri, nu media ratelor zilnice -----------------------------------------------------------
create temporary table m on commit drop as
  select public.brand_metrics('20000000-0000-0000-0000-000000000011', array['ga4_engagement_rate', 'ga4_sessions', 'ga4_engaged_sessions'], '2026-11-03', '2026-11-04') -> 'data' as d;
grant select on m to public;
select is((select d -> 0 ->> 'metric_key' from m), 'ga4_engagement_rate', 'R2: metrica cerută vine în răspuns');
select is((select round((d -> 0 ->> 'value')::numeric, 2) from m), round(100.0 * 182 / 1008, 2), 'R2: 100 × 182 / 1008 din totaluri (media ratelor zilnice ar fi alta)');
select is((select (d -> 0 ->> 'numerator')::numeric from m), (select (d -> 2 ->> 'value')::numeric from m), 'R2: numărătorul este cardul „Sesiuni cu implicare”');
select is((select (d -> 0 ->> 'denominator')::numeric from m), (select (d -> 1 ->> 'value')::numeric from m), 'R2: numitorul este cardul „Sesiuni”');
select is((select d -> 0 ->> 'unit' from m), 'percent', 'R2: unitatea e procentul');
select results_eq(
  $$ select (p ->> 'date')::date, round((p ->> 'value')::numeric, 2)
     from jsonb_array_elements(public.brand_metric_trends('20000000-0000-0000-0000-000000000011', array['ga4_engagement_rate'], '2026-11-03', '2026-11-04') -> 0 -> 'points') p order by 1 $$,
  $$ values ('2026-11-03'::date, round(100.0 * 99 / 912, 2)), ('2026-11-04', round(100.0 * 83 / 96, 2)) $$,
  'R2: seria zilnică e rata fiecărei zile, tot din totalurile zilei');
select is(
  public.brand_metrics('20000000-0000-0000-0000-000000000011', array['ga4_engagement_rate'], '2026-11-10', '2026-11-12') -> 'data' -> 0 -> 'value', 'null'::jsonb,
  'R2: perioadă fără nicio zi colectată: fără valoare, nu 0 %');

-- A1. Vizitele din AI pe săptămâni ----------------------------------------------------------------------------------
create temporary table a on commit drop as
  select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 2) as r;
grant select on a to public;
select is((select (r ->> 'connected')::boolean from a), true, 'A1: traficul pe site e colectat');
select is((select r -> 'weeks' from a),
  '[{"week_start": "2026-11-02", "week_end": "2026-11-08", "collected_days": 2},
    {"week_start": "2026-11-09", "week_end": "2026-11-15", "collected_days": 0},
    {"week_start": "2026-11-16", "week_end": "2026-11-22", "collected_days": 2}]'::jsonb,
  'A1: trei săptămâni, cu zilele colectate ale fiecăreia');
select is((select r -> 'series' from a),
  '[{"domain": "chatgpt.com", "sessions": 20, "values": [20, null, 0]},
    {"domain": "perplexity.ai", "sessions": 8, "values": [5, null, 3]}]'::jsonb,
  'A1: primele două surse; cele două domenii ChatGPT sunt aceeași sursă; săptămâna necolectată e null, cea fără vizite din AI e 0');
select is((select r -> 'other' from a), '{"domains": 2, "sessions": 3, "values": [3, null, 0]}'::jsonb, 'A1: restul surselor, adunate de server');
select is((select r ->> 'rules_version' from a), metrics.ai_referral_rules() ->> 'version', 'A1: versiunea regulilor de clasificare');
select is(
  (select sum((s ->> 'sessions')::numeric) + (r -> 'other' ->> 'sessions')::numeric from a, jsonb_array_elements(r -> 'series') s group by r),
  (select sum((x ->> 'sessions')::numeric) from jsonb_array_elements(public.brand_ai_referrals('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') -> 'sources') x),
  'A1: totalul pe săptămâni este totalul tabelului „Surse AI” pe aceeași perioadă');

select is(public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') -> 'other', 'null'::jsonb, 'A2: implicit patru surse; fără rest, `other` e null');
select is(jsonb_array_length(public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') -> 'series'), 4, 'A2: patru surse distincte în perioadă');
select is(
  public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-04', '2026-11-17') -> 'weeks',
  '[{"week_start": "2026-11-04", "week_end": "2026-11-08", "collected_days": 1},
    {"week_start": "2026-11-09", "week_end": "2026-11-15", "collected_days": 0},
    {"week_start": "2026-11-16", "week_end": "2026-11-17", "collected_days": 1}]'::jsonb,
  'A2: săptămânile sunt tăiate la capetele perioadei');
select is(public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-16', '2026-11-17') -> 'series', '[]'::jsonb,
  'A2: trafic colectat, nicio vizită din AI: listă goală de surse');
select throws_ok($$ select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-22', '2026-11-02') $$, '22023', null, 'A2: perioada inversată e refuzată');
select throws_ok($$ select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 0) $$, '22023', null, 'A2: zero surse e refuzat');
select throws_ok($$ select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22', 9) $$, '22023', null, 'A2: peste opt surse e refuzat');

-- S1. Acces --------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: alt brand al aceluiași client e refuzat');
select throws_ok($$ select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000021', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: brandul altui client e refuzat');
select is((select (r -> 'series' -> 0 ->> 'sessions')::numeric from a), 20::numeric, 'S1: sesiunile brandului 1B (700) și cele din afara perioadei (500) nu intră');
select is_empty(
  $$ select 1 from public.web_metric_observations where metric_key = 'ga4_engagement_rate' and brand_id <> '20000000-0000-0000-0000-000000000011' $$,
  'S1: clientul vede observațiile ratei doar pentru brandul lui (RLS prin view-ul INVOKER)');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is((public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000012', '2026-11-02', '2026-11-08') -> 'series' -> 0 ->> 'sessions')::numeric, 700::numeric,
  'S1: brandul 1B își vede doar sesiunile lui');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: clientul fără acces la brand e refuzat');
reset role;

set local role anon;
select throws_ok($$ select public.brand_ai_referral_weeks('20000000-0000-0000-0000-000000000011', '2026-11-02', '2026-11-22') $$, '42501', null, 'S1: anon nu poate executa funcția');
reset role;

select * from finish();
rollback;
