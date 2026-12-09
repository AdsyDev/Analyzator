-- BW: lista „De configurat” arată și competitorii fără domeniu (cererea proprietarului produsului, 9 dec. 2026, după
-- captura cu „N/A” la doi competitori în „Imagine de ansamblu”).
--
-- Un competitor fără domeniu în set nu poate fi găsit în răspunsurile AI: `brand_competition` îi pune „unavailable” la
-- mention rate și la citări („Competitorul nu are domeniu în setul de competitori.”). Până acum motivul se vedea doar în
-- tooltipul celulei din Competiție. Element nou: `competitor_no_domain`, după `competitor_untracked`, în ordinea setului.
--
-- Doar corpul funcției se schimbă (restul e identic cu 20261209090000): aceeași semnătură, aceleași drepturi, INVOKER.
-- Contract: docs/contracts/setup-gaps.md. Decizia: docs/decisions.md, BW.

CREATE OR REPLACE FUNCTION public.brand_setup_gaps(p_brand_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_tenant   uuid;
  v_today    date := (now() at time zone 'Europe/Bucharest')::date;
  -- Aceeași fereastră ca în `brand_data_status`: ultimele 28 de zile, încheiate ieri.
  v_days     constant integer := 28;
  -- Un cuvânt sau un profil „urmărit acum” = citit de colectare în ultimele 7 zile (`covered_to`).
  v_recent   constant integer := 7;
  v_from     date;
  v_to       date;
  v_set      record;
  v_members  integer;
  v_items    jsonb := '[]'::jsonb;
  v_part     jsonb;
  v_n_listen bigint;
  v_n_social bigint;
  v_a_listen bigint;
  v_a_social bigint;
  v_sessions integer;
  v_key_days integer;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if not private.has_brand_role(p_brand_id, array['agency_admin', 'strategist', 'account']::public.membership_role[]) then
    raise exception 'Lista „De configurat” este disponibilă doar echipei agenției' using errcode = '42501';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_to := v_today - 1;
  v_from := v_today - v_days;

  select count(*) filter (where t.source = 'planable_listening'),
         count(*) filter (where t.source = 'planable_competitors'),
         count(*) filter (where t.source = 'planable_listening' and t.covered_to >= v_today - v_recent),
         count(*) filter (where t.source = 'planable_competitors' and t.covered_to >= v_today - v_recent)
    into v_n_listen, v_n_social, v_a_listen, v_a_social
  from public.competitor_trackers t
  where t.tenant_id = v_tenant and t.brand_id = p_brand_id;

  -- Setul în vigoare azi, ales ca în `brand_competition`.
  select cs.id, cs.version, cs.effective_from into v_set from public.competitor_sets cs
  where cs.tenant_id = v_tenant and cs.brand_id = p_brand_id and cs.effective_from <= v_today
  order by cs.effective_from desc, cs.version desc limit 1;

  if v_set.id is null then
    -- 1. Fără set: tot ce se colectează despre competitori rămâne în afara paginii Competiție.
    v_items := v_items || jsonb_build_array(jsonb_build_object(
      'code', 'no_competitor_set', 'tracked_keywords', v_a_listen, 'tracked_profiles', v_a_social));
  else
    select count(*) into v_members from public.competitor_set_members mm
    where mm.competitor_set_id = v_set.id and mm.tenant_id = v_tenant and mm.brand_id = p_brand_id;

    -- 2. Setul există, dar pentru o dimensiune nu se urmărește nimic.
    if v_n_listen = 0 then
      v_items := v_items || jsonb_build_array(jsonb_build_object('code', 'competitor_tracking_missing', 'dimension', 'listening'));
    end if;
    if v_n_social = 0 then
      v_items := v_items || jsonb_build_array(jsonb_build_object('code', 'competitor_tracking_missing', 'dimension', 'social'));
    end if;

    -- 3. Urmărit acum, dar nelegat de niciun competitor din set: datele se colectează și nu apar nicăieri.
    select coalesce(jsonb_agg(jsonb_build_object('code', 'tracker_unmatched', 'dimension', 'listening',
             'label', x.label, 'display_name', null, 'platform', null) order by lower(x.label), x.external_id), '[]'::jsonb)
      into v_part
    from (
      select t.label, t.external_id
      from public.competitor_trackers t
      where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.source = 'planable_listening'
        and t.covered_to >= v_today - v_recent
        and not exists (
          select 1 from public.competitor_set_members mm
          where mm.competitor_set_id = v_set.id and mm.tenant_id = v_tenant and mm.brand_id = p_brand_id
            and lower(btrim(t.label)) in (
              select lower(btrim(w))
              from unnest(case when cardinality(mm.listening_keywords) > 0 then mm.listening_keywords else array[mm.name] end) w))
    ) x;
    v_items := v_items || v_part;

    select coalesce(jsonb_agg(jsonb_build_object('code', 'tracker_unmatched', 'dimension', 'social',
             'label', x.label, 'display_name', x.display_name, 'platform', x.platform)
             order by lower(coalesce(x.display_name, x.label, '')), lower(coalesce(x.label, '')), x.platform nulls last, x.external_id), '[]'::jsonb)
      into v_part
    from (
      select t.label, t.display_name, t.external_id,
             (select d.platform from public.competitor_social_daily d
              where d.tenant_id = v_tenant and d.brand_id = p_brand_id and not d.is_own and d.profile_id = t.external_id
              order by d.date desc limit 1) as platform
      from public.competitor_trackers t
      where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.source = 'planable_competitors'
        and t.covered_to >= v_today - v_recent
        and not exists (
          select 1 from public.competitor_set_members mm
          where mm.competitor_set_id = v_set.id and mm.tenant_id = v_tenant and mm.brand_id = p_brand_id
            and (lower(t.label) = any (mm.social_handles)
                 or (cardinality(mm.social_handles) = 0
                     and regexp_replace(lower(translate(mm.name, 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g')
                         in (regexp_replace(lower(translate(coalesce(t.display_name, ''), 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g'),
                             regexp_replace(lower(translate(coalesce(t.label, ''), 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g')))))
    ) x;
    v_items := v_items || v_part;

    -- 4. Competitor din set fără nimic urmărit pe o dimensiune: celula lui din Competiție e N/A. Se judecă pe toate
    --    cuvintele și profilurile citite vreodată, ca în Competiție, nu doar pe cele din ultimele 7 zile.
    select coalesce(jsonb_agg(jsonb_build_object('code', 'competitor_untracked', 'dimension', x.dimension,
             'member', jsonb_build_object('label', x.label, 'name', x.name), 'looked_for', to_jsonb(x.looked_for))
             order by x.rn, x.ord), '[]'::jsonb)
      into v_part
    from (
      select m.rn, m.label, m.name, 1 as ord, 'listening'::text as dimension,
             case when cardinality(m.listening_keywords) > 0 then m.listening_keywords else array[m.name] end as looked_for
      from (select mm.name, mm.listening_keywords, row_number() over (order by mm.sort_order, mm.name) as rn,
                   'C' || row_number() over (order by mm.sort_order, mm.name) as label
            from public.competitor_set_members mm
            where mm.competitor_set_id = v_set.id and mm.tenant_id = v_tenant and mm.brand_id = p_brand_id) m
      where v_n_listen > 0
        and not exists (
          select 1 from public.competitor_trackers t
          where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.source = 'planable_listening'
            and lower(btrim(t.label)) in (
              select lower(btrim(w))
              from unnest(case when cardinality(m.listening_keywords) > 0 then m.listening_keywords else array[m.name] end) w))
      union all
      select m.rn, m.label, m.name, 2, 'social',
             case when cardinality(m.social_handles) > 0 then m.social_handles else array[m.name] end
      from (select mm.name, mm.social_handles, row_number() over (order by mm.sort_order, mm.name) as rn,
                   'C' || row_number() over (order by mm.sort_order, mm.name) as label
            from public.competitor_set_members mm
            where mm.competitor_set_id = v_set.id and mm.tenant_id = v_tenant and mm.brand_id = p_brand_id) m
      where v_n_social > 0
        and not exists (
          select 1 from public.competitor_trackers t
          where t.tenant_id = v_tenant and t.brand_id = p_brand_id and t.source = 'planable_competitors'
            and (lower(t.label) = any (m.social_handles)
                 or (cardinality(m.social_handles) = 0
                     and regexp_replace(lower(translate(m.name, 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g')
                         in (regexp_replace(lower(translate(coalesce(t.display_name, ''), 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g'),
                             regexp_replace(lower(translate(coalesce(t.label, ''), 'ĂÂÎȘŞȚŢăâîșşțţ', 'AAISSTTaaisstt')), '[^a-z0-9]', '', 'g')))))
    ) x;
    v_items := v_items || v_part;
    -- 4b (BW). Competitor din set fără domeniu: `brand_competition` îl caută în răspunsurile AI după domeniu, deci fără el
    --    celulele lui din „Vizibilitate în AI” sunt N/A, iar poziția competitivă a brandului se calculează fără el.
    select coalesce(jsonb_agg(jsonb_build_object('code', 'competitor_no_domain',
             'member', jsonb_build_object('label', m.label, 'name', m.name)) order by m.rn), '[]'::jsonb)
      into v_part
    from (select mm.name, mm.domain, row_number() over (order by mm.sort_order, mm.name) as rn,
                 'C' || row_number() over (order by mm.sort_order, mm.name) as label
          from public.competitor_set_members mm
          where mm.competitor_set_id = v_set.id and mm.tenant_id = v_tenant and mm.brand_id = p_brand_id) m
    where m.domain is null;
    v_items := v_items || v_part;
  end if;

  -- 5. Trafic măsurat, dar niciun eveniment cheie în fereastră: conversiile și ratele lor rămân fără date. O zi cu rânduri
  --    în `web_key_events` înseamnă că GA4 a trimis evenimente cheie; lipsa lor nu e zero conversii, e lipsă de măsurare.
  select count(distinct d.date) into v_sessions from public.web_daily d
  where d.tenant_id = v_tenant and d.brand_id = p_brand_id and d.date between v_from and v_to and d.sessions > 0;
  select count(distinct k.date) into v_key_days from public.web_key_events k
  where k.tenant_id = v_tenant and k.brand_id = p_brand_id and k.date between v_from and v_to;
  if v_sessions > 0 and v_key_days = 0 then
    v_items := v_items || jsonb_build_array(jsonb_build_object('code', 'no_key_events', 'sessions_days', v_sessions));
  end if;

  return jsonb_build_object(
    'as_of', v_today,
    'window', jsonb_build_object('from', v_from, 'to', v_to, 'days', v_days),
    'competitor_set', case when v_set.id is null then null
                           else jsonb_build_object('version', v_set.version, 'effective_from', v_set.effective_from, 'members', v_members) end,
    'items', v_items);
end;
$function$;
