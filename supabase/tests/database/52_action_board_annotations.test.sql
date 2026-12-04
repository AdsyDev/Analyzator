-- Etapa 5, punctul 3 (decizia BB): tabla de acțiuni, prioritatea unei acțiuni și adnotările de pe grafice.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · brand 1B = 2000…0012 · T2 = 1000…0002 · brand 2A = 2000…0021
-- admin T1 = 3000…0001 · strategist T1 (acces 1A) = …0002 · account T1 (acces 1B) = …0003
-- client T1 (acces 1A) = …0004 · client fără acces = …0005 · admin T2 = …0011
-- Datele sunt SINTETICE și există doar aici.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.insight_id(p_title text) returns uuid language sql security definer as $$ select id from public.insights where title = p_title $$;
create function pg_temp.action_id(p_title text) returns uuid language sql security definer as $$ select id from public.actions where title = p_title $$;
create function pg_temp.move(p_title text, p_to text, p_implemented date default null, p_reason text default null, p_result text default null) returns void language sql as $$
  insert into public.action_transitions (action_id, to_status, implemented_at, reason, result_note) values (pg_temp.action_id(p_title), p_to, p_implemented, p_reason, p_result)
$$;
create function pg_temp.board(p_brand uuid default '20000000-0000-0000-0000-000000000011', p_days int default 90) returns jsonb language sql as $$
  select public.brand_action_board(p_brand, p_days)
$$;
create function pg_temp.titles(p_state text, p_days int default 90) returns text[] language sql as $$
  select coalesce(array_agg(x ->> 'title' order by o), '{}') from jsonb_array_elements(pg_temp.board(p_days => p_days) -> 'actions') with ordinality as t (x, o) where x ->> 'state' = p_state
$$;
create function pg_temp.notes(p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$ select public.brand_annotations(p_brand) $$;
create function pg_temp.today() returns date language sql as $$ select (now() at time zone 'Europe/Bucharest')::date $$;

-- B0. Fără acțiuni: tablă goală, numărători zero adevărate ---------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is(pg_temp.board() - 'as_of' - 'window', '{"can_edit": true, "limit": 100, "counts": {"open": 0, "in_progress": 0, "closed": 0, "cancelled": 0}, "actions": []}'::jsonb, 'B0: nicio acțiune');
select is(pg_temp.board() -> 'window', jsonb_build_object('days', 90, 'from', pg_temp.today() - 89, 'to', pg_temp.today()), 'B0: fereastra de 90 de zile, cu azi');

-- B1. Stările, ordinea și câmpurile ------------------------------------------------------------------------------------------------
insert into public.insights (tenant_id, brand_id, author_id, title, period_start, period_end, summary, interpretation, limits)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000002', 'BB publicată', current_date - 30, current_date - 1, 'C', 'I', 'L'),
       ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '30000000-0000-0000-0000-000000000002', 'BB ciornă', current_date - 30, current_date - 1, 'C', 'I', 'L');
insert into public.evidence_links (tenant_id, brand_id, insight_id, kind, metric_key)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.insight_id('BB publicată'), 'metric', 'gsc_clicks');
insert into public.actions (tenant_id, brand_id, insight_id, title, responsible_user_id, due_date, priority, effort, tracked_metric_key)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.insight_id(v.insight), v.title, '30000000-0000-0000-0000-000000000002', v.due, v.priority, v.effort, v.metric
from (values ('BB publicată', 'BB propusă', pg_temp.today() + 20, 1::smallint, '2 zile', 'gsc_clicks'),
             ('BB publicată', 'BB agreată întârziată', pg_temp.today() - 2, 3::smallint, null, null),
             ('BB publicată', 'BB în lucru', pg_temp.today() + 5, 2::smallint, null, null),
             ('BB publicată', 'BB fără termen', null::date, null::smallint, null, null),
             ('BB publicată', 'BB finalizată', pg_temp.today() - 1, null::smallint, null, null),
             ('BB publicată', 'BB măsurată', pg_temp.today() - 9, null::smallint, null, null),
             ('BB publicată', 'BB finalizată demult', pg_temp.today() - 200, null::smallint, null, null),
             ('BB publicată', 'BB anulată', pg_temp.today() + 1, null::smallint, null, null),
             ('BB ciornă', 'BB pe ciornă', pg_temp.today() + 1, null::smallint, null, null)) v (insight, title, due, priority, effort, metric);
select pg_temp.move(t, 'agreed') from unnest(array['BB agreată întârziată', 'BB în lucru', 'BB fără termen', 'BB finalizată', 'BB măsurată', 'BB finalizată demult']) t;
select pg_temp.move(t, 'in_progress') from unnest(array['BB în lucru', 'BB finalizată', 'BB măsurată', 'BB finalizată demult']) t;
select pg_temp.move('BB finalizată', 'done', pg_temp.today() - 1);
select pg_temp.move('BB măsurată', 'done', pg_temp.today() - 8);
select pg_temp.move('BB măsurată', 'measured', null, null, 'Clickurile au crescut; a rulat și o campanie.');
select pg_temp.move('BB finalizată demult', 'done', pg_temp.today() - 120);
select pg_temp.move('BB anulată', 'cancelled', null, 'Nu mai e nevoie');
insert into public.insight_transitions (insight_id, to_status) values (pg_temp.insight_id('BB publicată'), 'in_review');
insert into public.insight_transitions (insight_id, to_status) values (pg_temp.insight_id('BB publicată'), 'published');

select is(pg_temp.board() -> 'counts', '{"open": 4, "in_progress": 1, "closed": 2, "cancelled": 1}'::jsonb, 'B1: echipa: patru deschise (cu cea de pe ciornă), una în lucru, două încheiate în fereastră, una anulată');
select is(pg_temp.titles('open'), array['BB agreată întârziată', 'BB pe ciornă', 'BB propusă', 'BB fără termen'], 'B1: deschisele în ordinea termenului, cea fără termen la urmă');
select is(pg_temp.titles('in_progress'), array['BB în lucru'], 'B1: în lucru');
select is(pg_temp.titles('closed'), array['BB finalizată', 'BB măsurată'], 'B1: încheiatele, cea mai recentă întâi; cea de acum 120 de zile nu intră');
select is(pg_temp.titles('cancelled'), array['BB anulată'], 'B1: anulata e stare separată, nu „încheiată”');
select is(pg_temp.titles('closed', 200), array['BB finalizată', 'BB măsurată', 'BB finalizată demult'], 'B1: cu o fereastră de 200 de zile intră și cea încheiată acum 120');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.board() -> 'actions' -> 0) k),
  array['due', 'effort', 'id', 'implemented_at', 'insight', 'overdue', 'owner', 'priority', 'result_note', 'stage', 'state', 'title', 'tracked_metric'], 'B1: câmpurile unei acțiuni');
select results_eq(
  $$ select x ->> 'title', x ->> 'stage', (x ->> 'overdue')::boolean, (x ->> 'priority')::int, x ->> 'effort', x -> 'tracked_metric' ->> 'metric_key'
     from jsonb_array_elements(pg_temp.board() -> 'actions') x where x ->> 'state' in ('open', 'in_progress') order by (x ->> 'title') collate "C" $$,
  $$ values ('BB agreată întârziată', 'agreed', true, 3, null::text, null::text), ('BB fără termen', 'agreed', false, null::int, null, null),
            ('BB pe ciornă', 'proposed', false, null::int, null, null), ('BB propusă', 'proposed', false, 1, '2 zile', 'gsc_clicks'),
            ('BB în lucru', 'in_progress', false, 2, null, null) $$,
  'B1: stadiul exact, „întârziată” = termen depășit, prioritatea rămâne NULL când nu a fost aleasă');
select is((select x from jsonb_array_elements(pg_temp.board() -> 'actions') x where x ->> 'title' = 'BB măsurată') - 'id' - 'insight' - 'owner',
  jsonb_build_object('title', 'BB măsurată', 'state', 'closed', 'stage', 'measured', 'due', pg_temp.today() - 9, 'overdue', false, 'priority', null, 'effort', null,
                     'tracked_metric', null, 'result_note', 'Clickurile au crescut; a rulat și o campanie.', 'implemented_at', pg_temp.today() - 8),
  'B1: o acțiune încheiată nu e „întârziată”; rezultatul observat și data încheierii vin întregi');
select is((select (x -> 'insight') - 'id' from jsonb_array_elements(pg_temp.board() -> 'actions') x where x ->> 'title' = 'BB pe ciornă'), '{"title": "BB ciornă", "status": "draft"}'::jsonb, 'B1: analiza de origine, cu statusul ei');
select is((select x -> 'owner' from jsonb_array_elements(pg_temp.board() -> 'actions') x where x ->> 'title' = 'BB propusă'),
  '{"id": "30000000-0000-0000-0000-000000000002", "name": "Utilizator 30000000", "role": "Echipa agenției"}'::jsonb, 'B1: responsabilul, fără nume (E10)');
select is((select x -> 'tracked_metric' ->> 'label' from jsonb_array_elements(pg_temp.board() -> 'actions') x where x ->> 'title' = 'BB propusă'),
  (select name_ro from public.metric_definitions_current where metric_key = 'gsc_clicks'), 'B1: indicatorul urmărit poartă numele din registru');

-- B2. Aceleași numere ca pe carduri ---------------------------------------------------------------------------------------------------
select is((pg_temp.board() -> 'counts') - 'cancelled', (public.brand_insights_summary('20000000-0000-0000-0000-000000000011', 90) -> 'actions') - 'overdue', 'B2: echipa: numărătorile tablei sunt cele de pe carduri');
select is((pg_temp.board(p_days => 200) -> 'counts') - 'cancelled', (public.brand_insights_summary('20000000-0000-0000-0000-000000000011', 200) -> 'actions') - 'overdue', 'B2: la fel cu altă fereastră');
select is((select count(*)::int from jsonb_array_elements(pg_temp.board() -> 'actions') x where (x ->> 'overdue')::boolean),
  (public.brand_insights_summary('20000000-0000-0000-0000-000000000011', 90) -> 'actions' ->> 'overdue')::int, 'B2: și termenele depășite');
-- Clientul: doar acțiunile agreate sau mai departe ale analizelor publicate; nu propunerile, nu ciorna, nu anulata.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(pg_temp.board() -> 'counts', '{"open": 2, "in_progress": 1, "closed": 2, "cancelled": 0}'::jsonb, 'B2: clientul numără doar ce vede');
select is(pg_temp.titles('open'), array['BB agreată întârziată', 'BB fără termen'], 'B2: clientul nu primește propusa și nici acțiunea de pe ciornă');
select is(pg_temp.titles('cancelled'), '{}'::text[], 'B2: nici anulata');
select is((pg_temp.board() ->> 'can_edit')::boolean, false, 'B2: clientul nu editează');
select is((pg_temp.board() -> 'counts') - 'cancelled', (public.brand_insights_summary('20000000-0000-0000-0000-000000000011', 90) -> 'actions') - 'overdue', 'B2: clientul: aceleași numere ca pe cardurile lui');
reset role;

-- B3. Prioritatea ----------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select throws_ok($$ insert into public.actions (tenant_id, brand_id, insight_id, title, responsible_user_id, priority)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.insight_id('BB publicată'), 'BB prioritate greșită', '30000000-0000-0000-0000-000000000002', 4) $$,
  '23514', null, 'B3: prioritatea e 1, 2 sau 3');
select lives_ok($$ update public.actions set priority = 2 where title = 'BB fără termen' $$, 'B3: echipa schimbă prioritatea unei acțiuni deschise');
select is((select (x ->> 'priority')::int from jsonb_array_elements(pg_temp.board() -> 'actions') x where x ->> 'title' = 'BB fără termen'), 2, 'B3: și tabla o arată');
select throws_ok($$ update public.actions set priority = 1 where title = 'BB măsurată' $$, '42501', null, 'B3: o acțiune măsurată nu se mai modifică, nici ca prioritate');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is_empty($$ update public.actions set priority = 1 where title = 'BB în lucru' returning 1 $$, 'B3: clientul nu schimbă prioritatea');
reset role;

-- B4. Accesul și parametrii --------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select throws_ok($$ select pg_temp.board('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B4: clientul lui 1A nu citește 1B');
select throws_ok($$ select pg_temp.board('20000000-0000-0000-0000-000000000021') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B4: nici un brand al altui client');
select throws_ok($$ select pg_temp.board('2fffffff-0000-0000-0000-00000000ffff') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B4: brand inexistent, același răspuns');
select throws_ok($$ select pg_temp.board(p_days => 0) $$, '22023', 'Fereastră invalidă', 'B4: fereastră zero');
select throws_ok($$ select pg_temp.board(p_days => 367) $$, '22023', 'Fereastră invalidă', 'B4: fereastră peste un an');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select pg_temp.board() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B4: adminul T2 nu citește 1A');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(pg_temp.board('20000000-0000-0000-0000-000000000012') -> 'counts', '{"open": 0, "in_progress": 0, "closed": 0, "cancelled": 0}'::jsonb, 'B4: acțiunile lui 1A nu apar la 1B');
select throws_ok($$ select pg_temp.board() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'B4: account-ul lui 1B nu citește 1A');
select tests.authenticate_as_anon();
select throws_ok($$ select pg_temp.board() $$, '42501', null, 'B4: anon nu execută');
reset role;

-- N1. Adnotările: scrierea prin RLS ------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is(pg_temp.notes() - 'annotations', '{"can_edit": true, "limit": 300, "total": 0}'::jsonb, 'N1: nicio adnotare');
select lives_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, modules, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date - 10, '  Start   campanie ', array['seo', 'traffic', 'seo'], '30000000-0000-0000-0000-000000000002'),
         ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date - 3, 'Pagină nouă de produs', '{}', '30000000-0000-0000-0000-000000000002') $$,
  'N1: strategistul notează evenimente pe brandul lui');
select results_eq($$ select label, modules from public.annotations order by occurred_on $$,
  $$ values ('Start campanie', array['seo', 'traffic']), ('Pagină nouă de produs', '{}'::text[]) $$, 'N1: eticheta fără spații duble, modulele fără dubluri și în ordine');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date - 10, 'start campanie', '30000000-0000-0000-0000-000000000002') $$,
  '23505', null, 'N1: aceeași etichetă în aceeași zi, o singură dată, oricum ar fi scrisă');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date - 10, 'Start campanie', '30000000-0000-0000-0000-000000000002') $$,
  '23505', null, 'N1: la fel scrisă identic');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, repeat('a', 31), '30000000-0000-0000-0000-000000000002') $$,
  '23514', null, 'N1: eticheta are cel mult 30 de caractere');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, '   ', '30000000-0000-0000-0000-000000000002') $$,
  '23514', null, 'N1: o etichetă goală e respinsă');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, modules, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, 'Modul necunoscut', array['seo', 'admin'], '30000000-0000-0000-0000-000000000002') $$,
  '23514', null, 'N1: doar modulele care au grafice de evoluție');
select throws_ok($$ update public.annotations set label = 'Altceva' where label = 'Start campanie' $$, '42501', null, 'N1: o adnotare nu se modifică');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, 'În numele altcuiva', '30000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'N1: nu poți scrie în numele altcuiva');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', current_date, 'Pe alt brand', '30000000-0000-0000-0000-000000000002') $$,
  '42501', null, 'N1: strategistul nu scrie pe un brand la care nu are acces');
-- Account-ul (acces la 1B) scrie pe brandul lui, nu pe 1A, și nu vede adnotările lui 1A.
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select lives_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', current_date - 1, 'Eveniment 1B', '30000000-0000-0000-0000-000000000003') $$, 'N1: account-ul notează pe brandul lui');
select is((select count(*)::int from public.annotations), 1, 'N1: și vede doar adnotările brandului lui');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, 'Pe 1A', '30000000-0000-0000-0000-000000000003') $$,
  '42501', null, 'N1: dar nu pe 1A');
-- Clientul citește, nu scrie și nu șterge.
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(*)::int from public.annotations), 2, 'N1: clientul citește adnotările brandului lui');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, 'De la client', '30000000-0000-0000-0000-000000000004') $$,
  '42501', null, 'N1: dar nu scrie');
delete from public.annotations;
select is((select count(*)::int from public.annotations), 2, 'N1: și nu șterge nimic');
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select is((select count(*)::int from public.annotations), 0, 'N1: fără acces la brand, adnotările nu se văd');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select count(*)::int from public.annotations), 0, 'N1: administratorul altui tenant nu vede nimic');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date, 'Din alt tenant', '30000000-0000-0000-0000-000000000011') $$,
  '42501', null, 'N1: și nu scrie în alt tenant');
select throws_ok($$ insert into public.annotations (tenant_id, brand_id, occurred_on, label, created_by)
  values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000011', current_date, 'Tenant amestecat', '30000000-0000-0000-0000-000000000011') $$,
  null, null, 'N1: nici cu tenantul lui pe brandul altuia');
select tests.authenticate_as_anon();
select throws_ok($$ select count(*) from public.annotations $$, '42501', null, 'N1: anonim, fără drept pe tabelă');
reset role;

-- N2. Lista: adnotările echipei și schimbările setului de competitori -----------------------------------------------------------------
-- Setul lui 1A din seed e prima versiune (în vigoare de la 1 oct. 2026): nu e o schimbare. A doua versiune este.
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select results_eq(
  $$ select x ->> 'kind', x ->> 'label', (x ->> 'date')::date, x -> 'modules' from jsonb_array_elements(pg_temp.notes() -> 'annotations') x $$,
  $$ values ('note', 'Pagină nouă de produs', current_date - 3, '[]'::jsonb), ('note', 'Start campanie', current_date - 10, '["seo", "traffic"]'::jsonb) $$,
  'N2: cele mai recente întâi; prima versiune a setului nu e o schimbare');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.notes() -> 'annotations' -> 0) k), array['author', 'date', 'id', 'kind', 'label', 'modules'], 'N2: câmpurile unei adnotări');
select is(pg_temp.notes() -> 'annotations' -> 0 -> 'author', '{"id": "30000000-0000-0000-0000-000000000002", "name": "Utilizator 30000000", "role": "Echipa agenției"}'::jsonb, 'N2: autorul, fără nume (E10)');
select is((pg_temp.notes() ->> 'total')::int, 2, 'N2: totalul numără doar adnotările scrise de echipă');
reset role;
insert into public.competitor_sets (tenant_id, brand_id, version, effective_from, note)
select tenant_id, brand_id, max(version) + 1, current_date - 5, 'A doua versiune' from public.competitor_sets
where brand_id = '20000000-0000-0000-0000-000000000011' group by tenant_id, brand_id;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select results_eq(
  $$ select x ->> 'kind', x ->> 'label', (x ->> 'date')::date, x -> 'modules', x -> 'author' from jsonb_array_elements(pg_temp.notes() -> 'annotations') x $$,
  $$ select 'note', 'Pagină nouă de produs', current_date - 3, '[]'::jsonb, '{"id": "30000000-0000-0000-0000-000000000002", "name": "Utilizator 30000000", "role": "Echipa agenției"}'::jsonb
     union all select 'competitor_set', 'Set de competitori v' || (select max(version) from public.competitor_sets where brand_id = '20000000-0000-0000-0000-000000000011'),
                      current_date - 5, '["competition", "overview"]'::jsonb, 'null'::jsonb
     union all select 'note', 'Start campanie', current_date - 10, '["seo", "traffic"]'::jsonb, '{"id": "30000000-0000-0000-0000-000000000002", "name": "Utilizator 30000000", "role": "Echipa agenției"}'::jsonb $$,
  'N2: clientul vede aceeași listă, cu schimbarea setului la locul ei, fără autor, pe graficele cu competitori');
select is((pg_temp.notes() ->> 'can_edit')::boolean, false, 'N2: clientul nu editează');
select is((pg_temp.notes() ->> 'total')::int, 2, 'N2: schimbarea setului nu e un rând în tabelă');
-- Ștergerea: doar echipa agenției.
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select lives_ok($$ delete from public.annotations where label = 'Start campanie' $$, 'N2: administratorul agenției șterge o adnotare a altcuiva din echipă');
select is(jsonb_array_length(pg_temp.notes() -> 'annotations'), 2, 'N2: a rămas una scrisă și schimbarea setului');
reset role;

-- N3. Accesul la listă și regimul funcțiilor --------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select pg_temp.notes() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'N3: fără acces la brand, lista e refuzată');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select pg_temp.notes() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'N3: administratorul altui tenant e refuzat');
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(jsonb_array_length(pg_temp.notes('20000000-0000-0000-0000-000000000012') -> 'annotations'), 1, 'N3: 1B are doar adnotarea lui');
select throws_ok($$ select pg_temp.notes() $$, '42501', 'Nu ai acces la acest spațiu de brand', 'N3: account-ul lui 1B nu citește 1A');
select tests.authenticate_as_anon();
select throws_ok($$ select pg_temp.notes() $$, '42501', null, 'N3: anon nu execută');
reset role;
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname in ('brand_action_board', 'brand_annotations') and (p.prosecdef or p.provolatile <> 's') $$,
  'N3: cele două funcții sunt SECURITY INVOKER și STABLE');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'annotations'), 4, 'N3: politici explicite pe cele patru comenzi');

select * from finish();
rollback;
