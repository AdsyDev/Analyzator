-- Etapa 3, felia 5 din planul machetei (decizia AQ): Social media, din date deja colectate (`social_daily`, `social_posts`).
--
-- 1. public.brand_social: aceeași funcție, aceeași semnătură, același regim de acces (E8). Răspunsul primește câmpul
--    `interactions_per_post` (cardul „Interacțiuni pe postare”); lista `kpis` și restul câmpurilor rămân cum erau.
--    Cu ocazia asta, citirile filtrează explicit și pe `tenant_id`, nu doar pe `brand_id` (regula 3).
-- 2. metrics.publish_weekday, metrics.publish_slot: funcții pure, ziua săptămânii și intervalul orar al unei publicări.
-- 3. public.brand_social_followers: „Evoluția urmăritorilor”, pe platformă și pe săptămâni.
-- 4. public.brand_social_timing: „Când reacționează publicul”, pe ziua și intervalul orar al publicării.
--
-- Toate sunt SECURITY INVOKER: RLS-ul tabelelor se aplică cititorului. Niciun tabel, nicio politică și nicio permisiune
-- existentă nu se schimbă. Formatul postării nu există în datele colectate și nu se deduce.

-- 1. Cardul „Interacțiuni pe postare” -----------------------------------------------------------------------------------
-- Suma interacțiunilor / numărul postărilor, pe postările publicate în perioadă, la ultima lor observație. Postările mai
-- noi de 7 zile nu intră (nu au avut timp să strângă reacții), nici cele fără interacțiuni primite de la sursă (lipsa nu
-- e zero). Fără nicio postare care să intre, valoarea e null, cu starea `unavailable`.
-- E altă măsură decât cardul „Interacțiuni” (suma interacțiunilor zilnice ale conturilor): cele două nu se împart una la alta.
create or replace function public.brand_social(p_brand_id uuid, p_start date, p_end date, p_platform text default null, p_kind text default 'custom')
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_cmp jsonb;
  v_cs date;
  v_ce date;
  v_from timestamptz := (p_start::timestamp) at time zone 'Europe/Bucharest';
  v_to timestamptz := ((p_end + 1)::timestamp) at time zone 'Europe/Bucharest';
  c record;
  p record;
  v_posts jsonb;
  kpi jsonb;
  v_tenant uuid;
  -- Zilele după care o postare intră în medii: înainte, reacțiile încă se adună.
  v_maturity constant integer := 7;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_platform is not null and p_platform !~ '^[a-z_]{1,32}$' then
    raise exception 'Platformă invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'planable_analytics') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_cmp := metrics.comparison_period(p_start, p_end, coalesce(p_kind, 'custom'));
  v_cs := (v_cmp ->> 'start')::date;
  v_ce := (v_cmp ->> 'end')::date;

  -- Indicatorii pe o perioadă: aceeași regulă pentru perioada curentă și cea de comparație.
  with periods (k, s, e) as (values ('cur', p_start, p_end), ('cmp', v_cs, v_ce)),
  daily as (
    select pr.k, d.platform, d.account_id, d.date, d.followers, d.engagements
    from periods pr join public.social_daily d
      on d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.date between pr.s and pr.e and (p_platform is null or d.platform = p_platform)
  ),
  acct as (
    select k, platform, account_id,
           (array_agg(followers order by date desc) filter (where followers is not null))[1] as last_f,
           (array_agg(followers order by date asc) filter (where followers is not null))[1] as first_f,
           count(followers) as n_f
    from daily group by k, platform, account_id
  ),
  agg as (
    select pr.k,
      (select sum(a.last_f) from acct a where a.k = pr.k) as followers,
      (select case when bool_and(a.n_f >= 2) then sum(a.last_f - a.first_f) end from acct a where a.k = pr.k) as net_growth,
      (select sum(d.engagements) from daily d where d.k = pr.k) as interactions,
      (select count(*) from (
         select distinct on (sp.platform, sp.account_id, sp.post_id) 1
         from public.social_posts sp
         where sp.tenant_id = v_tenant and sp.brand_id = p_brand_id and (p_platform is null or sp.platform = p_platform)
           and sp.published_at >= (pr.s::timestamp) at time zone 'Europe/Bucharest'
           and sp.published_at < ((pr.e + 1)::timestamp) at time zone 'Europe/Bucharest'
         order by sp.platform, sp.account_id, sp.post_id, sp.snapshot_date desc) x) as posts,
      -- Interacțiuni pe postare: ultima observație a fiecărei postări publicate în perioadă; intră doar postările
      -- mature și cu interacțiuni primite. Numărătorul și numitorul se iau de pe aceleași postări.
      (select jsonb_build_object('value', metrics.ratio(sum(y.engagements), count(*)::numeric), 'posts', count(*))
       from (
         select distinct on (sp.platform, sp.account_id, sp.post_id) sp.engagements,
                greatest(0, sp.snapshot_date - (sp.published_at at time zone 'Europe/Bucharest')::date) as age_days
         from public.social_posts sp
         where sp.tenant_id = v_tenant and sp.brand_id = p_brand_id and (p_platform is null or sp.platform = p_platform)
           and sp.published_at >= (pr.s::timestamp) at time zone 'Europe/Bucharest'
           and sp.published_at < ((pr.e + 1)::timestamp) at time zone 'Europe/Bucharest'
         order by sp.platform, sp.account_id, sp.post_id, sp.snapshot_date desc) y
       where y.age_days >= v_maturity and y.engagements is not null) as per_post,
      (select count(*) from daily d where d.k = pr.k) as daily_rows
    from periods pr
  )
  select (select row_to_json(a)::jsonb from agg a where a.k = 'cur') as cur,
         (select row_to_json(a)::jsonb from agg a where a.k = 'cmp') as cmp
    into c;

  kpi := jsonb_build_array();
  for p in select * from (values ('posts', 1), ('followers', 2), ('net_growth', 3), ('interactions', 4)) as t (key, ord) order by ord loop
    kpi := kpi || jsonb_build_array(jsonb_build_object(
      'key', p.key,
      'value', (c.cur ->> p.key)::numeric,
      'comparison_value', (c.cmp ->> p.key)::numeric,
      'change', metrics.change((c.cur ->> p.key)::numeric, (c.cmp ->> p.key)::numeric, 'count') -> 'relative_change',
      'status', case when (c.cur ->> p.key) is null then 'unavailable' else 'ok' end));
  end loop;
  kpi := kpi || jsonb_build_array(jsonb_build_object('key', 'reach', 'value', null, 'comparison_value', null, 'change', null, 'status', 'unavailable'));

  -- Postările din perioadă, cu ultima observație de metrici; vârsta = zile de la publicare la observație.
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.platform || ':' || x.post_id, 'published_at', x.published_at, 'platform', x.platform,
      'excerpt', left(coalesce(x.post_text, ''), 280), 'permalink', x.post_url,
      'age_days', x.age_days, 'mature', x.age_days >= 7,
      'reach', x.reach_not_additive, 'impressions', x.impressions, 'interactions', x.engagements)
      order by x.published_at desc), '[]'::jsonb)
    into v_posts
  from (
    select distinct on (sp.platform, sp.account_id, sp.post_id) sp.platform, sp.post_id, sp.published_at, sp.post_text, sp.post_url,
           sp.reach_not_additive, sp.impressions, sp.engagements,
           greatest(0, sp.snapshot_date - (sp.published_at at time zone 'Europe/Bucharest')::date) as age_days
    from public.social_posts sp
    where sp.tenant_id = v_tenant and sp.brand_id = p_brand_id and (p_platform is null or sp.platform = p_platform)
      and sp.published_at >= v_from and sp.published_at < v_to
    order by sp.platform, sp.account_id, sp.post_id, sp.snapshot_date desc
  ) x;

  return jsonb_build_object(
    'connected', true,
    'kpis', kpi,
    'interactions_per_post', jsonb_build_object(
      'value', (c.cur #>> '{per_post,value}')::numeric,
      'comparison_value', (c.cmp #>> '{per_post,value}')::numeric,
      'change', metrics.change((c.cur #>> '{per_post,value}')::numeric, (c.cmp #>> '{per_post,value}')::numeric, 'count') -> 'relative_change',
      'status', case when (c.cur #>> '{per_post,value}') is null then 'unavailable' else 'ok' end,
      'posts', (c.cur #>> '{per_post,posts}')::integer,
      'maturity_days', v_maturity),
    'posts', v_posts,
    'platforms', coalesce((select jsonb_agg(distinct d.platform order by d.platform) from public.social_daily d where d.tenant_id = v_tenant and d.brand_id = p_brand_id), '[]'::jsonb),
    'data_as_of', (select max(d.date) from public.social_daily d where d.tenant_id = v_tenant and d.brand_id = p_brand_id),
    'imported_at', (select max(d.collected_at) from public.social_daily d where d.tenant_id = v_tenant and d.brand_id = p_brand_id));
end;
$$;

-- 2. Ziua și intervalul orar al publicării ---------------------------------------------------------------------------------
-- În Europe/Bucharest (regula 9). Ziua: 1 = luni … 7 = duminică. Intervalul: 0 = 08-11, 1 = 11-14, 2 = 14-17,
-- 3 = 17-20, 4 = 20-23; o publicare între 23:00 și 07:59 nu are interval (null), nu e mutată în cel mai apropiat.
create function metrics.publish_weekday(p_published_at timestamptz)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select extract(isodow from p_published_at at time zone 'Europe/Bucharest')::smallint;
$$;

create function metrics.publish_slot(p_published_at timestamptz)
returns smallint
language sql
immutable
set search_path = ''
as $$
  select case
    when extract(hour from p_published_at at time zone 'Europe/Bucharest')::integer between 8 and 22
      then ((extract(hour from p_published_at at time zone 'Europe/Bucharest')::integer - 8) / 3)::smallint
  end;
$$;
comment on function metrics.publish_weekday(timestamptz) is 'Ziua săptămânii unei publicări, în Europe/Bucharest: 1 = luni … 7 = duminică.';
comment on function metrics.publish_slot(timestamptz) is
  'Intervalul orar al unei publicări, în Europe/Bucharest: 0 = 08-11, 1 = 11-14, 2 = 14-17, 3 = 17-20, 4 = 20-23; null între 23:00 și 07:59.';

-- 3. Evoluția urmăritorilor ----------------------------------------------------------------------------------------------
-- Urmăritorii unei platforme la sfârșitul săptămânii = suma, pe conturile ei, a ultimei observații din săptămână.
-- Săptămâna începe luni; prima și ultima sunt tăiate la capetele perioadei.
-- Suma se face doar pe săptămânile în care au observație toate conturile platformei văzute în perioadă. Dacă unul
-- lipsește (zi necolectată, cont adăugat sau scos pe parcurs), valoarea platformei e null: suma fără el ar arăta o
-- scădere sau o creștere care nu a existat, iar ultima valoare cunoscută nu se duce înainte (ar fi o estimare).
-- `latest` = ultima valoare nenulă a platformei; platformele vin în ordinea ei, descrescător.
create function public.brand_social_followers(p_brand_id uuid, p_start date, p_end date, p_platform text default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_platform is not null and p_platform !~ '^[a-z_]{1,32}$' then
    raise exception 'Platformă invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'planable_analytics') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return (
    with weeks as (
      select g.ts::date as week_start, row_number() over (order by g.ts) as n
      from generate_series(date_trunc('week', p_start::timestamp), date_trunc('week', p_end::timestamp), interval '7 days') as g (ts)
    ),
    obs as (
      select d.platform, d.account_id, d.date, d.followers, date_trunc('week', d.date::timestamp)::date as week_start
      from public.social_daily d
      where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.date between p_start and p_end and d.followers is not null
        and (p_platform is null or d.platform = p_platform)
    ),
    accounts as (
      select o.platform, count(distinct o.account_id) as n from obs o group by o.platform
    ),
    last_in_week as (
      select distinct on (o.platform, o.account_id, o.week_start) o.platform, o.account_id, o.week_start, o.followers
      from obs o
      order by o.platform, o.account_id, o.week_start, o.date desc
    ),
    cell as (
      select l.platform, l.week_start, sum(l.followers) as followers
      from last_in_week l
      join accounts a on a.platform = l.platform
      group by l.platform, l.week_start, a.n
      having count(*) = a.n
    ),
    series as (
      select a.platform, a.n as accounts,
             (select jsonb_agg(c.followers order by w.n)
              from weeks w left join cell c on c.platform = a.platform and c.week_start = w.week_start) as vals,
             (select c.followers from cell c where c.platform = a.platform order by c.week_start desc limit 1) as latest
      from accounts a
    )
    select jsonb_build_object(
      'connected', true,
      'weeks', coalesce((select jsonb_agg(jsonb_build_object('week_start', greatest(w.week_start, p_start), 'week_end', least(w.week_start + 6, p_end)) order by w.n) from weeks w), '[]'::jsonb),
      'series', coalesce((select jsonb_agg(jsonb_build_object('platform', s.platform, 'accounts', s.accounts, 'latest', s.latest, 'values', s.vals)
                                           order by s.latest desc nulls last, s.platform) from series s), '[]'::jsonb),
      'data_as_of', (select max(o.date) from obs o))
  );
end;
$$;
comment on function public.brand_social_followers(uuid, date, date, text) is
  'Urmăritorii brandului pe platformă, la sfârșitul fiecărei săptămâni din perioadă (suma ultimei observații a fiecărui cont). Săptămâna în care lipsește observația unui cont vine cu null.';

-- 4. Când reacționează publicul -----------------------------------------------------------------------------------------
-- Media interacțiunilor pe postare, pe ziua săptămânii și pe intervalul orar al publicării. Fereastră fixă de 90 de zile
-- care se încheie la `p_as_of` (implicit azi, în Europe/Bucharest), indiferent de perioada aleasă în pagină: pe o
-- lună, cele mai multe intervale ar avea o singură postare.
-- Aceleași postări ca la cardul „Interacțiuni pe postare”: ultima observație, mature (cel puțin 7 zile), cu
-- interacțiuni primite. O celulă cu mai puțin de `min_posts` postări vine cu numărul de postări și media null: o
-- singură postare nu e o medie. Celulele fără nicio postare nu vin deloc.
-- `outside_posts` = postările publicate între 23:00 și 07:59, care nu au celulă.
create function public.brand_social_timing(p_brand_id uuid, p_platform text default null, p_as_of date default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant uuid;
  v_window constant integer := 90;
  v_maturity constant integer := 7;
  v_min_posts constant integer := 2;
  v_end date := coalesce(p_as_of, (now() at time zone 'Europe/Bucharest')::date);
  v_start date;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_platform is not null and p_platform !~ '^[a-z_]{1,32}$' then
    raise exception 'Platformă invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'planable_analytics') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_start := v_end - (v_window - 1);

  return (
    with posts as (
      select x.published_at, x.engagements
      from (
        select distinct on (sp.platform, sp.account_id, sp.post_id) sp.published_at, sp.engagements,
               greatest(0, sp.snapshot_date - (sp.published_at at time zone 'Europe/Bucharest')::date) as age_days
        from public.social_posts sp
        where sp.tenant_id = v_tenant and sp.brand_id = p_brand_id and (p_platform is null or sp.platform = p_platform)
          and sp.published_at >= (v_start::timestamp) at time zone 'Europe/Bucharest'
          and sp.published_at < ((v_end + 1)::timestamp) at time zone 'Europe/Bucharest'
        order by sp.platform, sp.account_id, sp.post_id, sp.snapshot_date desc
      ) x
      where x.age_days >= v_maturity and x.engagements is not null
    ),
    cells as (
      select metrics.publish_weekday(p.published_at) as weekday, metrics.publish_slot(p.published_at) as slot,
             count(*) as n, sum(p.engagements) as total
      from posts p
      where metrics.publish_slot(p.published_at) is not null
      group by 1, 2
    )
    select jsonb_build_object(
      'connected', true,
      'window', jsonb_build_object('start', v_start, 'end', v_end),
      'min_posts', v_min_posts,
      'maturity_days', v_maturity,
      'posts', (select count(*) from posts),
      'outside_posts', (select count(*) from posts p where metrics.publish_slot(p.published_at) is null),
      'cells', coalesce((
        select jsonb_agg(jsonb_build_object(
          'weekday', c.weekday, 'slot', c.slot, 'posts', c.n,
          'interactions_per_post', case when c.n >= v_min_posts then metrics.ratio(c.total, c.n::numeric) end)
          order by c.weekday, c.slot)
        from cells c), '[]'::jsonb))
  );
end;
$$;
comment on function public.brand_social_timing(uuid, text, date) is
  'Media interacțiunilor pe postare pe ziua săptămânii și pe intervalul orar al publicării (Europe/Bucharest), pe 90 de zile încheiate la p_as_of. Sub două postări, celula nu are medie.';

revoke all on function metrics.publish_weekday(timestamptz) from public, anon;
revoke all on function metrics.publish_slot(timestamptz) from public, anon;
grant execute on function metrics.publish_weekday(timestamptz) to authenticated, service_role;
grant execute on function metrics.publish_slot(timestamptz) to authenticated, service_role;
revoke all on function public.brand_social(uuid, date, date, text, text) from public, anon;
revoke all on function public.brand_social_followers(uuid, date, date, text) from public, anon;
revoke all on function public.brand_social_timing(uuid, text, date) from public, anon;
grant execute on function public.brand_social(uuid, date, date, text, text) to authenticated, service_role;
grant execute on function public.brand_social_followers(uuid, date, date, text) to authenticated, service_role;
grant execute on function public.brand_social_timing(uuid, text, date) to authenticated, service_role;
