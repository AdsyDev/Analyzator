-- Decizia CA: clientul demonstrativ („Demo”, brandul „Cont Demo”, decizia CD), singura excepție de la regula 1.
-- Ce se verifică: marcajul `is_demo` nu se schimbă din aplicație; `demo_setup` și `demo_generate` sunt doar ale workerului;
-- generatorul scrie DOAR în clientul demonstrativ (niciun rând al altui client nu se schimbă); a doua rulare dă aceleași rânduri;
-- un utilizator al altui client nu vede nimic din Demo, iar utilizatorul clientului Demo nu vede nimic din ceilalți;
-- alertele la scăderi bruște sar peste Demo.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · T2 = 1000…0002 · brand 2A = 2000…0021
-- admin T1 = 3000…01 · client T1 (acces 1A) = …04 · client fără acces = …05 (aici devine clientul Demo) · admin T2 = …11
begin;
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Amprenta tuturor rândurilor care NU sunt ale clientului demonstrativ, tabel cu tabel (schema public). Dacă generatorul ar
-- atinge un rând al altui client (scriere, modificare sau ștergere), amprenta tabelului s-ar schimba.
create function pg_temp.others(p_demo uuid) returns jsonb language plpgsql as $$
declare v_out jsonb := '{}'::jsonb; r record; v_sql text; v_hash text;
begin
  for r in
    select c.relname as name,
           exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as has_tenant
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' order by c.relname
  loop
    v_sql := format('select count(*) || '':'' || coalesce(md5(string_agg(md5(t::text), '''' order by md5(t::text))), '''') from public.%I t', r.name);
    if r.name = 'tenants' then v_sql := v_sql || ' where t.id is distinct from $1';
    elsif r.has_tenant then v_sql := v_sql || ' where t.tenant_id is distinct from $1';
    end if;
    execute v_sql into v_hash using p_demo;
    v_out := v_out || jsonb_build_object(r.name, v_hash);
  end loop;
  return v_out;
end $$;
-- Numărul de rânduri ale clientului demonstrativ, tabel cu tabel.
create function pg_temp.demo_rows(p_demo uuid) returns jsonb language plpgsql as $$
declare v_out jsonb := '{}'::jsonb; r record; v_n bigint;
begin
  for r in
    select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped)
      -- Jurnalul crește la fiecare rulare (e jurnal); îl verificăm separat.
      and c.relname <> 'audit_events'
    order by c.relname
  loop
    execute format('select count(*) from public.%I t where t.tenant_id = $1', r.name) into v_n using p_demo;
    if v_n > 0 then v_out := v_out || jsonb_build_object(r.name, v_n); end if;
  end loop;
  return v_out;
end $$;
create function pg_temp.w(p_back integer default 1) returns date language sql as $$
  select date_trunc('week', (now() at time zone 'Europe/Bucharest')::date::timestamp)::date - 7 * p_back
$$;
create function pg_temp.t() returns uuid language sql as $$ select nullif(current_setting('test.demo_tenant', true), '')::uuid $$;
create function pg_temp.b() returns uuid language sql as $$ select nullif(current_setting('test.demo_brand', true), '')::uuid $$;
-- Sesiuni sintetice pe o săptămână, pentru verificarea alertelor (ca în testul 62).
create function pg_temp.week(p_brand uuid, p_monday date, p_sessions numeric) returns void language sql as $$
  insert into public.web_daily (tenant_id, brand_id, date, channel_group, source_medium, landing_page, landing_page_md5, sessions, engaged_sessions,
                                source_id, collected_at, payload_hash, source_timezone, schema_version)
  select b.tenant_id, b.id, p_monday + g, 'Email', 'email / test', '/', md5('/'), p_sessions, p_sessions / 2,
         (select c.id from public.source_connections c where c.tenant_id = b.tenant_id and c.brand_id = b.id and c.provider = 'ga4'),
         now(), repeat('a', 64), 'Europe/Bucharest', 'test'
  from public.brands b cross join generate_series(0, 6) g where b.id = p_brand
$$;

-- ===== M. Marcajul nu se schimbă din aplicație ======================================================================================

select has_column('public', 'tenants', 'is_demo', 'M1: clienții au marcajul is_demo');
select is((select count(*) from public.tenants where is_demo), 0::bigint, 'M1: înainte de pregătire nu există niciun client demonstrativ');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ insert into public.tenants (slug, name, is_demo) values ('fals-demo', 'Fals', true) $$, '42501', null,
  'M2: un administrator nu poate crea un client marcat demonstrativ');
select throws_ok($$ update public.tenants set is_demo = true where id = '10000000-0000-0000-0000-000000000001' $$, '42501', null,
  'M2: un administrator nu își poate marca un client drept demonstrativ');
select lives_ok($$ update public.tenants set name = name where id = '10000000-0000-0000-0000-000000000001' $$,
  'M2: celelalte schimbări ale clientului rămân permise');
reset role;
select tests.authenticate_as_service_role();
select throws_ok($$ update public.tenants set is_demo = true where id = '10000000-0000-0000-0000-000000000001' $$, '42501', null,
  'M3: nici workerul nu schimbă marcajul printr-o scriere directă');
reset role;

-- ===== P. Cine poate chema funcțiile ================================================================================================

select is_empty(
  $$ select n.nspname || '.' || p.proname || ' → ' || r from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     cross join unnest(array['anon', 'authenticated']) r
     where ((n.nspname = 'public' and p.proname in ('demo_setup', 'demo_generate')) or (n.nspname = 'private' and p.proname like 'demo\_%'))
       and has_function_privilege(r, p.oid, 'execute') $$,
  'P1: nicio funcție a clientului demonstrativ nu e executabilă de anon sau authenticated');
select is((select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where ((n.nspname = 'public' and p.proname in ('demo_setup', 'demo_generate')) or (n.nspname = 'private' and p.proname like 'demo\_%')) and p.prosecdef),
  0::bigint, 'P1: niciuna nu e SECURITY DEFINER');
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.demo_setup() $$, '42501', null, 'P2: un administrator nu poate pregăti clientul demonstrativ');
select throws_ok($$ select public.demo_generate() $$, '42501', null, 'P2: un administrator nu poate genera date demonstrative');
reset role;

-- Amprenta de dinaintea clientului demonstrativ (după M2, care a schimbat legitim un client real).
create temporary table before_demo on commit drop as select pg_temp.others(null) as fp;

-- ===== S. Pregătirea =================================================================================================================

select tests.authenticate_as_service_role();
select is(public.demo_generate(), jsonb_build_object('status', 'not_set_up'), 'S1: fără client demonstrativ, generarea nu scrie nimic');
create temporary table setup1 on commit drop as select public.demo_setup() as r;
reset role;
select set_config('test.demo_tenant', (select r ->> 'tenant_id' from setup1), false);
select set_config('test.demo_brand', (select r ->> 'brand_id' from setup1), false);

select is((select r - 'tenant_id' - 'brand_id' from setup1),
  jsonb_build_object('status', 'ok', 'created', true, 'admins', 2, 'data_from', null, 'data_through', null),
  'S2: pregătirea creează clientul, cu administratorii agenției și fără date încă');
select is((select jsonb_build_object('slug', slug, 'name', name, 'is_demo', is_demo, 'status', status) from public.tenants where id = pg_temp.t()),
  jsonb_build_object('slug', 'demo', 'name', 'Demo', 'is_demo', true, 'status', 'active'), 'S2: clientul „Demo”, marcat demonstrativ');
select is((select jsonb_build_object('slug', slug, 'name', name, 'domain', domain) from public.brands where tenant_id = pg_temp.t()),
  jsonb_build_object('slug', 'cont-demo', 'name', 'Cont Demo', 'domain', 'cont-demo.example'), 'S2: un singur brand, „Cont Demo”');
select is((select count(*) from public.tenants where is_demo), 1::bigint, 'S2: un singur client demonstrativ');
select results_eq(
  $$ select user_id, role::text from public.memberships where tenant_id = pg_temp.t() order by 1 $$,
  $$ values ('30000000-0000-0000-0000-000000000001'::uuid, 'agency_admin'), ('30000000-0000-0000-0000-000000000011'::uuid, 'agency_admin') $$,
  'S2: în Demo intră doar administratorii de agenție activi; niciun cont de client');
select is((select count(*) from public.source_connections where tenant_id = pg_temp.t() and credential_status <> 'missing'), 0::bigint,
  'S3: nicio conexiune demo nu are credențiale: colectorii nu au ce citi');
select is((select count(*) from public.source_connections where tenant_id = pg_temp.t() and vault_secret_id is not null), 0::bigint,
  'S3: niciun secret pentru conexiunile demo');
select is((select count(*) from public.competitor_set_members m where m.tenant_id = pg_temp.t() and m.domain not like '%.example'), 0::bigint,
  'S3: competitorii au domenii rezervate (.example), nu site-uri reale');

select tests.authenticate_as_service_role();
select is(public.demo_setup() - 'tenant_id' - 'brand_id',
  jsonb_build_object('status', 'ok', 'created', false, 'admins', 2, 'data_from', null, 'data_through', null),
  'S4: a doua pregătire nu mai creează nimic');
reset role;
select is((select count(*) from public.memberships where tenant_id = pg_temp.t()), 2::bigint, 'S4: și nu mai adaugă membri');
select is(pg_temp.others(pg_temp.t()), (select fp from before_demo), 'S5: pregătirea nu atinge niciun rând al altui client');

-- ===== G. Generarea ==================================================================================================================

select tests.authenticate_as_service_role();
select throws_ok($$ select public.demo_generate(current_date - 70, current_date - 1) $$, '22023', null, 'G1: cel mult 62 de zile pe apel');
select throws_ok($$ select public.demo_generate(current_date - 1, current_date - 3) $$, '22023', null, 'G1: intervalul întors e refuzat');
select throws_ok($$ select private.demo_require('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011') $$, '42501', null,
  'G2: poarta generatorului refuză un client real');
select throws_ok($$ select private.demo_generate_web('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', current_date - 2, current_date - 1) $$,
  '42501', null, 'G2: generatorul nu scrie într-un client real, nici chemat direct');
select throws_ok($$ select private.demo_generate_web(pg_temp.t(), '20000000-0000-0000-0000-000000000011', current_date - 2, current_date - 1) $$,
  '42501', null, 'G2: nici într-un brand care nu e al clientului demonstrativ');
-- O zi din luna trecută, ca umplerea istoricului: fără analize (ele se scriu doar la rularea „la zi”).
create temporary table gen0 on commit drop as
  select public.demo_generate((date_trunc('month', current_date - 1) - interval '1 month')::date, (date_trunc('month', current_date - 1) - interval '1 month')::date) as r;
-- Un capăt din viitor e adus la ieri: datele demo nu trec niciodată de ultima zi încheiată.
create temporary table gen1 on commit drop as select public.demo_generate(current_date - 7, current_date + 5) as r;
reset role;

select is((select (r ->> 'status') || ' ' || ((r ->> 'to')::date - (r ->> 'from')::date) || ' ' || (r -> 'rows' ? 'insights') from gen0), 'ok 0 false',
  'G3: umplerea istoricului scrie ziua cerută, fără analize');
select is((select r - 'rows' from gen1),
  jsonb_build_object('status', 'ok', 'tenant_id', pg_temp.t(), 'brand_id', pg_temp.b(), 'from', current_date - 7, 'to', current_date - 1, 'has_author', true),
  'G3: șapte zile până ieri (capătul din viitor e tăiat), cu autor pentru analize');
select is((select count(*) from jsonb_each_text((select r -> 'rows' from gen1)) e where e.value::integer <= 0), 0::bigint,
  'G3: fiecare capitol a primit rânduri');
select is(pg_temp.others(pg_temp.t()), (select fp from before_demo), 'G4: generarea nu atinge niciun rând al altui client');
select is((select count(*) from public.web_daily where tenant_id = pg_temp.t() and brand_id is distinct from pg_temp.b()), 0::bigint,
  'G4: toate rândurile demo sunt ale brandului demo');
select is((select jsonb_build_object('from', min(date), 'to', max(date), 'days', count(distinct date)) from public.web_daily where tenant_id = pg_temp.t()),
  jsonb_build_object('from', (date_trunc('month', current_date - 1) - interval '1 month')::date, 'to', current_date - 1, 'days', 8), 'G5: câte o zi de trafic pentru fiecare zi cerută');
select is((select count(*) from public.sync_runs where tenant_id = pg_temp.t() and status <> 'succeeded'), 0::bigint, 'G5: rulările demo sunt reușite');
-- Decizia CF: contul demo poartă numele surselor noi; pozițiile și răspunsurile AI se raportează separat.
select ok((select (r -> 'rows') ?& array['seranking', 'sevisible'] and not (r -> 'rows') ? 'seomonitor' from gen1),
  'G5: raportul numără separat pozițiile (seranking) și răspunsurile AI (sevisible), fără sursa oprită');
select is((select count(*) from public.source_connections where tenant_id = pg_temp.t() and provider = 'seomonitor'), 0::bigint, 'G5: contul demo nu are conexiune la sursa oprită');
select is((select count(*) from public.source_connections where tenant_id = pg_temp.t() and provider = 'seranking' and status = 'active'), 1::bigint, 'G5: conexiunea demo de poziții poartă numele sursei noi');
select is((select array_agg(distinct source order by source) from public.sync_runs where tenant_id = pg_temp.t() and source in ('seomonitor', 'seranking', 'sevisible')),
  array['seranking', 'sevisible'], 'G5: rulările demo de poziții și de AI sunt separate; niciuna pe sursa oprită');
select is((select count(*) from public.insights where tenant_id = pg_temp.t() and status = 'published'), 1::bigint, 'G5: o analiză publicată pentru luna trecută, singura lună încheiată cu date');
select is((select count(*) from public.insights where tenant_id = pg_temp.t() and status <> 'published'), 0::bigint, 'G5: nicio ciornă lăsată în urmă');
select is((select count(*) from public.ai_citations c where c.tenant_id = pg_temp.t() and c.domain not like '%.example'), 0::bigint,
  'G6: sursele citate în răspunsurile AI sunt inventate (.example) sau brandul însuși');
select is((select count(*) from public.competitor_ads a where a.tenant_id = pg_temp.t() and a.source_url is not null), 0::bigint,
  'G6: reclamele competitorilor inventați nu trimit spre pagini reale');
select is((select count(*) from public.pv_notifications where tenant_id = pg_temp.t()) + (select count(*) from public.ops_notifications where tenant_id = pg_temp.t()),
  0::bigint, 'G7: datele demo nu pun nimic în cozile de e-mail');

-- A doua rulare pe același interval: aceleași rânduri, aceleași valori.
create temporary table rows1 on commit drop as
  select pg_temp.demo_rows(pg_temp.t()) as n,
         (select md5(string_agg(md5(row(date, source_medium, landing_page, sessions, engaged_sessions, key_events)::text), '' order by date, source_medium, landing_page))
          from public.web_daily where tenant_id = pg_temp.t()) as web;
select tests.authenticate_as_service_role();
select is(public.demo_generate() - 'rows', (select r - 'rows' from gen1), 'G8: a doua rulare, cu intervalul implicit (ultimele 7 zile), răspunde la fel');
reset role;
select is(pg_temp.demo_rows(pg_temp.t()), (select n from rows1), 'G8: a doua rulare nu adaugă și nu pierde rânduri (upsert pe cheia naturală)');
select is((select md5(string_agg(md5(row(date, source_medium, landing_page, sessions, engaged_sessions, key_events)::text), '' order by date, source_medium, landing_page))
           from public.web_daily where tenant_id = pg_temp.t()), (select web from rows1), 'G8: aceeași zi dă aceleași cifre la orice rulare');
select is(pg_temp.others(pg_temp.t()), (select fp from before_demo), 'G8: nici a doua rulare nu atinge alt client');

-- ===== I. Izolarea ===================================================================================================================

-- Contul de client al prezentării: rol de client în Demo, cu acces la brandul demo (aici, utilizatorul …05).
insert into public.memberships (tenant_id, user_id, role) values (pg_temp.t(), '30000000-0000-0000-0000-000000000005', 'client_viewer');
insert into public.brand_access (tenant_id, brand_id, user_id, granted_by) values (pg_temp.t(), pg_temp.b(), '30000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000001');
-- …05 are în seed și un rol de client în T1, fără niciun brand: îl revocăm, ca să fie doar clientul Demo.
update public.memberships set revoked_at = now() where tenant_id = '10000000-0000-0000-0000-000000000001' and user_id = '30000000-0000-0000-0000-000000000005';

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is((select count(*) from public.tenants where is_demo), 0::bigint, 'I1: clientul unui client real nu vede clientul Demo');
select is((select count(*) from public.brands where tenant_id = pg_temp.t()), 0::bigint, 'I1: nici brandul lui');
select is((select count(*) from public.web_daily where tenant_id = pg_temp.t()), 0::bigint, 'I1: nici datele lui');
select is((select count(*) from public.insights where tenant_id = pg_temp.t()), 0::bigint, 'I1: nici analizele lui');
select throws_ok(format($$ select public.brand_metrics(%L, array['ga4_sessions'], current_date - 7, current_date - 1) $$, pg_temp.b()), '42501', null,
  'I1: și nu poate cere metricile brandului demo');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select results_eq($$ select name from public.brands order by 1 $$, $$ values ('Cont Demo') $$, 'I2: clientul Demo vede doar brandul demo');
select results_eq($$ select name, is_demo from public.tenants order by 1 $$, $$ values ('Demo', true) $$, 'I2: și doar clientul Demo, cu marcajul lui');
select is((select count(*) from public.web_daily where tenant_id is distinct from pg_temp.t()), 0::bigint, 'I2: nimic din datele altor clienți');
select is((select count(*) from public.source_connections), 0::bigint, 'I2: clientul nu vede conexiunile, nici pe cele demo');
select throws_ok($$ select public.brand_metrics('20000000-0000-0000-0000-000000000011', array['ga4_sessions'], current_date - 7, current_date - 1) $$, '42501', null,
  'I2: și nu poate cere metricile unui brand real');
select is((select jsonb_agg(jsonb_build_object('k', m ->> 'metric_key', 's', m ->> 'status', 'v', (m ->> 'value')::numeric > 0) order by m ->> 'metric_key')
           from jsonb_array_elements(public.brand_metrics(pg_temp.b(), array['ga4_sessions', 'gsc_clicks', 'clarity_scroll_depth', 'ai_mention_rate', 'mentions_count', 'google_ads_spend'],
                                                         current_date - 7, current_date - 1) -> 'data') m),
  jsonb_build_array(
    jsonb_build_object('k', 'ai_mention_rate', 's', 'ok', 'v', true), jsonb_build_object('k', 'clarity_scroll_depth', 's', 'ok', 'v', true),
    jsonb_build_object('k', 'ga4_sessions', 's', 'ok', 'v', true), jsonb_build_object('k', 'google_ads_spend', 's', 'ok', 'v', true),
    jsonb_build_object('k', 'gsc_clicks', 's', 'ok', 'v', true), jsonb_build_object('k', 'mentions_count', 's', 'ok', 'v', true)),
  'I3: clientul Demo primește cifre la toate capitolele, prin același registru de metrici');
select is((select count(*) from public.insights where brand_id = pg_temp.b() and status = 'published'), 1::bigint, 'I3: și analiza publicată');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is((select count(*) from public.brands where tenant_id = pg_temp.t()), 1::bigint, 'I4: administratorul agenției vede brandul demo, ca să-l poată prezenta');
reset role;

-- ===== A. Alertele la scăderi bruște =================================================================================================

-- Aceeași scădere (7.000 → 700 sesiuni) la un brand real și la brandul demo: doar cel real intră în alertă.
delete from public.web_daily where tenant_id = pg_temp.t() and date between pg_temp.w(2) and pg_temp.w(1) + 6;
select pg_temp.week(pg_temp.b(), pg_temp.w(2), 1000);
select pg_temp.week(pg_temp.b(), pg_temp.w(1), 100);
select pg_temp.week('20000000-0000-0000-0000-000000000021', pg_temp.w(2), 1000);
select pg_temp.week('20000000-0000-0000-0000-000000000021', pg_temp.w(1), 100);
select tests.authenticate_as_service_role();
select is((select count(*) from jsonb_array_elements(public.metric_drop_candidates() -> 'candidates') c where c ->> 'brand_id' = '20000000-0000-0000-0000-000000000021' and c ->> 'metric_key' = 'ga4_sessions'),
  1::bigint, 'A1: scăderea brandului real e semnalată');
select is((select count(*) from jsonb_array_elements(public.metric_drop_candidates() -> 'candidates') c where c ->> 'tenant_id' = pg_temp.t()::text or c ->> 'brand_id' = pg_temp.b()::text),
  0::bigint, 'A1: aceeași scădere la brandul demo nu produce nicio alertă');
reset role;

-- ===== O. Oprirea ====================================================================================================================

update public.tenants set status = 'archived' where id = pg_temp.t();
select tests.authenticate_as_service_role();
select is(public.demo_setup() ->> 'status', 'archived', 'O1: un client demonstrativ arhivat nu mai e pregătit');
select is(public.demo_generate(), jsonb_build_object('status', 'not_set_up'), 'O1: și nu mai primește date');
reset role;

select * from finish();
rollback;
