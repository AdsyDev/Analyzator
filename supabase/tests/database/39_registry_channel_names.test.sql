-- Etapa 2 din planul machetei (decizia AL): textele pe care le vede utilizatorul nu numesc instrumentele de colectare.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · strategist T1 (acces 1A) = 3000…0002 · client T1 (acces 1A) = 3000…0004
-- Datele sunt SINTETICE și există doar aici.
begin;
-- „Azi” al testului e ziua din Europe/Bucharest, ca al funcțiilor (regula 9). Cu sesiunea în UTC, `current_date` rămânea
-- cu o zi în urmă între miezul nopții din România și cel UTC, iar versiunea de set era respinsă ca fiind în trecut.
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.names_tool(p_text text) returns boolean language sql immutable as $$
  select p_text ~* '(seomonitor|search console|gsc|ga4|google analytics|clarity|planable|airbyte|transparency)'
$$;

-- N1. Registrul: nicio definiție curentă nu numește un instrument ----------------------------------------------------------------
select is_empty(
  $$ select metric_key from public.metric_definitions_current
     where pg_temp.names_tool(concat_ws(' ', name_ro, tech_label, help_ro, formula_ro, aggregation_label, lifecycle_note)) $$,
  'N1: numele, eticheta tehnică, explicația, formula și nota definițiilor curente nu conțin numele unui instrument');
select is_empty($$ select metric_key from public.metric_definitions_current where help_ro is null $$,
  'N1: fiecare definiție curentă are explicația pe scurt');
select is_empty(
  $$ select metric_key from public.metric_definitions_current
     where concat_ws(' ', name_ro, tech_label, help_ro, formula_ro, lifecycle_note) like '%—%' $$,
  'N1: textele definițiilor curente nu folosesc linia lungă');
select results_eq(
  $$ select name_ro, tech_label from public.metric_definitions_current where metric_key in ('gsc_clicks', 'gsc_ctr', 'ga4_key_events', 'clarity_rage_click_sessions', 'ai_sov') order by metric_key $$,
  $$ values ('Share of voice în AI', 'AI SoV în setul urmărit'), ('Sesiuni cu clickuri repetate', 'Rage clicks'), ('Evenimente cheie', 'Key events'),
            ('Clickuri', 'Clicks'), ('Rata de click', 'CTR') $$,
  'N1: numele în română și eticheta tehnică, pe câteva definiții');

-- N2. Versiunea nouă schimbă doar textele; regula de calcul e cea dinainte ------------------------------------------------------
-- `version > 1`: metricile intrate în registru după această migrație (de ex. `ga4_engagement_rate`, decizia AN) nu sunt versiuni noi.
-- Versiunile se aleg după data acestei migrații (`valid_from = 2026-12-03`), nu după „versiunea curentă”: de la decizia BK
-- metricile Google au o versiune mai nouă, care schimbă doar toleranța (verificată în 06_metric_registry).
select is((select count(*)::int from public.metric_definitions where valid_from = '2026-12-03' and version > 1), 41, 'N2: 41 de versiuni noi, câte una per metrică');
select is_empty(
  $$ select n.metric_key
     from public.metric_definitions n
     join public.metric_definitions o on o.metric_key = n.metric_key and o.version = n.version - 1
     where n.valid_from = '2026-12-03' and n.version > 1
       and (to_jsonb(n) - array['version', 'name_ro', 'tech_label', 'help_ro', 'formula_ro', 'lifecycle_note', 'valid_from', 'created_at'])
        <> (to_jsonb(o) - array['version', 'name_ro', 'tech_label', 'help_ro', 'formula_ro', 'lifecycle_note', 'valid_from', 'created_at']) $$,
  'N2: unitatea, sursa, agregarea, direcția, pragul și toleranța sunt cele din versiunea anterioară');
select is((select count(*)::int from public.metric_definitions n
           join public.metric_definitions o on o.metric_key = n.metric_key and o.version = n.version - 1
           where n.valid_from = '2026-12-03' and n.version > 1), 41,
  'N2: versiunea anterioară a fiecărei metrici rămâne în registru');
select is((select name_ro from public.metric_definitions where metric_key = 'gsc_clicks' and version = 2), 'Clicks (Search Console)',
  'N2: istoricul nu se rescrie (versiunea 2 își păstrează numele)');
select throws_ok(
  $$ update public.metric_definitions set name_ro = 'Altceva' where metric_key = 'gsc_clicks' and version = 2 $$,
  null, null, 'N2: versiunile vechi rămân imuabile');

-- Același rezultat cu definiția veche și cu cea nouă, pe aceleași observații.
create function pg_temp.value_with(p_key text, p_version integer) returns jsonb language sql as $$
  select (metrics.compute(jsonb_build_object(
    'definition', (select to_jsonb(d) from public.metric_definitions d where d.metric_key = p_key and d.version = p_version),
    'brand_id', '20000000-0000-0000-0000-000000000011', 'as_of_date', '2026-10-20',
    'period', '{"start": "2026-10-07", "end": "2026-10-08", "kind": "custom"}'::jsonb,
    'connection', '{"connected": true, "query_ok": true}'::jsonb,
    'current', jsonb_build_object('confirmed_days', 2, 'data_as_of', '2026-10-08', 'observations',
      '[{"date": "2026-10-07", "value": 100, "numerator": 5, "denominator": 100}, {"date": "2026-10-08", "value": 150, "numerator": 9, "denominator": 200}]'::jsonb)
  )) -> 'metric') - 'evidence_query'::text
$$;
select is(pg_temp.value_with('gsc_clicks', 3), pg_temp.value_with('gsc_clicks', 2), 'N2: gsc_clicks dă același rezultat cu versiunea 2 și cu versiunea 3');
select is(pg_temp.value_with('gsc_ctr', 3), pg_temp.value_with('gsc_ctr', 2), 'N2: gsc_ctr dă același rezultat cu versiunea 2 și cu versiunea 3');
select is((pg_temp.value_with('gsc_clicks', 3) ->> 'value')::numeric, 250::numeric, 'N2: suma zilelor, ca înainte');

-- N3. Clientul citește registrul curent, cu textele noi ------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.metric_definitions_current), 42, 'N3: clientul vede cele 42 de definiții curente (cele 41, plus rata de implicare din decizia AN)');
select is((select help_ro from public.metric_definitions_current where metric_key = 'ga4_sessions'), 'Vizitele pe site în perioada aleasă.',
  'N3: clientul primește explicația pe scurt');
select throws_ok(
  $$ insert into public.metric_definitions (metric_key, version, name_ro, formula_ro, unit, primary_source, aggregation, freshness_grace_days, valid_from, doc_ref)
     values ('gsc_clicks', 99, 'x', 'x', 'count', 'gsc', 'sum', 1, current_date, 'x') $$,
  '42501', null, 'N3: clientul nu poate scrie în registru (permisiunile nu s-au schimbat)');
reset role;

-- N4. Matricea de Competiție, văzută de client: titluri, canale, etichete, definiții și motive fără instrumente ---------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select lives_ok($$ select * from public.create_competitor_set_version('20000000-0000-0000-0000-000000000011', current_date, 'AL',
    '[{"name":"Competitor 1","domain":"competitor1.test"}]') $$, 'N4: set de competitori');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
create temporary table comp on commit drop as
  select public.brand_competition('20000000-0000-0000-0000-000000000011', current_date - 19, current_date) as r;
select is((select (r ->> 'has_set')::boolean from comp), true, 'N4: clientul primește matricea');
-- Doar textele afișate (titlu, canal, etichetă, definiție, motiv): cheile rândurilor (`seomonitor_keywords_top10`) sunt identificatori.
select is_empty(
  $$ select t #>> '{}' from comp, jsonb_path_query(r, '$.** ? (@.type() == "object").keyvalue() ? (@.key == "title" || @.key == "source" || @.key == "label" || @.key == "definition" || @.key == "reason").value') t
     where pg_temp.names_tool(t #>> '{}') $$,
  'N4: niciun text din matrice nu numește un instrument');
select cmp_ok((select count(*)::int from comp, jsonb_path_query(r, '$.** ? (@.type() == "object").keyvalue() ? (@.key == "title" || @.key == "source" || @.key == "label" || @.key == "definition" || @.key == "reason").value') t), '>', 30,
  'N4: verificarea de mai sus chiar citește textele matricei');
select results_eq(
  $$ select g ->> 'dimension', g ->> 'title', g ->> 'source' from comp, jsonb_array_elements(r -> 'groups') g order by 1 $$,
  $$ values ('ads', 'Reclame Google', 'Biblioteca publică de reclame Google (România)'), ('ai', 'Vizibilitate în AI', 'Răspunsuri AI'),
            ('listening', 'Social listening', 'Mențiuni'), ('seo', 'Căutări și SEO', 'Poziții în căutări'),
            ('social', 'Social media', 'Profiluri publice') $$,
  'N4: grupurile poartă numele din meniu și canalul, nu sursa');
select results_eq(
  $$ select x ->> 'key', x ->> 'label' from comp, jsonb_array_elements(r -> 'groups') g, jsonb_array_elements(g -> 'rows') x
     where x ->> 'key' in ('ai_mention_rate', 'ai_recommendation_rate', 'seomonitor_keywords_top10', 'seomonitor_visibility_latest', 'mentions_sov') order by 1 $$,
  $$ values ('ai_mention_rate', 'Mention rate'), ('ai_recommendation_rate', 'Recommendation rate'), ('mentions_sov', 'Share of voice (mențiuni)'),
            ('seomonitor_keywords_top10', 'Cuvinte în Top 10 (desktop)'), ('seomonitor_visibility_latest', 'Vizibilitate (desktop)') $$,
  'N4: etichetele rândurilor, cu termenii din pachet');
reset role;

select * from finish();
rollback;
