-- Decizia CD: contul demonstrativ se numește „Cont Demo” și nu mai poartă numele unui produs real.
-- Ce se verifică: generatorul nu mai scrie numele vechi nicăieri; trecerea unui cont existent pe numele nou
-- (`private.demo_rename_from_aspirina`) păstrează brandul și accesul, șterge doar rânduri ale clientului demonstrativ, nu atinge
-- niciun client real (nici rânduri care conțin întâmplător același cuvânt) și lasă contul gata de rescris.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · client T1 (acces 1A) = 3000…0004
begin;
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Amprenta tuturor rândurilor care NU sunt ale clientului demonstrativ (ca în testul 63).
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
-- Tabelele în care un rând al clientului demonstrativ conține numele vechi, în orice coloană de text. Jurnalul de audit e
-- istoric (nu se rescrie) și se verifică separat.
create function pg_temp.old_name(p_demo uuid) returns text language plpgsql as $$
declare v_out text[] := '{}'; r record; v_n bigint;
begin
  for r in
    select c.table_name as name, string_agg(format('%I::text ilike ''%%aspirin%%''', c.column_name), ' or ') as cond
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.data_type in ('text', 'character varying', 'jsonb', 'json', 'ARRAY') and c.table_name <> 'audit_events'
      and exists (select 1 from information_schema.columns k where k.table_schema = 'public' and k.table_name = c.table_name and k.column_name = 'tenant_id')
    group by 1 order by 1
  loop
    execute format('select count(*) from public.%I where tenant_id = $1 and (%s)', r.name, r.cond) into v_n using p_demo;
    if v_n > 0 then v_out := v_out || (r.name || '=' || v_n); end if;
  end loop;
  return array_to_string(v_out, ', ');
end $$;
create function pg_temp.t() returns uuid language sql as $$ select nullif(current_setting('test.demo_tenant', true), '')::uuid $$;
create function pg_temp.b() returns uuid language sql as $$ select nullif(current_setting('test.demo_brand', true), '')::uuid $$;

-- ===== N. Generatorul scrie doar numele nou ==========================================================================================

select is(private.demo_rename_from_aspirina(), null, 'N0: fără un cont demonstrativ cu numele vechi, trecerea nu face nimic');

select tests.authenticate_as_service_role();
create temporary table setup1 on commit drop as select public.demo_setup() as r;
select is(public.demo_generate(current_date - 7, current_date - 1) ->> 'status', 'ok', 'N1: generarea scrie zilele cerute');
reset role;
select set_config('test.demo_tenant', (select r ->> 'tenant_id' from setup1), false);
select set_config('test.demo_brand', (select r ->> 'brand_id' from setup1), false);

select is((select jsonb_build_object('slug', slug, 'name', name, 'domain', domain) from public.brands where id = pg_temp.b()),
  jsonb_build_object('slug', 'cont-demo', 'name', 'Cont Demo', 'domain', 'cont-demo.example'), 'N1: brandul se numește „Cont Demo”, cu domeniu fictiv');
select is(pg_temp.old_name(pg_temp.t()), '', 'N2: niciun rând demonstrativ nu conține numele vechi');
select is((select count(*) from public.audit_events where tenant_id = pg_temp.t() and (before::text ilike '%aspirin%' or after::text ilike '%aspirin%')), 0::bigint,
  'N2: nici jurnalul unui cont creat acum');
select ok((select count(*) from public.mentions where tenant_id = pg_temp.t() and text like '%Cont Demo%') > 0, 'N3: mențiunile vorbesc despre „Cont Demo”');
select is((select count(*) from public.mentions where tenant_id = pg_temp.t() and text not like '%Cont Demo%'), 0::bigint, 'N3: … toate');
select ok((select count(*) from public.keywords where tenant_id = pg_temp.t() and is_branded and keyword like '%cont demo%') >= 5, 'N3: cuvintele cheie de brand folosesc numele nou');
select is((select count(*) from public.brand_terms where tenant_id = pg_temp.t() and competitor is null and term = 'cont demo'), 1::bigint, 'N3: termenul de brand e „cont demo”');
select is((select count(*) from public.social_daily where tenant_id = pg_temp.t() and account_name <> 'Cont Demo'), 0::bigint, 'N3: conturile sociale poartă numele nou');
select is((select count(*) from public.search_queries where tenant_id = pg_temp.t() and page not like 'https://cont-demo.example/%'), 0::bigint, 'N3: paginile din căutări sunt pe domeniul fictiv');
select is((select count(*) from public.ai_citations c where c.tenant_id = pg_temp.t() and c.domain not like '%.example'), 0::bigint, 'N3: sursele citate sunt toate pe domenii .example');

-- ===== R. Trecerea unui cont existent pe numele nou =================================================================================

-- Starea de dinainte: brandul cu numele vechi și rânduri care îl poartă, cum le scria generatorul vechi.
update public.brands set slug = 'aspirina-ro', name = 'aspirina.ro', domain = 'aspirina.ro' where id = pg_temp.b();
update public.source_connections set display_name = 'aspirina.ro (date demonstrative)' where tenant_id = pg_temp.t() and provider = 'ga4';
update public.search_queries set query = 'aspirina pret', query_md5 = md5('aspirina pret'), page = 'https://aspirina.ro/unde-gasesti', page_md5 = md5('https://aspirina.ro/unde-gasesti')
where tenant_id = pg_temp.t() and query = 'cont demo pret';
update public.paid_daily set account_name = 'aspirina.ro (demo)' where tenant_id = pg_temp.t();
update public.social_daily set account_id = account_id || '-aspirina', account_name = 'aspirina.ro' where tenant_id = pg_temp.t();
update public.keywords set keyword = 'aspirina' where tenant_id = pg_temp.t() and keyword = 'cont demo';
update public.brand_terms set term = 'aspirina' where tenant_id = pg_temp.t() and term = 'cont demo';
update public.domain_types set domain = 'aspirina.ro' where tenant_id = pg_temp.t() and type = 'own';
update public.rank_observations set domain = 'aspirina.ro', url = replace(url, 'cont-demo.example', 'aspirina.ro') where tenant_id = pg_temp.t();
update public.mentions set text = 'Am căutat aspirina.ro la trei farmacii și nu era pe stoc nicăieri.' where tenant_id = pg_temp.t();
-- Un om a etichetat o mențiune demonstrativă: jurnalul lui ține de mențiune și nu trebuie să blocheze trecerea.
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
insert into public.mention_reviews (brand_id, mention_native_id, sentiment)
select m.brand_id, m.native_id, 'positive' from public.mentions m where m.brand_id = pg_temp.b() and m.sentiment_reviewed_by is null order by m.native_id limit 1;
reset role;
-- Un client real cu același cuvânt în date: nu e treaba trecerii.
update public.brands set domain = 'aspirina-reala.test' where id = '20000000-0000-0000-0000-000000000011';

create temporary table counts_before on commit drop as
select (select count(*) from public.mentions where tenant_id = pg_temp.t()) as mentions,
       (select count(*) from public.ai_answers where tenant_id = pg_temp.t()) as answers,
       (select count(*) from public.insights where tenant_id = pg_temp.t()) as insights,
       (select count(*) from public.memberships where tenant_id = pg_temp.t()) as members,
       (select count(*) from public.mention_reviews where tenant_id = pg_temp.t()) as reviews;
create temporary table others_before on commit drop as select pg_temp.others(pg_temp.t()) as fp;

select tests.authenticate_as_service_role();
select throws_ok($$ select private.demo_rename_from_aspirina() $$, '42501', null, 'R1: nici workerul nu poate chema trecerea; o rulează doar migrarea');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ select private.demo_rename_from_aspirina() $$, '42501', null, 'R1: un administrator nu o poate chema');
reset role;

create temporary table renamed on commit drop as select private.demo_rename_from_aspirina() as r;
select is((select r ->> 'brand_id' from renamed), pg_temp.b()::text, 'R2: trecerea lucrează pe brandul demonstrativ');
select is((select jsonb_build_object('slug', slug, 'name', name, 'domain', domain) from public.brands where id = pg_temp.b()),
  jsonb_build_object('slug', 'cont-demo', 'name', 'Cont Demo', 'domain', 'cont-demo.example'), 'R2: același brand (același id), cu numele nou');
select is((select pg_temp.others(pg_temp.t()) from others_before limit 1), (select fp from others_before), 'R3: niciun rând al altui client nu s-a schimbat');
select is((select domain from public.brands where id = '20000000-0000-0000-0000-000000000011'), 'aspirina-reala.test', 'R3: … nici cel care conține același cuvânt');
select is(pg_temp.old_name(pg_temp.t()), (select 'mentions=' || mentions from counts_before),
  'R4: după trecere, numele vechi mai e doar în textul mențiunilor, pe care îl rescrie generatorul');
select is((select count(*) from public.web_daily where tenant_id = pg_temp.t()), 0::bigint, 'R4: traficul zilnic e golit, ca rularea următoare să rescrie tot istoricul');
select is((select jsonb_build_object('mentions', (select count(*) from public.mentions where tenant_id = pg_temp.t()),
                                     'answers', (select count(*) from public.ai_answers where tenant_id = pg_temp.t()),
                                     'insights', (select count(*) from public.insights where tenant_id = pg_temp.t()),
                                     'members', (select count(*) from public.memberships where tenant_id = pg_temp.t()),
                                     'reviews', (select count(*) from public.mention_reviews where tenant_id = pg_temp.t()))),
  (select jsonb_build_object('mentions', mentions, 'answers', answers, 'insights', insights, 'members', members, 'reviews', reviews) from counts_before),
  'R4: mențiunile, răspunsurile AI, analizele, membrii și etichetele puse de oameni rămân');
select is(private.demo_rename_from_aspirina(), null, 'R5: a doua oară nu mai are ce face');

-- Rularea următoare a fluxului zilnic: contul fără trafic = tot istoricul de scris.
select tests.authenticate_as_service_role();
create temporary table setup2 on commit drop as select public.demo_setup() as r;
select is((select r - 'admins' from setup2), jsonb_build_object('status', 'ok', 'created', false, 'tenant_id', pg_temp.t(), 'brand_id', pg_temp.b(), 'data_from', null, 'data_through', null),
  'R6: pregătirea găsește același cont, fără date de trafic');
select is(public.demo_generate(current_date - 7, current_date - 1) ->> 'status', 'ok', 'R6: generarea rescrie zilele cerute');
reset role;
select is(pg_temp.old_name(pg_temp.t()), '', 'R7: după rescriere, niciun rând demonstrativ nu mai conține numele vechi');
select is((select count(*) from public.mentions where tenant_id = pg_temp.t() and text not like '%Cont Demo%'), 0::bigint, 'R7: textul mențiunilor e rescris, și la cele deja verificate');
select is((select count(*) from public.web_daily where tenant_id = pg_temp.t() and date = current_date - 1) > 0, true, 'R7: traficul e din nou scris');
select is((select count(*) from public.social_daily where tenant_id = pg_temp.t() and account_id like '%aspirina%'), 0::bigint, 'R7: conturile sociale vechi au dispărut');
select is((select pg_temp.others(pg_temp.t()) from others_before limit 1), (select fp from others_before), 'R8: nici rescrierea nu atinge alt client');

select * from finish();
rollback;
