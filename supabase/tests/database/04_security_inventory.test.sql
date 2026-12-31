-- Gărzi de inventar: pică dacă apare un obiect nou care ar putea ocoli izolarea.
-- Vezi docs/security-tests.md (secțiunea A).
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- A1. RLS pe toate tabelele expuse ------------------------------------------------
select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'A1: toate tabelele din public au RLS activ'
);

-- A2. Politici explicite pentru toate cele 4 comenzi pe fiecare tabel ---------------
select is_empty(
  $$ select c.relname || ':' || cmd
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) as cmd
     where n.nspname = 'public' and c.relkind = 'r'
       and not exists (select 1 from pg_policies p
                       where p.schemaname = 'public' and p.tablename = c.relname and p.cmd = cmd) $$,
  'A2: fiecare tabel are politică explicită pe SELECT, INSERT, UPDATE, DELETE'
);

-- A3. Nicio politică permisivă true -------------------------------------------------
select is_empty(
  $$ select tablename || '.' || policyname from pg_policies
     where schemaname in ('public', 'storage')
       and (trim(qual) in ('true', '(true)') or trim(with_check) in ('true', '(true)')) $$,
  'A3: nicio politică true'
);

-- A4. Politicile se aplică doar lui authenticated (nu public/anon) --------------------
select is_empty(
  $$ select tablename || '.' || policyname from pg_policies
     where schemaname = 'public' and roles <> '{authenticated}' $$,
  'A4: toate politicile sunt restrânse la rolul authenticated'
);

-- A5. anon nu are niciun privilegiu pe tabelele din public ----------------------------
select is_empty(
  $$ select table_name || ':' || privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee in ('anon', 'PUBLIC') $$,
  'A5: anon și PUBLIC nu au privilegii pe tabele'
);
select is_empty(
  $$ select table_name || '.' || column_name from information_schema.column_privileges
     where table_schema = 'public' and grantee in ('anon', 'PUBLIC') $$,
  'A5: anon și PUBLIC nu au privilegii pe coloane'
);

-- A6. authenticated nu are TRUNCATE / REFERENCES / TRIGGER (TRUNCATE ocolește RLS) -----
select is_empty(
  $$ select table_name || ':' || privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER') $$,
  'A6: authenticated nu are TRUNCATE, REFERENCES sau TRIGGER'
);

-- A7. Coloanele de apartenență nu pot fi modificate de utilizatori -------------------
select is_empty(
  $$ select table_name || '.' || column_name from information_schema.column_privileges
     where table_schema = 'public' and grantee = 'authenticated' and privilege_type = 'UPDATE'
       and column_name in ('id', 'tenant_id', 'user_id', 'granted_by', 'created_by', 'uploaded_by',
                           'competitor_set_id', 'created_at') $$,
  'A7: tenant_id, user_id, id și coloanele de autor nu sunt actualizabile'
);
-- Referința Vault și starea credențialului se scriu doar prin set_source_token / record_source_validation.
select is_empty(
  $$ select privilege_type || ' ' || column_name from information_schema.column_privileges
     where table_schema = 'public' and table_name = 'source_connections' and grantee = 'authenticated'
       and privilege_type in ('INSERT', 'UPDATE')
       and (column_name in ('vault_secret_id', 'credential_updated_by') or column_name like 'credential_%'
            or column_name like 'last_validat%') $$,
  'A7: authenticated nu poate scrie vault_secret_id sau starea credențialului'
);
-- brand_id e actualizabil doar pe source_connections (FK compus îl ține în același tenant).
select results_eq(
  $$ select table_name::text collate "C" from information_schema.column_privileges
     where table_schema = 'public' and grantee = 'authenticated'
       and privilege_type = 'UPDATE' and column_name = 'brand_id' $$,
  $$ values ('source_connections'::text collate "C") $$,
  'A7: brand_id actualizabil doar pe source_connections'
);

-- A8. View-uri: fie niciunul, fie toate security_invoker ------------------------------
select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'v'
       and not coalesce('security_invoker=true' = any (c.reloptions), false) $$,
  'A8: orice view din public are security_invoker = true'
);

-- A9. Materialized views nu respectă RLS: interzise în schemele expuse -----------------
select is_empty(
  $$ select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'graphql_public') and c.relkind = 'm' $$,
  'A9: niciun materialized view în schemele expuse'
);

-- A10. Funcții SECURITY DEFINER --------------------------------------------------------
-- Excepție aprobată (7 oct 2026, docs/security-tests.md): funcțiile server din public, doar pentru service_role.
-- O funcție nouă în public trebuie adăugată explicit în lista de mai jos, după revizuire.
-- E10 (23 oct 2026): find_user_for_invite, grant_invited_access, tenant_people_for, doar service_role (funcția server `users`).
-- CK (31 dec 2026): is_superadmin și authorize_account_reset, doar service_role (funcția server `users`).
-- E-5 (23 oct 2026): tenant_people_for și grant_invited_access înlocuite (temporary_password, auditul user_created); aceleași nume.
-- BM (7 dec 2026): refresh_ai_daily, pregătirea totalurilor AI: SECURITY INVOKER, doar service_role (workerul), verifică și filtrează clientul și brandul.
-- AZ (4 dec 2026): brand_ai_domain_types, aceeași poartă E8 și, în plus, doar rolurile de agenție; brand_ai_cited_sources are aceeași poartă, cu `p_kind` în semnătură.
-- BA (4 dec 2026): brand_share_of_search, brand_search_split și brand_terms_status, aceeași poartă E8; brand_terms_status cere în plus un rol de agenție.
-- BB (4 dec 2026): brand_action_board și brand_annotations, aceeași poartă E8; ambele întorc doar ce îi dă RLS cititorului.
-- BD (3 dec 2026): brand_traffic_devices, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- BE (4 dec 2026): brand_mention_review_summary, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- CC (10 dec 2026): brand_mention_platforms, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- BF (4 dec 2026): brand_mention_source_types, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- BG (4 dec 2026): brand_ai_crawler_access, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- CA (10 dec 2026): demo_setup și demo_generate, clientul demonstrativ: SECURITY INVOKER, doar service_role (jobul zilnic); scriu doar în clientul marcat `is_demo` (private.demo_require).
-- BZ (10 dec 2026): brand_metric_change_driver, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp); metric_drop_candidates, SECURITY INVOKER, doar service_role (workerul de alerte), dă explicit clientul și brandul fiecărui calcul.
-- BV (9 dec 2026): brand_setup_gaps, aceeași poartă ca brand_data_status (SECURITY INVOKER, has_brand_access în corp, doar rolurile de agenție).
-- AY (3 dec 2026): brand_data_status, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp) și, în plus, doar rolurile de agenție (has_brand_role).
-- AQ (3 dec 2026): brand_social_followers și brand_social_timing, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- AR (3 dec 2026): brand_paid_breakdown, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- AS (3 dec 2026): brand_competition_channels, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- AT (3 dec 2026): brand_insights_summary și brand_portfolio_status, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- AP (3 dec 2026): brand_ux_trend și brand_ux_pages, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- AN (3 dec 2026): brand_ai_referral_weeks, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- AM (3 dec 2026): brand_search_queries și brand_rank_distribution, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- AI (25 nov 2026): brand_listening_overview, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- Y (23 nov 2026): brand_competitor_ads și brand_social_competitors, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp prin ai_check).
-- M (12 nov 2026): brand_ai_settings, aceeași poartă E8.
-- L (11 nov 2026): brand_index_status, aceeași poartă E8.
-- J (11 nov 2026): brand_ai_referrals, brand_tracking_quality, brand_paid_budget, aceeași poartă E8 (SECURITY INVOKER, has_brand_access în corp).
-- G-4 (10 nov 2026): brand_metric_evidence, aceeași poartă ca brand_metrics (E8): SECURITY INVOKER, has_brand_access în corp.
create temporary table allowed_public_functions (name text primary key) on commit drop;
insert into allowed_public_functions values
  ('authorize_account_reset'), ('brand_action_board'), ('brand_ai_answer'), ('brand_ai_answers'), ('brand_ai_cited_sources'), ('brand_ai_crawler_access'), ('brand_ai_domain_types'), ('brand_ai_engines'), ('brand_ai_referral_weeks'), ('brand_ai_referrals'), ('brand_ai_settings'), ('brand_ai_topic_matrix'), ('brand_ai_trends'), ('brand_annotations'), ('brand_clarity_devices'), ('brand_competition'), ('brand_competition_channels'), ('brand_competition_gaps'), ('brand_competitor_ads'), ('brand_data_status'), ('brand_document_search'), ('brand_index_status'), ('brand_insights'), ('brand_insights_summary'), ('brand_landing_pages'), ('brand_listening_overview'), ('brand_mention_platforms'), ('brand_mention_review_summary'), ('brand_mention_sentiment'), ('brand_mention_source_types'), ('brand_mentions'), ('brand_metric_change_driver'), ('brand_metric_evidence'), ('brand_metric_trends'), ('brand_metrics'), ('brand_paid'), ('brand_paid_breakdown'), ('brand_paid_budget'), ('brand_portfolio_status'), ('brand_rank_distribution'), ('brand_search_keywords'), ('brand_search_queries'), ('brand_search_split'), ('brand_setup_gaps'), ('brand_share_of_search'), ('brand_social'), ('brand_social_competitors'), ('brand_social_followers'), ('brand_social_timing'), ('brand_terms_status'), ('brand_tracking_quality'), ('brand_traffic_channels'), ('brand_traffic_devices'), ('brand_ux_pages'), ('brand_ux_trend'), ('create_competitor_set_version'), ('demo_generate'), ('demo_setup'), ('find_user_for_invite'), ('get_source_token'), ('grant_invited_access'), ('is_superadmin'), ('metric_drop_candidates'), ('record_source_validation'), ('refresh_ai_daily'), ('rotate_source_token'), ('set_source_token'), ('tenant_people_for');

select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname not in (select name from allowed_public_functions) $$,
  'A10/A11: nicio funcție în public în afara listei aprobate'
);
select is_empty(
  $$ select p.proname || ' → ' || r from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     cross join unnest(array['anon', 'authenticated']) r
     where n.nspname in ('public', 'graphql_public') and p.prosecdef
       and has_function_privilege(r, p.oid, 'execute') $$,
  'A10: nicio funcție SECURITY DEFINER din schemele expuse nu e executabilă de anon/authenticated'
);
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') $$,
  'A10: nicio funcție din public nu are EXECUTE pentru PUBLIC'
);
select results_eq(
  $$ select p.proname::text collate "C" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and has_function_privilege('service_role', p.oid, 'execute') order by 1 $$,
  $$ values ('authorize_account_reset'::text collate "C"), ('brand_action_board'), ('brand_ai_answer'), ('brand_ai_answers'), ('brand_ai_cited_sources'), ('brand_ai_crawler_access'), ('brand_ai_domain_types'), ('brand_ai_engines'), ('brand_ai_referral_weeks'), ('brand_ai_referrals'), ('brand_ai_settings'), ('brand_ai_topic_matrix'), ('brand_ai_trends'), ('brand_annotations'), ('brand_clarity_devices'), ('brand_competition'), ('brand_competition_channels'), ('brand_competition_gaps'), ('brand_competitor_ads'), ('brand_data_status'), ('brand_document_search'), ('brand_index_status'), ('brand_insights'), ('brand_insights_summary'), ('brand_landing_pages'), ('brand_listening_overview'), ('brand_mention_platforms'), ('brand_mention_review_summary'), ('brand_mention_sentiment'), ('brand_mention_source_types'), ('brand_mentions'), ('brand_metric_change_driver'), ('brand_metric_evidence'), ('brand_metric_trends'), ('brand_metrics'), ('brand_paid'), ('brand_paid_breakdown'), ('brand_paid_budget'), ('brand_portfolio_status'), ('brand_rank_distribution'), ('brand_search_keywords'), ('brand_search_queries'), ('brand_search_split'), ('brand_setup_gaps'), ('brand_share_of_search'), ('brand_social'), ('brand_social_competitors'), ('brand_social_followers'), ('brand_social_timing'), ('brand_terms_status'), ('brand_tracking_quality'), ('brand_traffic_channels'), ('brand_traffic_devices'), ('brand_ux_pages'), ('brand_ux_trend'), ('create_competitor_set_version'), ('demo_generate'), ('demo_setup'), ('find_user_for_invite'), ('get_source_token'), ('grant_invited_access'), ('is_superadmin'), ('metric_drop_candidates'), ('record_source_validation'), ('refresh_ai_daily'), ('rotate_source_token'), ('set_source_token'), ('tenant_people_for') $$,
  'A10: funcțiile aprobate sunt executabile de service_role'
);
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosecdef
       and not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%') $$,
  'A10: orice SECURITY DEFINER are search_path fixat'
);
-- O funcție definer care returnează date (nu boolean/trigger/void) trebuie revizuită manual
-- și adăugată în lista de mai jos după ce verifică accesul în corp.
select is_empty(
  $$ select n.nspname || '.' || p.proname || ' → ' || pg_get_function_result(p.oid)
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosecdef
       and pg_get_function_result(p.oid) not in ('boolean', 'trigger', 'void')
       and not (n.nspname = 'public' and p.proname in (select name from allowed_public_functions)) $$,
  'A10: nicio funcție SECURITY DEFINER nu returnează date, în afara celor aprobate (doar service_role)'
);
-- Funcțiile care primesc un user_id arbitrar nu sunt executabile de clienți.
select ok(not has_function_privilege('authenticated', 'private.user_has_brand_role(uuid, uuid, public.membership_role[])', 'execute'),
  'A10: authenticated nu execută user_has_brand_role');
select ok(not has_function_privilege('authenticated', 'private.user_can_import(uuid, uuid)', 'execute'),
  'A10: authenticated nu execută user_can_import');
select ok(not has_function_privilege('authenticated', 'private.audit_row()', 'execute'),
  'A10: authenticated nu execută audit_row');
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and has_function_privilege('anon', p.oid, 'execute') $$,
  'A10: anon nu execută nicio funcție din private'
);
-- Lista exactă a funcțiilor private executabile de authenticated. accessible_brand_ids (E9) e SECURITY INVOKER: citește
-- brands prin RLS-ul apelantului (= has_brand_access), pentru politici evaluate o dată pe interogare. Cele de autorizare primesc doar ID-ul
-- brandului/tenantului și răspund pentru auth.uid(); brand_source_* (E8) întorc boolean și răspund false fără acces;
-- compute_metric_snapshot, metric_observations și utilitarele AI ai_* (E8) sunt SECURITY INVOKER: citesc prin RLS-ul apelantului.
-- BM (7 dec 2026): ai_answer_daily_live, ai_cited_domain_daily_live și ai_scope_daily, tot INVOKER: numără prin RLS-ul apelantului.
-- H-2 (10 nov 2026): ai_assistant_scope = ai_scope fără Google AI Overviews, tot INVOKER, pentru matricea de Concurență.
-- BZ (10 dec 2026): compute_metric_snapshot_for (miezul lui compute_metric_snapshot) și metric_change_driver, tot INVOKER: citesc prin RLS-ul apelantului.
-- Y (23 nov 2026): competitor_social = social public pe competitor, INVOKER (citește prin RLS), pentru matrice și ecranul Social.
-- CF-17 (15 dec 2026): ai_question (întrebarea unui răspuns AI) și brand_keyword_source (sursa curentă a cuvintelor unui brand), tot INVOKER:
-- citesc `ai_answers` și `keywords` prin RLS-ul apelantului, deci nu întorc nimic pentru un brand la care apelantul nu are acces.
select results_eq(
  $$ select p.proname::text collate "C" from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'execute')
     order by 1 $$,
  $$ values ('accessible_brand_ids'::text collate "C"), ('ai_answer_daily_live'), ('ai_assistant_scope'), ('ai_check'), ('ai_cited_domain_daily_live'), ('ai_cited_domains'), ('ai_engine_db'), ('ai_engine_ui'), ('ai_outcome'), ('ai_question'), ('ai_scope'), ('ai_scope_daily'),
            ('brand_keyword_source'), ('brand_source_connected'), ('brand_source_query_ok'), ('can_see_tenant'), ('competition_registry_cell'), ('competitor_social'), ('compute_metric_snapshot'), ('compute_metric_snapshot_for'),
            ('has_brand_access'), ('has_brand_role'), ('has_role'), ('metric_change_driver'), ('metric_observations'), ('search_share'), ('search_share_channel') $$,
  'A10: doar funcțiile aprobate (autorizare + E8) sunt executabile de authenticated'
);
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and p.proname in ('compute_metric_snapshot', 'compute_metric_snapshot_for', 'metric_change_driver', 'metric_observations', 'competition_registry_cell', 'competitor_social', 'ai_check', 'ai_scope', 'ai_engine_db', 'ai_engine_ui', 'ai_outcome', 'ai_question', 'brand_keyword_source') and p.prosecdef $$,
  'A10/E8: calculul și observațiile rulează cu drepturile apelantului (SECURITY INVOKER)'
);

-- A11. RPC în public: nicio funcție executabilă de anon sau authenticated, în afara excepției E4 -----
-- E4 (docs/security-tests.md): create_competitor_set_version, SECURITY INVOKER, doar authenticated.
select is_empty(
  $$ select p.proname || ' → ' || r from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     cross join unnest(array['anon', 'authenticated']) r
     where n.nspname = 'public' and has_function_privilege(r, p.oid, 'execute')
       and not (r = 'authenticated' and (p.proname = 'create_competitor_set_version' or p.proname like 'brand\_%')) $$,
  'A11: nicio funcție din public executabilă de anon sau authenticated, în afara excepțiilor E4 și E8'
);
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname like 'brand\_%' and p.prosecdef $$,
  'A11/E8: brand_metrics și brand_metric_trends sunt SECURITY INVOKER (RLS rămâne autoritatea)'
);
select ok(has_function_privilege('authenticated', 'public.create_competitor_set_version(uuid, date, text, jsonb)', 'execute'),
  'A11/E4: authenticated execută create_competitor_set_version');
select ok(not has_function_privilege('anon', 'public.create_competitor_set_version(uuid, date, text, jsonb)', 'execute'),
  'A11/E4: anon nu execută create_competitor_set_version');
select ok(not (select prosecdef from pg_proc where oid = 'public.create_competitor_set_version(uuid, date, text, jsonb)'::regprocedure),
  'A11/E4: create_competitor_set_version e SECURITY INVOKER (RLS rămâne autoritatea)');

-- A12. Storage: niciun bucket public; politicile pe objects nu sunt permisive ----------
select is_empty($$ select id from storage.buckets where public $$, 'A12: niciun bucket public');

-- A13. Realtime: niciun tabel publicat ------------------------------------------------
select is_empty(
  $$ select tablename from pg_publication_tables where pubname = 'supabase_realtime' $$,
  'A13: niciun tabel în publicația supabase_realtime'
);
select ok(not exists (select 1 from pg_publication where puballtables),
  'A13: nicio publicație FOR ALL TABLES');

-- A15. Schema metrics: doar funcții pure (aprobat 7 oct 2026, docs/security-tests.md) ---------
-- IMMUTABLE sau STABLE, SECURITY INVOKER, search_path fixat gol, fără referințe la tabele.
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'metrics' and p.provolatile not in ('i', 's') $$,
  'A15: funcțiile din metrics sunt IMMUTABLE sau STABLE'
);
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'metrics' and p.prosecdef $$,
  'A15: nicio funcție SECURITY DEFINER în metrics'
);
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'metrics'
       and not coalesce('search_path=""' = any (p.proconfig), false) $$,
  'A15: funcțiile din metrics au search_path = '''''
);
-- Cu search_path gol, orice tabel trebuie calificat cu schema; un nume calificat care nu e apel de funcție
-- (nu e urmat de „(") este o referință la o relație. Catalogul pg_* e verificat separat.
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'metrics'
       and (p.prosrc ~* '\m(public|private|vault|auth|storage|extensions|graphql|graphql_public|realtime|net|cron|pgsodium|supabase_functions|supabase_migrations|tests|metrics|information_schema|pg_catalog)\.[a-z_][a-z0-9_]*\M(?!\s*\()'
            or p.prosrc ~* '\mpg_[a-z_]+\M(?!\s*\()') $$,
  'A15: funcțiile din metrics nu referă tabele sau view-uri'
);
select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'metrics' $$,
  'A15: schema metrics nu conține tabele, view-uri sau secvențe'
);
select is_empty(
  $$ select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'metrics' and has_function_privilege('anon', p.oid, 'execute') $$,
  'A15: anon nu execută funcțiile din metrics'
);

-- A16. Poarta 2FA (CK): PostgREST o apelează înaintea fiecărei cereri. Storage și Realtime nu trec prin ea, deci o politică
-- nouă acolo trebuie să verifice singură `aal`.
select ok(exists (select 1 from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
                  where r.rolname = 'authenticator' and 'pgrst.db_pre_request=api_gate.require_mfa' = any (s.setconfig)),
  'A16: poarta 2FA e legată la API-ul de date');
select is_empty(
  $$ select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'api_gate' and (p.proname <> 'require_mfa' or p.prosecdef) $$,
  'A16: api_gate conține doar poarta, fără SECURITY DEFINER'
);
select is_empty(
  $$ select schemaname || '.' || tablename || '.' || policyname from pg_policies
     where schemaname in ('storage', 'realtime') and coalesce(qual, '') || coalesce(with_check, '') !~ 'aal' $$,
  'A16: nicio politică Storage sau Realtime fără verificarea aal'
);

-- A14. Ca utilizator: funcțiile de autorizare nu dezvăluie existența brandurilor străine --
select tests.authenticate_as('30000000-0000-0000-0000-000000000002');
select is(private.has_brand_access('20000000-0000-0000-0000-000000000021'),
          private.has_brand_access(gen_random_uuid()),
  'A14: brand străin existent și brand inexistent dau același răspuns (fără oracol)');
select ok(not private.has_role('10000000-0000-0000-0000-000000000002',
                               array['agency_admin','strategist','account','client_viewer']::public.membership_role[]),
  'A14: has_role cu tenant străin = false');
select throws_ok(
  $$ select private.user_has_brand_role('30000000-0000-0000-0000-000000000011',
                                        '20000000-0000-0000-0000-000000000021',
                                        array['agency_admin']::public.membership_role[]) $$,
  '42501', null,
  'A14: authenticated nu poate interoga accesul altui utilizator'
);
select throws_ok($$ truncate public.brands $$, '42501', null, 'A14: authenticated nu poate TRUNCATE');
reset role;

select * from finish();
rollback;
