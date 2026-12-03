-- Etapa 4 din planul machetei (decizia AY): ecranul „Starea datelor”, la /brands/{id}/sources.
--
-- public.brand_data_status(p_brand_id) adună într-un singur răspuns ce era împrăștiat: starea fiecărui canal de date,
-- până când are date, cât din ultimele 28 de zile e acoperit, când a intrat ultima dată ceva nou, problemele deschise și
-- câte definiții din registru sunt încă provizorii. Toate numerele se calculează aici (regula 4); interfața doar le afișează.
--
-- Acces: doar echipa agenției (agency_admin, strategist, account) cu acces la brand. Informațiile despre sincronizare nu sunt
-- ale clientului (deciziile AH și AV); funcția refuză clientul cu 42501, iar vederile pe care se sprijină (`source_status`,
-- `source_dataset_days`) și tabelul `sync_runs` îi întorc oricum liste goale. SECURITY INVOKER: RLS-ul rămâne autoritatea.
--
-- Niciun tabel, nicio vedere, nicio politică și nicio permisiune existentă nu se schimbă.
--
-- Canalele (un rând per canal și sursă; cheia `source` e identificatorul intern din `source_status`):
--   ai          Răspunsuri AI          seomonitor           zilele = `ai_answers.crawl_at` (fără erori tehnice); acoperire pe săptămâni
--   rank        Poziții în căutări     seomonitor           zilele din `source_dataset_days`
--   gsc         Căutări Google         gsc
--   ga4         Trafic pe site         ga4
--   clarity     Comportament pe site   clarity
--   social      Social media           planable_analytics
--   mentions    Mențiuni               planable_listening   fără acoperire pe zile (o zi fără mențiuni e legitimă)
--   google_ads, meta_ads, tiktok_ads   Publicitate          câte un rând pe platformă
--
-- Starea unui rând, în ordinea de mai jos:
--   not_connected  `source_status.state = 'not_connected'` (fără conexiune, cheie lipsă, fără mapare sau fără import)
--   failing        cheia e refuzată de furnizor sau ultimele două rulări încheiate au eșuat
--   no_data        conectat, dar fără nicio zi cu date (la mențiuni: fără niciun import)
--   delayed        ultima zi cu date e mai veche decât ieri minus toleranța sursei (aceeași regulă ca `source_status.stale`;
--                  la mențiuni se judecă după ultimul import, fiindcă zilele fără mențiuni nu spun nimic despre colectare)
--   current        altfel
-- O singură rulare eșuată sau una parțială nu schimbă starea: apar în `issues` (`last_run_failed`, `last_run_partial`).
--
-- Acoperirea: fereastra fixă de 28 de zile încheiată ieri (Europe/Bucharest, regula 9). Zile cu date / 28; la răspunsurile
-- AI, măsurate săptămânal, săptămâni cu cel puțin o măsurare / 4. `null` = nu se aplică sau canal neconectat, nu zero (regula 8).

create function public.brand_data_status(p_brand_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant   uuid;
  v_today    date := (now() at time zone 'Europe/Bucharest')::date;
  v_days     constant integer := 28;
  v_to       date;
  v_from     date;
  v_channels jsonb;
  v_issues   jsonb;
  v_missing  jsonb;
  v_summary  jsonb;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if not private.has_brand_role(p_brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]) then
    raise exception 'Starea datelor este disponibilă doar echipei agenției' using errcode = '42501';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_to := v_today - 1;
  v_from := v_today - v_days;

  with catalog (key, channel, source, unit, ord) as (
    values ('ai', 'ai_answers', 'seomonitor', 'week', 1),
           ('rank', 'search_rank', 'seomonitor', 'day', 2),
           ('gsc', 'search_google', 'gsc', 'day', 3),
           ('ga4', 'site_traffic', 'ga4', 'day', 4),
           ('clarity', 'site_behavior', 'clarity', 'day', 5),
           ('social', 'social', 'planable_analytics', 'day', 6),
           ('mentions', 'mentions', 'planable_listening', null, 7),
           ('google_ads', 'paid', 'google_ads', 'day', 8),
           ('meta_ads', 'paid', 'meta_ads', 'day', 9),
           ('tiktok_ads', 'paid', 'tiktok_ads', 'day', 10)
  ), days as (
    select 'ai'::text as key, a.crawl_at as date
    from public.ai_answers a
    where a.tenant_id = v_tenant and a.brand_id = p_brand_id and a.status <> 'technical_error'
    group by a.crawl_at
    union all
    select c.key, d.date
    from catalog c
    join public.source_dataset_days d on d.source = c.source
    where c.key <> 'ai' and d.tenant_id = v_tenant and d.brand_id = p_brand_id
    union all
    -- La mențiuni contează doar ultima zi: acoperirea pe zile nu se calculează.
    select 'mentions', max((m.published_at at time zone 'Europe/Bucharest')::date)
    from public.mentions m
    where m.tenant_id = v_tenant and m.brand_id = p_brand_id
    having count(*) > 0
  ), agg as (
    select c.key,
           max(d.date) as data_as_of,
           count(distinct d.date) filter (where d.date between v_from and v_to) as covered_days,
           count(distinct (v_to - d.date) / 7) filter (where d.date between v_from and v_to) as covered_weeks
    from catalog c
    left join days d on d.key = c.key
    group by c.key
  ), st as (
    select s.source, s.state, s.reason, s.connected, s.grace_days
    from public.source_status s
    where s.tenant_id = v_tenant and s.brand_id = p_brand_id
  ), runs as (
    select c.key,
           lr.status as last_run_status, lr.at as last_run_at, lr.errors as last_run_errors, lr.coverage as last_run_coverage,
           coalesce(cf.n, 0)::integer as consecutive_failures,
           li.at as last_import_at, li.method as last_import_method
    from catalog c
    -- Ultima rulare încheiată: starea ei, codurile de eroare (fără mesajele furnizorului) și acoperirea raportată.
    left join lateral (
      select r.status::text as status, coalesce(r.finished_at, r.created_at) as at, r.coverage,
             (select coalesce(jsonb_agg(jsonb_build_object(
                        'code', case when jsonb_typeof(e.v) = 'string' then e.v #>> '{}' else e.v ->> 'code' end,
                        'dimension', case when jsonb_typeof(e.v) = 'object' then e.v ->> 'dimension' end)), '[]'::jsonb)
              from (select v from jsonb_array_elements(r.errors) v
                    where jsonb_typeof(v) = 'string' or (jsonb_typeof(v) = 'object' and jsonb_typeof(v -> 'code') = 'string')
                    limit 20) e) as errors
      from public.sync_runs r
      where r.tenant_id = v_tenant and r.brand_id = p_brand_id and r.source = c.source
        and r.status in ('succeeded', 'partial', 'failed')
      order by r.created_at desc
      limit 1
    ) lr on true
    -- Câte rulări eșuate la rând, numărate de la cea mai recentă înapoi (din ultimele 10 încheiate).
    left join lateral (
      select count(*) as n
      from (
        select t.status, count(*) filter (where t.status <> 'failed') over (order by t.created_at desc) as ok_before
        from (
          select r.status, r.created_at
          from public.sync_runs r
          where r.tenant_id = v_tenant and r.brand_id = p_brand_id and r.source = c.source
            and r.status in ('succeeded', 'partial', 'failed')
          order by r.created_at desc
          limit 10
        ) t
      ) w
      where w.status = 'failed' and w.ok_before = 0
    ) cf on true
    -- Ultima dată când a intrat ceva: o rulare reușită sau parțială, ori un fișier importat și confirmat.
    left join lateral (
      select x.at, x.method
      from (
        select r.finished_at as at, 'api'::text as method
        from public.sync_runs r
        where r.tenant_id = v_tenant and r.brand_id = p_brand_id and r.source = c.source and r.status in ('succeeded', 'partial')
        union all
        select b.confirmed_at, 'csv'
        from public.import_batches b
        where b.tenant_id = v_tenant and b.brand_id = p_brand_id and b.source = c.source and b.status = 'imported'
          and b.confirmed_at is not null
      ) x
      order by x.at desc
      limit 1
    ) li on true
  ), classified as (
    select c.key, c.channel, c.source, c.unit, c.ord,
           st.reason, coalesce(st.connected, false) as connected, st.grace_days,
           a.data_as_of, a.covered_days, a.covered_weeks,
           r.last_run_status, r.last_run_at, r.last_run_errors, r.last_run_coverage, r.consecutive_failures,
           r.last_import_at, r.last_import_method,
           case
             -- O sursă pe tabele de import care n-a adus niciodată date, dar are rulări eșuate la rând, nu e „neconectată”.
             when (st.state is null or st.state = 'not_connected')
                  and not (st.reason = 'no_import' and r.consecutive_failures >= 2) then 'not_connected'
             when st.reason = 'credential_invalid' or r.consecutive_failures >= 2 then 'failing'
             when c.key = 'mentions' then
               case when r.last_import_at is null then 'no_data'
                    when (r.last_import_at at time zone 'Europe/Bucharest')::date < v_today - 1 - st.grace_days then 'delayed'
                    else 'current' end
             when a.data_as_of is null then 'no_data'
             when a.data_as_of < v_today - 1 - st.grace_days then 'delayed'
             else 'current'
           end as state
    from catalog c
    join agg a on a.key = c.key
    join runs r on r.key = c.key
    left join st on st.source = c.source
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'key', k.key, 'channel', k.channel, 'source', k.source, 'ord', k.ord,
      'state', k.state, 'reason', case when k.state in ('not_connected', 'failing') then k.reason end,
      'connected', k.connected,
      'data_as_of', k.data_as_of, 'grace_days', k.grace_days,
      'coverage_unit', case when k.state <> 'not_connected' then k.unit end,
      'covered', k.covered, 'expected', k.expected,
      'coverage', case when k.covered is not null then round(k.covered::numeric / k.expected, 4) end,
      'last_import_at', k.last_import_at, 'last_import_method', k.last_import_method,
      'last_run_at', k.last_run_at, 'last_run_status', k.last_run_status,
      'last_run_errors', coalesce(k.last_run_errors, '[]'::jsonb), 'last_run_coverage', k.last_run_coverage,
      'consecutive_failures', k.consecutive_failures) order by k.ord), '[]'::jsonb)
    into v_channels
  from (
    select cl.*,
           case when cl.state = 'not_connected' or cl.unit is null then null
                when cl.unit = 'week' then cl.covered_weeks else cl.covered_days end as covered,
           case when cl.state = 'not_connected' or cl.unit is null then null
                when cl.unit = 'week' then v_days / 7 else v_days end as expected
    from classified cl
  ) k;

  -- Platformele AI fără niciun răspuns valid în fereastră, cât timp canalul are date pe cel puțin una.
  select coalesce(jsonb_agg(e.engine order by e.ord), '[]'::jsonb) into v_missing
  from (values ('openai', 1), ('gemini', 2), ('perplexity', 3), ('google_ai_overview', 4)) e (engine, ord)
  where not exists (
    select 1 from public.ai_answers a
    where a.tenant_id = v_tenant and a.brand_id = p_brand_id and a.engine = e.engine
      and a.crawl_at >= v_from and a.status <> 'technical_error');

  -- Problemele deschise, din reguli: întâi ce nu răspunde, apoi întârzierile, ultimele rulări cu probleme, apoi ce e de configurat.
  select coalesce(jsonb_agg(i.j order by i.sev, i.ord), '[]'::jsonb) into v_issues
  from (
    select 1 as sev, (x ->> 'ord')::integer as ord, jsonb_build_object(
        'code', 'failing', 'key', x ->> 'key',
        'cause', case when x ->> 'reason' = 'credential_invalid' then 'credential_invalid' else 'runs_failed' end,
        'failures', (x ->> 'consecutive_failures')::integer, 'data_as_of', x -> 'data_as_of') as j
    from jsonb_array_elements(v_channels) x where x ->> 'state' = 'failing'
    union all
    select 2, (x ->> 'ord')::integer, jsonb_build_object(
        'code', 'delayed', 'key', x ->> 'key', 'data_as_of', x -> 'data_as_of', 'grace_days', x -> 'grace_days',
        'last_import_at', x -> 'last_import_at')
    from jsonb_array_elements(v_channels) x where x ->> 'state' = 'delayed'
    union all
    select 3, (x ->> 'ord')::integer, jsonb_build_object('code', 'last_run_failed', 'key', x ->> 'key', 'data_as_of', x -> 'data_as_of')
    from jsonb_array_elements(v_channels) x
    where x ->> 'state' in ('current', 'delayed', 'no_data') and x ->> 'last_run_status' = 'failed'
    union all
    select 4, (x ->> 'ord')::integer, jsonb_build_object('code', 'last_run_partial', 'key', x ->> 'key', 'data_as_of', x -> 'data_as_of')
    from jsonb_array_elements(v_channels) x
    where x ->> 'state' in ('current', 'delayed', 'no_data') and x ->> 'last_run_status' = 'partial'
    union all
    select 5, (x ->> 'ord')::integer, jsonb_build_object('code', 'no_data', 'key', x ->> 'key')
    from jsonb_array_elements(v_channels) x where x ->> 'state' = 'no_data'
    union all
    select 6, 0, jsonb_build_object('code', 'ai_engines_missing', 'key', 'ai', 'engines', v_missing)
    from jsonb_array_elements(v_channels) x
    where x ->> 'key' = 'ai' and x ->> 'state' in ('current', 'delayed', 'failing')
      and jsonb_array_length(v_missing) between 1 and 3
    union all
    -- Canalele neconectate, într-un singur element: lista lor, cu motivul fiecăruia.
    select 7, 0, jsonb_build_object('code', 'not_connected',
        'items', jsonb_agg(jsonb_build_object('key', x ->> 'key', 'reason', x -> 'reason') order by (x ->> 'ord')::integer))
    from jsonb_array_elements(v_channels) x where x ->> 'state' = 'not_connected'
    having count(*) > 0
  ) i;

  select jsonb_build_object(
      'tracked', count(*) filter (where x ->> 'state' <> 'not_connected'),
      'current', count(*) filter (where x ->> 'state' = 'current'),
      -- Media acoperirii pe canalele urmărite care au acoperire; fără niciunul, `null`, nu zero.
      'coverage_mean', round(avg((x ->> 'coverage')::numeric) filter (where x ->> 'state' <> 'not_connected'), 4),
      'last_import_at', max((x ->> 'last_import_at')::timestamptz))
    into v_summary
  from jsonb_array_elements(v_channels) x;

  return jsonb_build_object(
    'as_of', v_today,
    'window', jsonb_build_object('from', v_from, 'to', v_to, 'days', v_days),
    'summary', v_summary || (
      select jsonb_build_object(
        'definitions_total', count(*),
        'definitions_draft', count(*) filter (where d.lifecycle = 'draft'))
      from public.metric_definitions_current d),
    'channels', (select coalesce(jsonb_agg(x - 'ord' order by (x ->> 'ord')::integer), '[]'::jsonb) from jsonb_array_elements(v_channels) x),
    'issues', v_issues);
end;
$$;

comment on function public.brand_data_status(uuid) is
  'Starea datelor unui brand: fiecare canal (stare, date până la, acoperirea pe ultimele 28 de zile, ultimul import), problemele deschise și numărul definițiilor provizorii din registru. Doar echipa agenției; SECURITY INVOKER (E8, deciziile AH, AV, AY).';

revoke all on function public.brand_data_status(uuid) from public, anon;
grant execute on function public.brand_data_status(uuid) to authenticated, service_role;
