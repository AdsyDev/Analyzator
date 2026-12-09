-- Decizia BV: `brand_setup_gaps`, lista „De configurat” din ecranul „Starea datelor”. Date SINTETICE, doar aici.
-- T1 = 1000…0001 · brand 1A = 2000…0011 · 1B = …0012 · T2 = 1000…0002 · brand 2A = 2000…0021
-- admin T1 = 3000…01 · strategist T1 (acces 1A) = …02 · account T1 (acces 1B) = …03 · client T1 (acces 1A) = …04
-- client fără acces = …05 · admin T2 = …11
-- Seed: fiecare brand are setul v1 (din 2026-10-01) cu „Competitor 1”, „Competitor 2”, „Competitor 3”, fără cuvinte și fără
-- profiluri declarate; nimic urmărit și niciun rând de trafic.
begin;
-- „Azi” al testului e ziua din Europe/Bucharest, ca al funcției (regula 9).
set local timezone = 'Europe/Bucharest';
create extension if not exists pgtap with schema extensions;
select * from no_plan();

create function pg_temp.t(p_back integer default 0) returns date language sql as $$ select (now() at time zone 'Europe/Bucharest')::date - p_back $$;
create function pg_temp.g(p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$ select public.brand_setup_gaps(p_brand) $$;
-- Elementele unui cod (și ale unei dimensiuni), în ordinea din răspuns.
create function pg_temp.items(p_code text, p_dimension text default null, p_brand uuid default '20000000-0000-0000-0000-000000000011') returns jsonb language sql as $$
  select coalesce(jsonb_agg(i order by ord), '[]'::jsonb)
  from jsonb_array_elements(pg_temp.g(p_brand) -> 'items') with ordinality x(i, ord)
  where i ->> 'code' = p_code and (p_dimension is null or i ->> 'dimension' = p_dimension)
$$;
create function pg_temp.codes(p_brand uuid default '20000000-0000-0000-0000-000000000011') returns text[] language sql as $$
  select coalesce(array_agg((i ->> 'code') || coalesce(':' || (i ->> 'dimension'), '') order by ord), '{}')
  from jsonb_array_elements(pg_temp.g(p_brand) -> 'items') with ordinality x(i, ord)
$$;

insert into public.source_connections (id, tenant_id, brand_id, provider, external_account_id) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'planable', 'ws-1a'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000012', 'planable', 'ws-1b');

create function pg_temp.tracker(p_source text, p_id text, p_label text, p_name text default null, p_to date default pg_temp.t(),
                                p_brand uuid default '20000000-0000-0000-0000-000000000011') returns void language sql as $$
  insert into public.competitor_trackers (tenant_id, brand_id, source, external_id, label, display_name, covered_from, covered_to, complete, last_seen_at, source_id)
  select b.tenant_id, b.id, p_source, p_id, p_label, p_name, p_to - 40, p_to, true, now(),
         case b.id when '20000000-0000-0000-0000-000000000011' then '50000000-0000-0000-0000-0000000000a1'::uuid else '50000000-0000-0000-0000-0000000000b1'::uuid end
  from public.brands b where b.id = p_brand
$$;
create function pg_temp.web(p_back integer, p_sessions numeric) returns void language sql as $$
  insert into public.web_daily (tenant_id, brand_id, date, channel_group, source_medium, landing_page, landing_page_md5, sessions, source_id, collected_at, payload_hash, source_timezone, schema_version)
  values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.t(p_back), 'Direct', '(direct) / (none)', '/', md5('/'), p_sessions,
          '50000000-0000-0000-0000-000000000011', now(), repeat('a', 64), 'Europe/Bucharest', 'test')
$$;

-- ===== G1. Seed: set fără nimic urmărit, fără trafic ==================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.g() -> 'competitor_set', jsonb_build_object('version', 1, 'effective_from', '2026-10-01', 'members', 3), 'G1: setul în vigoare, cu numărul de competitori');
select is(pg_temp.codes(), array['competitor_tracking_missing:listening', 'competitor_tracking_missing:social'],
  'G1: setul există, dar nu se urmărește nimic: câte un element pe dimensiune, nu câte unul pe competitor');
select is((pg_temp.g() ->> 'as_of')::date, pg_temp.t(), 'G1: azi, la București');
select is(pg_temp.g() -> 'window', jsonb_build_object('from', pg_temp.t(28), 'to', pg_temp.t(1), 'days', 28), 'G1: aceeași fereastră ca în starea datelor');
reset role;

-- ===== G2. Cuvinte și profiluri urmărite ==============================================================================================

-- Mențiuni: „Competitor 1” e găsit după nume (fără diferență de majuscule și spații); „alt brand” nu e al nimănui;
-- „vechi” nu mai e citit de 30 de zile.
select pg_temp.tracker('planable_listening', 'k1', '  COMPETITOR 1 ');
select pg_temp.tracker('planable_listening', 'k9', 'alt brand');
select pg_temp.tracker('planable_listening', 'k8', 'vechi', null, pg_temp.t(30));
-- Profiluri: „Competitor 1” după numele afișat (cu diacritice și spații ignorate); două profiluri „altcineva” nelegate,
-- unul cu zile colectate pe Instagram, unul fără nicio zi.
select pg_temp.tracker('planable_competitors', 'sp1', 'competitor_1_official', 'Competitor  1');
select pg_temp.tracker('planable_competitors', 'sp9', 'altcineva', 'Alt brand');
select pg_temp.tracker('planable_competitors', 'sp8', 'altcineva', 'Alt brand');
select pg_temp.tracker('planable_competitors', 'sp7', 'vechi_profil', 'Vechi', pg_temp.t(30));
insert into public.competitor_social_daily (tenant_id, brand_id, platform, profile_id, is_own, handle, display_name, date, followers, posts, engagement,
                                            source_id, collected_at, payload_hash, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 'instagram', 'sp9', false, 'altcineva', 'Alt brand', pg_temp.t(1), 10, 1, 1,
        '50000000-0000-0000-0000-0000000000a1', now(), repeat('d', 64), 't');

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.codes(), array['tracker_unmatched:listening', 'tracker_unmatched:social', 'tracker_unmatched:social',
                                 'competitor_untracked:listening', 'competitor_untracked:social', 'competitor_untracked:listening', 'competitor_untracked:social'],
  'G2: ordinea: întâi ce e urmărit și nelegat (mențiuni, apoi social), apoi competitorii fără nimic urmărit, pe competitor');
select is(pg_temp.items('tracker_unmatched', 'listening'),
  jsonb_build_array(jsonb_build_object('code', 'tracker_unmatched', 'dimension', 'listening', 'label', 'alt brand', 'display_name', null, 'platform', null)),
  'G2: cuvântul nelegat e numit; cel găsit după nume și cel necitit de 30 de zile nu apar');
select is(pg_temp.items('tracker_unmatched', 'social'),
  jsonb_build_array(
    jsonb_build_object('code', 'tracker_unmatched', 'dimension', 'social', 'label', 'altcineva', 'display_name', 'Alt brand', 'platform', 'instagram'),
    jsonb_build_object('code', 'tracker_unmatched', 'dimension', 'social', 'label', 'altcineva', 'display_name', 'Alt brand', 'platform', null)),
  'G2: profilurile nelegate, cu rețeaua lor când are zile colectate (altfel null, nu ghicită)');
select is(pg_temp.items('competitor_untracked', 'listening'),
  jsonb_build_array(
    jsonb_build_object('code', 'competitor_untracked', 'dimension', 'listening', 'member', jsonb_build_object('label', 'C2', 'name', 'Competitor 2'), 'looked_for', jsonb_build_array('Competitor 2')),
    jsonb_build_object('code', 'competitor_untracked', 'dimension', 'listening', 'member', jsonb_build_object('label', 'C3', 'name', 'Competitor 3'), 'looked_for', jsonb_build_array('Competitor 3'))),
  'G2: competitorii fără cuvânt urmărit, cu eticheta din Competiție și cu ce s-a căutat');
select is((select jsonb_agg(i -> 'member' ->> 'label') from jsonb_array_elements(pg_temp.items('competitor_untracked', 'social')) i), '["C2", "C3"]'::jsonb,
  'G2: și cei fără profil urmărit');

-- Aceeași regulă ca în Competiție: un competitor e în listă exact când celula lui e „unavailable”.
create temporary table comp as
select r ->> 'key' as row_key, g ->> 'dimension' as dimension, c.key as member_id, c.value ->> 'status' as status
from jsonb_array_elements(public.brand_competition('20000000-0000-0000-0000-000000000011', pg_temp.t(19), pg_temp.t()) -> 'groups') g,
     jsonb_array_elements(g -> 'rows') r, jsonb_each(r -> 'cells') c
where (g ->> 'dimension', r ->> 'key') in (('listening', 'mentions_count'), ('social', 'social_cadence'));
grant select on comp to authenticated;
select is(
  (select jsonb_agg(m.name order by m.sort_order, m.name) from comp c join public.competitor_set_members m on m.id::text = c.member_id
   where c.dimension = 'listening' and c.status = 'unavailable'),
  (select jsonb_agg(i -> 'member' ->> 'name') from jsonb_array_elements(pg_temp.items('competitor_untracked', 'listening')) i),
  'G3: mențiuni: lista și matricea din Competiție spun același lucru');
select is(
  (select jsonb_agg(m.name order by m.sort_order, m.name) from comp c join public.competitor_set_members m on m.id::text = c.member_id
   where c.dimension = 'social' and c.status = 'unavailable'),
  (select jsonb_agg(i -> 'member' ->> 'name') from jsonb_array_elements(pg_temp.items('competitor_untracked', 'social')) i),
  'G3: social: la fel');
select is((select count(*)::int from comp where dimension = 'listening' and status = 'unavailable'), 2, 'G3: iar comparația chiar are ce compara (sanity)');
reset role;

-- ===== G4. O versiune nouă a setului, cu cuvinte și profiluri declarate ================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select lives_ok($$ select * from public.create_competitor_set_version('20000000-0000-0000-0000-000000000011', current_date, 'BV',
  '[{"name":"Competitor 1","domain":"competitor1.test","listening_keywords":["Alt Brand"],"social_handles":["altcineva"]},
    {"name":"Competitor 2"}]') $$, 'G4: versiune nouă, în vigoare de azi; Competitor 2 nu are domeniu');
select is(pg_temp.g() -> 'competitor_set' ->> 'version', '2', 'G4: lista judecă setul în vigoare azi');
select is(pg_temp.g() -> 'competitor_set' ->> 'members', '2', 'G4: cu membrii lui');
select is(pg_temp.items('tracker_unmatched', 'listening') -> 0 ->> 'label', '  COMPETITOR 1 ',
  'G4: cuvintele declarate înlocuiesc numele: cuvântul „competitor 1” nu mai e al nimănui, iar „alt brand” e legat');
select is(jsonb_array_length(pg_temp.items('tracker_unmatched', 'listening')), 1, 'G4: doar acela');
select is((select jsonb_agg(i ->> 'label' order by i ->> 'label') from jsonb_array_elements(pg_temp.items('tracker_unmatched', 'social')) i), '["competitor_1_official"]'::jsonb,
  'G4: profilurile „altcineva” sunt acum ale lui Competitor 1; cel găsit înainte după nume rămâne nelegat');
select is((select jsonb_agg((i ->> 'dimension') || ' ' || (i -> 'member' ->> 'label')) from jsonb_array_elements(pg_temp.items('competitor_untracked')) i),
  '["listening C2", "social C2"]'::jsonb, 'G4: Competitor 2 rămâne fără nimic urmărit');

-- BW: competitor fără domeniu. În seed toți au domeniu, deci până aici elementul nu a apărut.
select is(pg_temp.items('competitor_no_domain'),
  jsonb_build_array(jsonb_build_object('code', 'competitor_no_domain', 'member', jsonb_build_object('label', 'C2', 'name', 'Competitor 2'))),
  'G4 (BW): competitorul fără domeniu apare o dată, cu eticheta din Competiție; cel cu domeniu nu');
select is((pg_temp.codes())[array_length(pg_temp.codes(), 1)], 'competitor_no_domain', 'G4 (BW): după competitorii fără nimic urmărit');
-- Aceeași regulă ca în Competiție: în listă exact când mention rate-ul lui e „unavailable” din lipsa domeniului.
select is(
  (select jsonb_agg(m.name order by m.sort_order, m.name)
   from jsonb_array_elements(public.brand_competition('20000000-0000-0000-0000-000000000011', pg_temp.t(19), pg_temp.t()) -> 'groups') g,
        jsonb_array_elements(g -> 'rows') r, jsonb_each(r -> 'cells') c
   join public.competitor_set_members m on m.id::text = c.key
   where g ->> 'dimension' = 'ai' and r ->> 'key' = 'ai_mention_rate'
     and c.value ->> 'reason' = 'Competitorul nu are domeniu în setul de competitori.'),
  (select jsonb_agg(i -> 'member' ->> 'name') from jsonb_array_elements(pg_temp.items('competitor_no_domain')) i),
  'G4 (BW): lista și celula de mention rate din Competiție spun același lucru');
reset role;

-- ===== G5. GA4 fără evenimente cheie ================================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.items('no_key_events'), '[]'::jsonb, 'G5: fără trafic măsurat, lipsa evenimentelor cheie nu e o problemă de configurare');
reset role;
select pg_temp.web(40, 50);  -- în afara ferestrei
select pg_temp.web(3, 0);    -- zi cu rânduri, fără sesiuni
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.items('no_key_events'), '[]'::jsonb, 'G5: nici cu trafic doar în afara ferestrei sau cu zero sesiuni');
reset role;
select pg_temp.web(1, 20);
select pg_temp.web(2, 30);
insert into public.web_key_events (tenant_id, brand_id, date, event_name, key_events, source_id, collected_at, payload_hash, source_timezone, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.t(40), 'purchase', 3, '50000000-0000-0000-0000-000000000011', now(), repeat('b', 64), 'Europe/Bucharest', 'test');
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.items('no_key_events'), jsonb_build_array(jsonb_build_object('code', 'no_key_events', 'sessions_days', 2)),
  'G5: trafic în fereastră și niciun eveniment cheie în fereastră → de configurat, cu zilele cu sesiuni');
select is((pg_temp.codes())[array_length(pg_temp.codes(), 1)], 'no_key_events', 'G5: la sfârșitul listei');
reset role;
insert into public.web_key_events (tenant_id, brand_id, date, event_name, key_events, source_id, collected_at, payload_hash, source_timezone, schema_version)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', pg_temp.t(2), 'purchase', 1, '50000000-0000-0000-0000-000000000011', now(), repeat('c', 64), 'Europe/Bucharest', 'test');
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.items('no_key_events'), '[]'::jsonb, 'G5: o singură zi cu evenimente cheie în fereastră și elementul dispare');
reset role;

-- ===== G6. Brand fără set de competitori ==============================================================================================

delete from public.competitor_set_members where brand_id = '20000000-0000-0000-0000-000000000012';
delete from public.competitor_sets where brand_id = '20000000-0000-0000-0000-000000000012';
select pg_temp.tracker('planable_listening', 'kb1', 'ceva', null, pg_temp.t(), '20000000-0000-0000-0000-000000000012');
select pg_temp.tracker('planable_listening', 'kb2', 'vechi', null, pg_temp.t(30), '20000000-0000-0000-0000-000000000012');
select tests.authenticate_as('30000000-0000-0000-0000-000000000001');
select is(pg_temp.g('20000000-0000-0000-0000-000000000012') -> 'competitor_set', 'null'::jsonb, 'G6: fără set în vigoare: null');
select is(pg_temp.g('20000000-0000-0000-0000-000000000012') -> 'items',
  jsonb_build_array(jsonb_build_object('code', 'no_competitor_set', 'tracked_keywords', 1, 'tracked_profiles', 0)),
  'G6: un singur element, cu ce se urmărește deja acum (cuvântul necitit de 30 de zile nu se numără); niciun element pe competitori');
select is((select count(*)::int from jsonb_array_elements(pg_temp.g() -> 'items') i where i ->> 'label' in ('ceva', 'vechi')), 0,
  'G6: cuvintele lui 1B nu apar la 1A (același client, alt brand)');
reset role;

-- ===== Accesul: doar echipa agenției cu acces la brand ================================================================================

select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select lives_ok($$ select public.brand_setup_gaps('20000000-0000-0000-0000-000000000011') $$, 'A1: strategistul cu acces la 1A vede lista');
select throws_ok($$ select public.brand_setup_gaps('20000000-0000-0000-0000-000000000012') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A1: dar nu pe a brandului 1B');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000003');
select is(public.brand_setup_gaps('20000000-0000-0000-0000-000000000012') -> 'items' -> 0 ->> 'code', 'no_competitor_set', 'A2: account-ul cu acces la 1B o vede pe a lui 1B');
select throws_ok($$ select public.brand_setup_gaps('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A2: și nu pe a lui 1A');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select throws_ok($$ select public.brand_setup_gaps('20000000-0000-0000-0000-000000000011') $$, '42501', 'Lista „De configurat” este disponibilă doar echipei agenției',
  'A3: clientul cu acces la brand este refuzat');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000005');
select throws_ok($$ select public.brand_setup_gaps('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A4: clientul fără acces la brand');
reset role;
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_setup_gaps('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A5: administratorul altui client');
select is(pg_temp.codes('20000000-0000-0000-0000-000000000021'), array['competitor_tracking_missing:listening', 'competitor_tracking_missing:social'],
  'A5: iar brandul lui nu vede cuvintele, profilurile și traficul clientului T1');
reset role;
select throws_ok($$ select public.brand_setup_gaps('20000000-0000-0000-0000-000000000011') $$, '42501', 'Nu ai acces la acest spațiu de brand', 'A6: fără utilizator autentificat');

select is((select prosecdef from pg_proc where proname = 'brand_setup_gaps'), false, 'A7: SECURITY INVOKER');
select is(has_function_privilege('anon', 'public.brand_setup_gaps(uuid)', 'execute'), false, 'A7: anon nu o poate executa');
select is((select provolatile from pg_proc where proname = 'brand_setup_gaps'), 's', 'A7: stable (nu scrie nimic)');

select * from finish();
rollback;
