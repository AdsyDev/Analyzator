-- Etapa 3, felia 1 din planul machetei (decizia AM): Căutări și SEO, din date deja colectate.
--
-- 1. public.brand_search_queries: „Ce caută oamenii”. Interogările din căutările Google, adunate pe perioadă.
-- 2. public.brand_rank_distribution: „Distribuția pozițiilor”. Câte cuvinte urmărite sunt în fiecare interval de
--    poziții, la ultima observație a fiecărei săptămâni.
--
-- Ambele sunt SECURITY INVOKER: RLS-ul tabelelor se aplică cititorului, iar accesul la brand se verifică explicit.
-- Niciun tabel, nicio politică și nicio permisiune existentă nu se schimbă.

-- 1. Interogările de top -----------------------------------------------------------------------------------------
-- Rata de click se calculează din totaluri (clickuri / afișări), nu ca medie a ratelor zilnice. Poziția e media
-- ponderată cu afișările, ca la `gsc_average_position` și la `brand_landing_pages`.
-- `search_queries` nu conține interogările anonimizate de Google: suma clickurilor de aici e mai mică decât totalul
-- din `search_daily`. Diferența nu se redistribuie; `total_queries` spune câte interogări distincte există în perioadă.
create function public.brand_search_queries(p_brand_id uuid, p_start date, p_end date, p_limit integer default 50)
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
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'Limită invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'gsc') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return jsonb_build_object(
    'connected', true,
    'total_queries', (
      select count(distinct s.query_md5)
      from public.search_queries s
      where s.tenant_id = v_tenant and s.brand_id = p_brand_id and s.date between p_start and p_end
    ),
    'queries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'query', q.query, 'clicks', q.clicks, 'impressions', q.impressions,
        'ctr', metrics.ratio(q.clicks, q.impressions, 100),
        'position', metrics.ratio(q.weighted, q.weight_sum))
        order by q.clicks desc nulls last, q.impressions desc nulls last, q.query)
      from (
        select s.query, sum(s.clicks) as clicks, sum(s.impressions) as impressions,
               sum(s.position * s.impressions) filter (where s.position is not null) as weighted,
               sum(s.impressions) filter (where s.position is not null) as weight_sum
        from public.search_queries s
        where s.tenant_id = v_tenant and s.brand_id = p_brand_id and s.date between p_start and p_end
        group by s.query_md5, s.query
        order by sum(s.clicks) desc nulls last, sum(s.impressions) desc nulls last, s.query
        limit p_limit
      ) q
    ), '[]'::jsonb));
end;
$$;
comment on function public.brand_search_queries(uuid, date, date, integer) is
  'Interogările din căutările Google ale brandului, pe perioadă: clickuri, afișări, rata de click din totaluri și poziția ponderată cu afișările. Fără interogările anonimizate.';

-- 2. Distribuția pozițiilor --------------------------------------------------------------------------------------
-- Regula de numărare e cea din `seomonitor_metric_observations` (cardurile „Cuvinte în Top 3” și „Cuvinte în Top 10”):
-- un cuvânt contează o dată pe zi și pe dispozitiv, cu cea mai bună poziție a lui. Așa, „Top 3” de aici este cardul
-- „Cuvinte în Top 3” din aceeași zi, iar „Top 3” plus „4-10” este cardul „Cuvinte în Top 10”.
-- Săptămâna începe luni. Din fiecare săptămână se ia ultima zi cu observații din perioadă. O săptămână fără nicio
-- observație vine cu `observed_on` și numerele `null`: lipsă de colectare, nu zero.
-- `unranked`: cuvinte observate fără poziție (neclasate sau peste limita de urmărire). `unreadable`: cuvinte a căror
-- poziție nu a putut fi citită (`rank_status = 'invalid'`); se raportează separat, nu se trec la „fără poziție”.
create function public.brand_rank_distribution(p_brand_id uuid, p_start date, p_end date, p_device text default 'desktop')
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
  if p_device is null or p_device not in ('desktop', 'mobile') then
    raise exception 'Dispozitiv necunoscut' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  return jsonb_build_object('connected', true, 'device', p_device, 'weeks', coalesce((
    with weeks as (
      select g.ts::date as week_start
      from generate_series(date_trunc('week', p_start::timestamp), date_trunc('week', p_end::timestamp), interval '7 days') as g (ts)
    ),
    obs as (
      select r.date, r.keyword_id, min(r.rank) as rank, bool_and(r.rank_status = 'invalid') as unreadable
      from public.rank_observations r
      where r.tenant_id = v_tenant and r.brand_id = p_brand_id and r.device = p_device and r.date between p_start and p_end
      group by r.date, r.keyword_id
    ),
    last_day as (
      select date_trunc('week', o.date::timestamp)::date as week_start, max(o.date) as observed_on from obs o group by 1
    ),
    counts as (
      select l.week_start, l.observed_on,
             count(*) filter (where o.rank between 1 and 3) as top3,
             count(*) filter (where o.rank between 4 and 10) as top10,
             count(*) filter (where o.rank between 11 and 20) as top20,
             count(*) filter (where o.rank > 20) as beyond,
             count(*) filter (where o.rank is null and not o.unreadable) as unranked,
             count(*) filter (where o.rank is null and o.unreadable) as unreadable,
             count(*) as total
      from last_day l
      join obs o on o.date = l.observed_on
      group by l.week_start, l.observed_on
    )
    select jsonb_agg(jsonb_build_object(
      'week_start', greatest(w.week_start, p_start), 'week_end', least(w.week_start + 6, p_end),
      'observed_on', c.observed_on,
      'top3', c.top3, 'top10', c.top10, 'top20', c.top20, 'beyond', c.beyond,
      'unranked', c.unranked, 'unreadable', c.unreadable, 'total', c.total)
      order by w.week_start)
    from weeks w
    left join counts c on c.week_start = w.week_start
  ), '[]'::jsonb));
end;
$$;
comment on function public.brand_rank_distribution(uuid, date, date, text) is
  'Cuvintele urmărite pe intervale de poziții (1-3, 4-10, 11-20, peste 20, fără poziție), la ultima observație a fiecărei săptămâni din perioadă, pe un dispozitiv.';

revoke all on function public.brand_search_queries(uuid, date, date, integer) from public, anon;
revoke all on function public.brand_rank_distribution(uuid, date, date, text) from public, anon;
grant execute on function public.brand_search_queries(uuid, date, date, integer) to authenticated, service_role;
grant execute on function public.brand_rank_distribution(uuid, date, date, text) to authenticated, service_role;
