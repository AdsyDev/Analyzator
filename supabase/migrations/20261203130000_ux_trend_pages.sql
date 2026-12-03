-- Etapa 3, felia 4 din planul machetei (decizia AP): Experiența pe site, din date deja colectate (`clarity_daily`).
--
-- 1. public.brand_ux_trend: „Evoluția semnelor de frustrare”. Ponderea sesiunilor cu clickuri fără efect și cu clickuri
--    repetate, pe săptămâni, din rândurile pe tot site-ul (`dimension = 'all'`).
-- 2. public.brand_ux_pages: „Pagini cu cele mai multe semne de frustrare”. Aceleași ponderi și derularea medie, pe
--    pagină, din rândurile pe URL (`dimension = 'page'`), colectate de la început, dar neafișate nicăieri.
--
-- Ambele sunt SECURITY INVOKER: RLS-ul tabelului se aplică cititorului, iar accesul la brand se verifică explicit.
-- Niciun tabel, nicio politică și nicio permisiune existentă nu se schimbă. Registrul de metrici nu se schimbă:
-- cardurile rămân pe definițiile `clarity_*` existente (număr de sesiuni).
--
-- Reguli comune:
-- * Ponderea = 100 × sesiuni cu semnul / sesiuni, din totalurile intervalului, nu media ponderilor zilnice.
-- * Numărătorul și numitorul se adună pe aceleași rânduri: o zi în care sursa nu a trimis numărul de sesiuni cu
--   semnul (coloană NULL, D-24) nu intră nici la numitor. Altfel ziua lipsă ar trage ponderea în jos, ca un zero.
-- * Doar zilele reale (`window_days = 1`); agregatele de recuperare pe 2-3 zile nu se amestecă.

-- 1. Evoluția pe săptămâni ----------------------------------------------------------------------------------------
-- Săptămâna începe luni; prima și ultima sunt tăiate la capetele perioadei. O săptămână fără nicio zi colectată vine
-- cu `collected_days = 0` și ponderile `null`: lipsă de colectare, nu zero.
create function public.brand_ux_trend(p_brand_id uuid, p_start date, p_end date)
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
  if not private.brand_source_connected(p_brand_id, 'clarity') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return jsonb_build_object('connected', true, 'weeks', coalesce((
    with weeks as (
      select g.ts::date as week_start
      from generate_series(date_trunc('week', p_start::timestamp), date_trunc('week', p_end::timestamp), interval '7 days') as g (ts)
    ),
    days as (
      select date_trunc('week', c.date::timestamp)::date as week_start, c.date, c.sessions, c.dead_click_count, c.rage_click_count
      from public.clarity_daily c
      where c.tenant_id = v_tenant and c.brand_id = p_brand_id and c.dimension = 'all' and c.window_days = 1
        and c.date between p_start and p_end
    ),
    agg as (
      select d.week_start,
             count(distinct d.date) filter (where d.sessions is not null) as collected_days,
             sum(d.sessions) as sessions,
             sum(d.dead_click_count) filter (where d.sessions is not null) as dead,
             sum(d.sessions) filter (where d.dead_click_count is not null) as dead_base,
             sum(d.rage_click_count) filter (where d.sessions is not null) as rage,
             sum(d.sessions) filter (where d.rage_click_count is not null) as rage_base
      from days d
      group by d.week_start
    )
    select jsonb_agg(jsonb_build_object(
      'week_start', greatest(w.week_start, p_start), 'week_end', least(w.week_start + 6, p_end),
      'collected_days', coalesce(a.collected_days, 0),
      'sessions', a.sessions,
      'dead_click_pct', metrics.ratio(a.dead, a.dead_base, 100),
      'rage_click_pct', metrics.ratio(a.rage, a.rage_base, 100))
      order by w.week_start)
    from weeks w
    left join agg a on a.week_start = w.week_start
  ), '[]'::jsonb));
end;
$$;
comment on function public.brand_ux_trend(uuid, date, date) is
  'Ponderea sesiunilor cu clickuri fără efect și cu clickuri repetate, pe săptămâni, din totalurile zilelor colectate. Săptămâna fără colectare vine cu null.';

-- 2. Paginile cu semne de frustrare ---------------------------------------------------------------------------------
-- O pagină intră în listă doar cu cel puțin `p_min_sessions` sesiuni în perioadă: pe câteva sesiuni, o pondere de
-- 50 % nu spune nimic. Ordinea: ponderea clickurilor fără efect, descrescător; paginile fără această pondere, la urmă.
-- Derularea medie e ponderată cu sesiunile fiecărei zile, ca la `clarity_scroll_depth`.
-- `total_pages` = paginile cu sesiuni în perioadă; `eligible_pages` = cele peste prag (lista e tăiată la `p_limit`).
-- Sursa trimite cel mult 1.000 de rânduri pe zi, fără paginare: pe un site mare, lista de pagini a unei zile poate fi
-- incompletă (docs/contracts/clarity.md). Valoarea „(unknown)” e locul unui URL lipsă, nu o pagină, și nu intră.
create function public.brand_ux_pages(p_brand_id uuid, p_start date, p_end date, p_min_sessions integer default 50, p_limit integer default 50)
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
  if p_min_sessions is null or p_min_sessions < 1 or p_min_sessions > 100000 then
    raise exception 'Prag de sesiuni invalid' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'Limită invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'clarity') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return (
    with pages as (
      select c.dimension_value as url,
             sum(c.sessions) as sessions,
             sum(c.dead_click_count) filter (where c.sessions is not null) as dead,
             sum(c.sessions) filter (where c.dead_click_count is not null) as dead_base,
             sum(c.rage_click_count) filter (where c.sessions is not null) as rage,
             sum(c.sessions) filter (where c.rage_click_count is not null) as rage_base,
             sum(c.scroll_depth * c.sessions) filter (where c.scroll_depth is not null) as scroll_weighted,
             sum(c.sessions) filter (where c.scroll_depth is not null) as scroll_base
      from public.clarity_daily c
      where c.tenant_id = v_tenant and c.brand_id = p_brand_id and c.dimension = 'page' and c.window_days = 1
        and c.date between p_start and p_end and c.dimension_value <> '(unknown)'
      group by c.dimension_value
      having sum(c.sessions) > 0
    ),
    rated as (
      select p.url, p.sessions,
             metrics.ratio(p.dead, p.dead_base, 100) as dead_click_pct,
             metrics.ratio(p.rage, p.rage_base, 100) as rage_click_pct,
             metrics.ratio(p.scroll_weighted, p.scroll_base) as scroll_depth
      from pages p
    ),
    eligible as (
      select r.* from rated r where r.sessions >= p_min_sessions
    )
    select jsonb_build_object(
      'connected', true,
      'min_sessions', p_min_sessions,
      'total_pages', (select count(*) from rated),
      'eligible_pages', (select count(*) from eligible),
      'pages', coalesce((
        select jsonb_agg(jsonb_build_object(
          'url', t.url, 'sessions', t.sessions, 'dead_click_pct', t.dead_click_pct,
          'rage_click_pct', t.rage_click_pct, 'scroll_depth', t.scroll_depth)
          order by t.dead_click_pct desc nulls last, t.sessions desc, t.url)
        from (
          select e.* from eligible e
          order by e.dead_click_pct desc nulls last, e.sessions desc, e.url
          limit p_limit
        ) t), '[]'::jsonb),
      'data_as_of', (
        select max(c.date) from public.clarity_daily c
        where c.tenant_id = v_tenant and c.brand_id = p_brand_id and c.dimension = 'page' and c.window_days = 1
          and c.date between p_start and p_end))
  );
end;
$$;
comment on function public.brand_ux_pages(uuid, date, date, integer, integer) is
  'Paginile brandului cu cel puțin p_min_sessions sesiuni în perioadă: sesiuni, ponderea sesiunilor cu clickuri fără efect și cu clickuri repetate, derularea medie ponderată cu sesiunile.';

revoke all on function public.brand_ux_trend(uuid, date, date) from public, anon;
revoke all on function public.brand_ux_pages(uuid, date, date, integer, integer) from public, anon;
grant execute on function public.brand_ux_trend(uuid, date, date) to authenticated, service_role;
grant execute on function public.brand_ux_pages(uuid, date, date, integer, integer) to authenticated, service_role;
