-- Etapa 3, felia 6 din planul machetei (decizia AR): Paid media, din date deja colectate (`paid_daily`).
--
-- public.brand_paid_breakdown: „Cheltuială pe platformă” și „Campanii, pe toată perioada”. Aceleași rânduri ca în
-- `brand_paid` (fără defalcare, `breakdown_signature = 'none'`), adunate pe platformă și pe campanie.
--
-- SECURITY INVOKER: RLS-ul lui `paid_daily` se aplică cititorului, iar accesul la brand se verifică explicit.
-- Niciun tabel, nicio politică și nicio permisiune existentă nu se schimbă. `brand_paid` rămâne cum era.

-- Ratele se calculează din totalurile perioadei (clickuri / afișări, cost / clickuri), nu ca medie a zilelor.
-- Ponderea = costul platformei sau al campaniei / costul total din aceleași filtre. Monede diferite nu se adună:
-- cu mai multe monede în perioadă, `total_spend` și toate ponderile sunt null, iar costul platformei e null dacă
-- platforma însăși are mai multe monede. Fiecare campanie își păstrează moneda.
-- Numele campaniei e cel din cea mai recentă zi a perioadei (o campanie redenumită apare o singură dată, cu numele de acum).
-- Obiectivul campaniei nu e în datele colectate și nu apare în răspuns.
create function public.brand_paid_breakdown(p_brand_id uuid, p_start date, p_end date, p_platform text default null, p_limit integer default 200)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_tenant     uuid;
  v_sources    text[];
  v_currencies text[];
  v_mixed      boolean;
  v_total      numeric;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_platform is not null and p_platform not in ('google_ads', 'meta_ads', 'tiktok_ads') then
    raise exception 'Platformă necunoscută: %', p_platform using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'Limită invalidă' using errcode = '22023';
  end if;

  select coalesce(array_agg(s), '{}') into v_sources
  from unnest(case when p_platform is null then array['google_ads', 'meta_ads', 'tiktok_ads'] else array[p_platform] end) s
  where private.brand_source_connected(p_brand_id, s);
  if cardinality(v_sources) = 0 then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;

  select coalesce(array_agg(distinct d.currency order by d.currency), '{}'), sum(d.spend) into v_currencies, v_total
  from public.paid_daily d
  where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.source = any (v_sources)
    and d.breakdown_signature = 'none' and d.date between p_start and p_end;
  v_mixed := cardinality(v_currencies) > 1;
  if v_mixed then v_total := null; end if;

  return jsonb_build_object(
    'connected', true,
    'currency', case when cardinality(v_currencies) = 1 then v_currencies[1] end,
    'mixed_currency', v_mixed,
    'total_spend', v_total,
    'platforms', coalesce((
      select jsonb_agg(jsonb_build_object(
        'platform', p.source,
        'currency', case when p.currencies = 1 then p.currency end,
        'spend', case when p.currencies = 1 then p.spend end,
        'share_pct', case when not v_mixed then metrics.ratio(p.spend, v_total, 100) end,
        'campaigns', p.campaigns)
        order by case when p.currencies = 1 then p.spend end desc nulls last, p.source)
      from (
        select d.source, sum(d.spend) as spend, count(distinct d.currency) as currencies, min(d.currency) as currency,
               count(distinct (d.account_id, d.campaign_id)) as campaigns
        from public.paid_daily d
        where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.source = any (v_sources)
          and d.breakdown_signature = 'none' and d.date between p_start and p_end
        group by d.source
      ) p), '[]'::jsonb),
    'total_campaigns', (
      select count(distinct (d.source, d.account_id, d.campaign_id, d.currency))
      from public.paid_daily d
      where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.source = any (v_sources)
        and d.breakdown_signature = 'none' and d.date between p_start and p_end),
    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'platform', c.source, 'account', c.account, 'campaign_id', c.campaign_id, 'campaign', c.campaign, 'currency', c.currency,
        'days', c.days, 'spend', c.spend, 'impressions', c.impressions, 'clicks', c.clicks,
        'ctr', metrics.ratio(c.clicks, c.impressions, 100),
        'cpc', metrics.ratio(c.spend, c.clicks),
        'share_pct', case when not v_mixed then metrics.ratio(c.spend, v_total, 100) end)
        order by c.spend desc nulls last, c.source, c.campaign, c.campaign_id)
      from (
        select d.source, d.campaign_id, d.currency,
               coalesce((array_agg(d.account_name order by d.date desc) filter (where d.account_name is not null))[1], d.account_id) as account,
               coalesce((array_agg(d.campaign_name order by d.date desc) filter (where d.campaign_name is not null))[1], d.campaign_id) as campaign,
               count(distinct d.date) as days,
               sum(d.spend) as spend, sum(d.impressions) as impressions, sum(d.clicks) as clicks
        from public.paid_daily d
        where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.source = any (v_sources)
          and d.breakdown_signature = 'none' and d.date between p_start and p_end
        group by d.source, d.account_id, d.campaign_id, d.currency
        order by sum(d.spend) desc nulls last, d.source, d.campaign_id
        limit p_limit
      ) c), '[]'::jsonb));
end;
$$;
comment on function public.brand_paid_breakdown(uuid, date, date, text, integer) is
  'Costul perioadei pe platformă și pe campanie, cu ponderea din costul total și ratele recalculate din totaluri. Monede diferite nu se adună.';

revoke all on function public.brand_paid_breakdown(uuid, date, date, text, integer) from public, anon;
grant execute on function public.brand_paid_breakdown(uuid, date, date, text, integer) to authenticated, service_role;
