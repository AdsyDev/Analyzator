-- Etapa 5, punctul 10 din planul machetei (decizia BF): tipul sursei unei mențiuni, pentru „De unde vin mențiunile”.
--
--   1. `metrics.mention_source_type`: tipul sursei, din numele rețelei raportat de sursă (`mentions.source_name`);
--   2. `brand_mention_source_types`: mențiunile perioadei pe tipul sursei.
-- Nu schimbă niciun tabel, nicio funcție și nicio permisiune existentă.

-- 1. Tipul sursei ------------------------------------------------------------------------------------------------------------

-- Sursa raportează rețeaua mențiunii (Instagram, Facebook, „web”…), nu un tip de publicație. Rețelele cunoscute sunt
-- `social`; un nume care spune el însuși tipul (forum, știri, blog, recenzii, ca în importurile CSV) dă acel tip.
-- „web” rămâne `web`: sursa nu spune dacă mențiunea e din presă, de pe un blog sau de pe un forum, și tipul nu se
-- deduce (regula 8). Orice alt nume e `other`; fără nume, NULL.
create function metrics.mention_source_type(p_source_name text)
returns text language sql immutable set search_path = '' as $$
  select case
    when n is null or n = '' then null
    when n ~ '(facebook|instagram|tiktok|youtube|linkedin|threads|twitter|pinterest)' or n = 'x' or n like 'x (%' then 'social'
    when n ~ '(reddit|forum)' then 'forum'
    when n ~ '(review|recenz)' then 'review'
    when n ~ '(știri|stiri|news|presă|presa)' then 'news'
    when n ~ 'blog' then 'blog'
    when n = 'web' then 'web'
    else 'other'
  end
  -- `lower()` nu schimbă majusculele cu diacritice în colația C: se trec întâi la litere mici (și sedila la virgulă).
  from (select lower(translate(btrim(p_source_name), 'ĂÂÎȘȚŞŢşţ', 'ăâîșțșțșț')) as n) x;
$$;
comment on function metrics.mention_source_type(text) is
  'Tipul sursei unei mențiuni, din numele rețelei raportat de sursă (decizia BF): social, forum, review, news, blog, web (web fără tip mai precis) sau other. NULL fără nume.';

revoke all on all functions in schema metrics from public, anon;
grant execute on all functions in schema metrics to authenticated, service_role;

-- 2. Mențiunile pe tipul sursei ---------------------------------------------------------------------------------------------

-- Aceeași bază ca indicatorul „Mențiuni” și ca „Mențiuni pe zi” din `brand_listening_overview` (mentions_count v2: toate
-- mențiunile perioadei, în afară de cele clar în altă limbă), deci tipurile se adună la totalul de pe card.
-- `without_content` = câte dintre ele au venit fără text și fără link (numărate, dar fără nimic de afișat sau de revizuit).
create function public.brand_mention_source_types(p_brand_id uuid, p_start date, p_end date)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_from   timestamptz;
  v_to     timestamptz;
  v_total  bigint;
  v_empty  bigint;
  v_types  jsonb;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if not private.brand_source_connected(p_brand_id, 'planable_listening') then
    return jsonb_build_object('connected', false);
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_from := (p_start::timestamp) at time zone 'Europe/Bucharest';
  v_to := ((p_end + 1)::timestamp) at time zone 'Europe/Bucharest';

  with base as (
    select coalesce(metrics.mention_source_type(m.source_name), 'unknown') as type,
           (m.url is null and coalesce(m.text, '') = '') as empty
    from public.mentions m
    where m.tenant_id = v_tenant and m.brand_id = p_brand_id and m.published_at >= v_from and m.published_at < v_to
      and not metrics.mention_other_language(m.language, m.language_detected)
  ), totals as (
    select count(*) as n, count(*) filter (where b.empty) as empty from base b
  ), per_type as (
    select b.type, count(*) as n, count(*) filter (where b.empty) as empty from base b group by b.type
  )
  select t.n, t.empty,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'type', p.type, 'mentions', p.n, 'share_pct', metrics.ratio(p.n, t.n, 100), 'without_content', p.empty)
                   order by p.n desc, p.type) from per_type p), '[]'::jsonb)
    into v_total, v_empty, v_types
  from totals t;

  return jsonb_build_object('connected', true, 'total', v_total, 'without_content', v_empty, 'types', v_types);
end;
$$;
comment on function public.brand_mention_source_types(uuid, date, date) is
  'Mențiunile perioadei pe tipul sursei (decizia BF), cu aceeași bază ca indicatorul „Mențiuni”: social, forum, review, news, blog, web, other, unknown. SECURITY INVOKER; verifică has_brand_access (E8).';
revoke all on function public.brand_mention_source_types(uuid, date, date) from public, anon;
grant execute on function public.brand_mention_source_types(uuid, date, date) to authenticated, service_role;
