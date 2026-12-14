-- Decizia CF: SEOmonitor iese din produs; pozițiile vor veni din SE Ranking, răspunsurile AI din SE Visible.
-- Ce se verifică: registrul numește sursele noi; istoricul deja colectat rămâne vizibil fără nicio conexiune (arhivă);
-- arhiva nu aprinde alarme („întârziat”, „nu răspunde”, alertă la scădere bruscă); conexiunile vechi se arhivează, iar
-- tokenurile lor dispar din Vault; nimic din datele colectate nu se șterge. Date SINTETICE, doar aici.
-- T1 = 1000…0001 · brand 1A = 2000…0011 (seranking …0061, sevisible …0071) · T2 = 1000…0002 · brand 2A = 2000…0021 · 2B = …0022
-- admin T1 = 3000…01 · client T1 (acces 1A) = …04 · admin T2 = …11
begin;
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.t(p_back integer default 0) returns date language sql as $$ select (now() at time zone 'Europe/Bucharest')::date - p_back $$;
-- Lunea săptămânii de acum p_back săptămâni: w(1) = ultima săptămână încheiată.
create function pg_temp.w(p_back integer default 1) returns date language sql as $$
  select date_trunc('week', (now() at time zone 'Europe/Bucharest')::date::timestamp)::date - 7 * p_back
$$;
create function pg_temp.ch(p_key text, p_brand uuid) returns jsonb language sql as $$
  select c from jsonb_array_elements(public.brand_data_status(p_brand) -> 'channels') c where c ->> 'key' = p_key
$$;
create function pg_temp.issues(p_brand uuid) returns jsonb language sql as $$ select public.brand_data_status(p_brand) -> 'issues' $$;
create function pg_temp.fresh(p_brand uuid, p_source text, p_col text) returns text language plpgsql as $$
declare v text;
begin
  execute format('select %I::text from public.source_freshness where brand_id = $1 and source = $2', p_col) into v using p_brand, p_source;
  return v;
end $$;

-- ===== R. Registrul =====================================================================================================================

select results_eq(
  $$ select metric_key::text collate "C", primary_source from public.metric_definitions_current
     where primary_source in ('seomonitor', 'seranking', 'sevisible') order by 1 $$,
  $$ values ('ai_mention_rate'::text collate "C", 'sevisible'), ('ai_overviews_mention_rate', 'sevisible'), ('ai_owned_citation_rate', 'sevisible'),
            ('ai_recommendation_rate', 'sevisible'), ('ai_sov', 'sevisible'), ('ai_valid_answers', 'sevisible'),
            ('seomonitor_keywords_top10', 'seranking'), ('seomonitor_keywords_top3', 'seranking'),
            ('seomonitor_visibility', 'seranking'), ('seomonitor_visibility_latest', 'seranking') $$,
  'R1: pozițiile au sursa seranking, răspunsurile AI sevisible; nicio definiție curentă pe sursa oprită');
select is((select count(*)::int from public.metric_definitions where primary_source = 'seomonitor'), 28,
  'R1: versiunile vechi rămân în registru, cu sursa lor (istoric)');
select is_empty(
  $$ select n.metric_key from public.metric_definitions_current n
     join public.metric_definitions o on o.metric_key = n.metric_key and o.version = n.version - 1
     where n.primary_source in ('seranking', 'sevisible')
       and (to_jsonb(n) - '{version,primary_source,valid_from,created_at}'::text[]) <> (to_jsonb(o) - '{version,primary_source,valid_from,created_at}'::text[]) $$,
  'R1: versiunea nouă diferă de precedenta doar prin sursă: formula, unitatea, agregarea și textele sunt aceleași');

-- ===== A. Arhiva rămâne vizibilă fără conexiune ==========================================================================================

-- 2A nu are nicio conexiune la sursele noi. Conexiunea veche a clientului T2, deja arhivată, e doar proveniența rândurilor.
insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id, status)
values ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000002', null, 'seomonitor', 'acc-t2-cf', 'archived');

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is(public.brand_rank_distribution('20000000-0000-0000-0000-000000000021', pg_temp.w(3), pg_temp.w(3) + 6, 'desktop'), '{"connected": false}'::jsonb,
  'A1: fără conexiune și fără date, pozițiile sunt „neconectate”');
select is(public.brand_ai_engines('20000000-0000-0000-0000-000000000021', pg_temp.w(3), pg_temp.w(3) + 6, null, null), '{"connected": false}'::jsonb,
  'A1: la fel răspunsurile AI');
reset role;

-- Istoric: un cuvânt în Top 10 în fiecare zi a săptămânii w(3), nimic după; două răspunsuri AI în aceeași săptămână.
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000c1', '9', '9001', 'cuvânt de arhivă', false, 500, 'active', now(), repeat('a', 64), 't');
insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, url, rank, rank_status, keyword_status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version, window_days)
select '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000c1', '9', '9001', 'desktop', pg_temp.w(3) + g, '2a.test', null, 4, 'ranked', 'active', '7', 1, now(), repeat('a', 64), 't', 1
from generate_series(0, 6) g;
insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, keyword_id, crawl_at, my_brand_present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
values
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000c1', '9', 'openai', 'ai_search', 'cf1', pg_temp.w(3) + 2, true, 'brand_present', '7', 1, now(), repeat('c', 64), 't'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000c1', '9', 'gemini', 'ai_search', 'cf1', pg_temp.w(3) + 2, false, 'brand_absent', '7', 1, now(), repeat('c', 64), 't');
-- Ultimele două colectări ale sursei vechi au eșuat (ca înaintea opririi): nu au voie să umbrească arhiva.
insert into public.sync_runs (tenant_id, brand_id, source_connection_id, source, period_start, period_end, status, rows_written, errors, started_at, finished_at, created_at)
select '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', '50000000-0000-0000-0000-0000000000c1', 'seomonitor', pg_temp.t(35), pg_temp.t(1), 'failed', 0,
       '[{"code":"http_401"}]', now() - make_interval(days => d), now() - make_interval(days => d), now() - make_interval(days => d)
from (values (4), (5)) x (d);

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is(public.brand_rank_distribution('20000000-0000-0000-0000-000000000021', pg_temp.w(3), pg_temp.w(3) + 6, 'desktop') ->> 'connected', 'true',
  'A2: cu date deja colectate, pozițiile rămân vizibile fără nicio conexiune activă');
select is(public.brand_search_keywords('20000000-0000-0000-0000-000000000021', pg_temp.w(3), pg_temp.w(3) + 6, null) #>> '{keywords,0,keyword}', 'cuvânt de arhivă',
  'A2: cu cuvintele și pozițiile lor');
select is(public.brand_ai_engines('20000000-0000-0000-0000-000000000021', pg_temp.w(3), pg_temp.w(3) + 6, null, null) ->> 'connected', 'true',
  'A2: la fel răspunsurile AI');
select is(public.brand_ai_trends('20000000-0000-0000-0000-000000000021', pg_temp.w(3), pg_temp.w(3) + 6, null, null) ->> 'connected', 'true',
  'A2: și evoluția lor');
select is((public.brand_metrics('20000000-0000-0000-0000-000000000021', array['seomonitor_keywords_top10'], pg_temp.w(3), pg_temp.w(3) + 6, 'custom', 'desktop') #>> '{data,0,value}')::numeric, 1::numeric,
  'A3: indicatorul din arhivă are valoare pe perioada lui');
select is(public.brand_metrics('20000000-0000-0000-0000-000000000021', array['seomonitor_keywords_top10'], pg_temp.w(3), pg_temp.w(3) + 6, 'custom', 'desktop') #>> '{data,0,status}', 'ok',
  'A3: cu starea „ok”: rulările eșuate ale sursei oprite nu îl marchează ca eroare');
select is(public.brand_metrics('20000000-0000-0000-0000-000000000021', array['seomonitor_keywords_top10'], pg_temp.w(1), pg_temp.w(1) + 6, 'custom', 'desktop') #>> '{data,0,value}', null,
  'A3: după oprire nu există valoare (null, nu zero)');
select is(public.brand_metric_trends('20000000-0000-0000-0000-000000000021', array['seomonitor_keywords_top10'], pg_temp.w(3), pg_temp.w(3) + 6, 'desktop') #>> '{0,status}', 'ok',
  'A3: seria zilnică din arhivă se desenează');
select is(public.brand_rank_distribution('20000000-0000-0000-0000-000000000022', pg_temp.w(3), pg_temp.w(3) + 6, 'desktop'), '{"connected": false}'::jsonb,
  'A4: arhiva lui 2A nu conectează alt brand al aceluiași client');
reset role;

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.brand_rank_distribution('20000000-0000-0000-0000-000000000021', current_date - 30, current_date - 1, 'desktop') $$, '42501', null,
  'A4: administratorul altui client nu citește arhiva lui 2A');
select throws_ok($$ select public.brand_ai_engines('20000000-0000-0000-0000-000000000021', current_date - 30, current_date - 1, null, null) $$, '42501', null,
  'A4: nici răspunsurile AI');
reset role;

-- ===== S. Starea surselor: neconectat, fără alarme ======================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select state || ' ' || reason from public.source_status where brand_id = '20000000-0000-0000-0000-000000000021' and source = 'seranking'), 'not_connected no_connection',
  'S1: pozițiile fără proiect legat: neconectate, cu motivul');
select is((select data_as_of from public.source_status where brand_id = '20000000-0000-0000-0000-000000000021' and source = 'seranking'), pg_temp.w(3) + 6,
  'S1: ultima zi din arhivă rămâne vizibilă');
select is((select data_as_of from public.source_status where brand_id = '20000000-0000-0000-0000-000000000021' and source = 'sevisible'), pg_temp.w(3) + 2,
  'S1: la fel ultima măsurare AI validă');
select is(pg_temp.ch('rank', '20000000-0000-0000-0000-000000000021') ->> 'state', 'not_connected', 'S2: în „Starea datelor”, pozițiile sunt de conectat, nu „întârziate”');
select is(pg_temp.ch('ai', '20000000-0000-0000-0000-000000000021') ->> 'state', 'not_connected', 'S2: la fel răspunsurile AI');
select is((pg_temp.ch('rank', '20000000-0000-0000-0000-000000000021') ->> 'data_as_of')::date, pg_temp.w(3) + 6, 'S2: cu data până la care există istoric');
select is((pg_temp.ch('rank', '20000000-0000-0000-0000-000000000021') ->> 'consecutive_failures')::int, 0, 'S2: eșecurile sursei oprite nu se numără pe canal');
select is_empty(
  $$ select i from jsonb_array_elements(pg_temp.issues('20000000-0000-0000-0000-000000000021')) i
     where i ->> 'code' in ('failing', 'delayed', 'last_run_failed', 'last_run_partial', 'no_data', 'ai_engines_missing') and i ->> 'key' in ('rank', 'ai') $$,
  'S2: nicio alarmă pentru poziții sau AI: nici „nu răspunde”, nici „întârziat”');
select is(pg_temp.fresh('20000000-0000-0000-0000-000000000021', 'seranking', 'archive_only'), 'true', 'S3: prospețimea spune că e doar arhivă');
select is(pg_temp.fresh('20000000-0000-0000-0000-000000000021', 'sevisible', 'archive_only'), 'true', 'S3: la fel pentru răspunsurile AI');
select is(pg_temp.fresh('20000000-0000-0000-0000-000000000022', 'seranking', 'archive_only'), 'false', 'S3: un brand fără date nu are arhivă');
select is_empty($$ select 1 from public.source_freshness where source = 'seomonitor' $$, 'S3: sursa oprită nu mai apare în prospețime');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.fresh('20000000-0000-0000-0000-000000000011', 'seranking', 'archive_only'), 'false', 'S3: cu proiectul legat (1A), nu e arhivă');
reset role;

-- Legarea proiectului nou scoate brandul din starea de arhivă.
insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id)
values ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000021', 'seranking', 'site-2a-cf');
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is(pg_temp.fresh('20000000-0000-0000-0000-000000000021', 'seranking', 'archive_only'), 'false', 'S4: după legarea proiectului SE Ranking nu mai e doar arhivă');
select is((select reason from public.source_status where brand_id = '20000000-0000-0000-0000-000000000021' and source = 'seranking'), 'credential_missing',
  'S4: mai lipsește cheia clientului');
reset role;
insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id, credential_status, vault_secret_id)
values ('50000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000002', null, 'seranking_account', 'sr-t2-cf', 'valid', gen_random_uuid());
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is((select connected::text || ' ' || state from public.source_status where brand_id = '20000000-0000-0000-0000-000000000021' and source = 'seranking'), 'true stale',
  'S4: cu cheia clientului, sursa e conectată; istoricul vechi apare ca vechi până la prima colectare');
select is((select connected::text from public.source_status where brand_id = '20000000-0000-0000-0000-000000000021' and source = 'sevisible'), 'false',
  'S4: aceeași cheie nu conectează singură răspunsurile AI: lipsește proiectul SE Visible');
reset role;

-- ===== D. Oprirea nu aprinde alerta de scădere bruscă ====================================================================================

-- 1A: un cuvânt în Top 10 toată săptămâna w(2), nimic în w(1) (colectarea s-a oprit).
insert into public.keywords (tenant_id, brand_id, source_id, campaign_id, keyword_id, keyword, is_branded, search_volume, status, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '9002', 'alt cuvânt', false, 500, 'active', now(), repeat('a', 64), 't');
insert into public.rank_observations (tenant_id, brand_id, source_id, campaign_id, keyword_id, device, date, domain, url, rank, rank_status, keyword_status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version, window_days)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', '9002', 'desktop', pg_temp.w(2) + g, '1a.test', null, 3, 'ranked', 'active', '7', 1, now(), repeat('a', 64), 't', 1
from generate_series(0, 6) g;
select tests.authenticate_as_service_role();
select is_empty(
  $$ select c from jsonb_array_elements(public.metric_drop_candidates(30, pg_temp.w(1), 0) -> 'candidates') c
     where c ->> 'metric_key' in ('seomonitor_keywords_top10', 'seomonitor_visibility_latest', 'ai_sov', 'ai_mention_rate') $$,
  'D1: o săptămână fără colectare nu e o scădere: nicio alertă pe poziții sau pe AI');
reset role;

-- ===== C. Conexiunile vechi: arhivate, fără token ========================================================================================

create temporary table sec on commit drop as select vault.create_secret('TOKEN-CF-SINTETIC', 'source_connection:50000000-0000-0000-0000-0000000000c4') as id;
insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id, credential_status, vault_secret_id)
select '50000000-0000-0000-0000-0000000000c4', '10000000-0000-0000-0000-000000000002', null, 'seomonitor', 'acc-t2-cf-activ', 'valid', sec.id from sec;
create temporary table before_retire on commit drop as
  select (select count(*) from public.rank_observations) as ranks, (select count(*) from public.ai_answers) as answers,
         (select count(*) from public.sync_runs where source = 'seomonitor') as runs, (select count(*) from public.source_connections) as conns;

select ok(private.retire_seomonitor_connections() >= 1, 'C1: conexiunile active la sursa oprită se arhivează');
select is((select status::text || ' ' || credential_status || ' ' || (vault_secret_id is null) from public.source_connections where id = '50000000-0000-0000-0000-0000000000c4'),
  'archived missing true', 'C1: arhivată, fără cheie');
select is((select count(*) from vault.secrets where id = (select id from sec)), 0::bigint, 'C1: tokenul ei a dispărut din Vault');
select is_empty($$ select 1 from public.source_connections where provider = 'seomonitor' and (status <> 'archived' or vault_secret_id is not null) $$,
  'C1: nu rămâne nicio conexiune activă sau cu token la sursa oprită');
select is((select count(*) from public.source_connections where provider <> 'seomonitor' and status = 'archived'), 0::bigint, 'C1: nicio altă conexiune nu e atinsă');
select is((select (select count(*) from public.rank_observations) = ranks and (select count(*) from public.ai_answers) = answers
                  and (select count(*) from public.sync_runs where source = 'seomonitor') = runs and (select count(*) from public.source_connections) = conns from before_retire),
  true, 'C2: nimic nu se șterge: pozițiile, răspunsurile, rulările vechi și conexiunile rămân');
select is(private.retire_seomonitor_connections(), 0, 'C2: a doua rulare nu mai are ce schimba');
select ok(not has_function_privilege('authenticated', 'private.retire_seomonitor_connections()', 'execute'), 'C3: authenticated nu o poate rula');
select ok(not has_function_privilege('anon', 'private.retire_seomonitor_connections()', 'execute'), 'C3: nici anon');
select ok(not has_function_privilege('service_role', 'private.retire_seomonitor_connections()', 'execute'), 'C3: nici service_role');

-- Arhiva rămâne vizibilă și după arhivarea conexiunilor.
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select is(public.brand_ai_engines('20000000-0000-0000-0000-000000000021', pg_temp.w(3), pg_temp.w(3) + 6, null, null) ->> 'connected', 'true',
  'C4: istoricul rămâne în pagini și după arhivarea conexiunii vechi');
reset role;

select * from finish();
rollback;
