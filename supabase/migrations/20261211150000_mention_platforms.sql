-- Filtrul pe platformă al listei de mențiuni (decizia CC, 10 dec. 2026, la cererea proprietarului produsului).
--
--   1. `brand_mentions` întoarce și `platforms`: câte mențiuni afișabile are fiecare platformă în perioadă. Interfața le
--      arată ca butoane cu siglă deasupra listei; numărătoarea se face aici, nu în interfață (regula 4).
--   2. Platforma este numele rețelei cum vine din sursă (`mentions.source_name`), curățat de spațiile de la capete; lipsa
--      lui e „necunoscută”. E aceeași cheie ca în `brand_listening_overview`. Filtrul `p_source` compară acum aceeași cheie,
--      deci un nume cu spații în jur sau o mențiune fără nume se pot filtra, iar cardul arată exact cheia filtrului.
--   3. `brand_mention_platforms`: toate platformele brandului, pentru lista filtrului din bara de sus. Înlocuiește citirea
--      directă a tabelului din interfață, pe care API-ul o taie la 1000 de rânduri: la un brand cu multe mențiuni lista
--      ieșea incompletă, iar o platformă lipsă din listă nu putea fi aleasă nici din adresă.
--
-- Nu se schimbă tabele, politici sau drepturi existente. Semnătura `brand_mentions` rămâne aceeași (create or replace),
-- deci un client mai vechi merge în continuare: primește un câmp în plus.

create or replace function public.brand_mentions(
  p_brand_id uuid, p_start date, p_end date, p_sentiment text default null, p_source text default null, p_page integer default 1, p_page_size integer default 20,
  p_author text default 'all', p_language text default 'ro'
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_from timestamptz;
  v_to   timestamptz;
  v_total bigint;
  v_without bigint;
  v_other bigint;
  v_items jsonb;
  v_platforms jsonb;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  if p_sentiment is not null and p_sentiment not in ('positive', 'neutral', 'negative', 'unreviewed') then
    raise exception 'Filtru de sentiment necunoscut' using errcode = '22023';
  end if;
  if coalesce(p_author, 'all') not in ('all', 'external', 'owned') then
    raise exception 'Filtru de autor necunoscut' using errcode = '22023';
  end if;
  if coalesce(p_language, 'ro') not in ('ro', 'all') then
    raise exception 'Filtru de limbă necunoscut' using errcode = '22023';
  end if;
  if p_page < 1 or p_page_size < 1 or p_page_size > 100 then
    raise exception 'Paginare invalidă' using errcode = '22023';
  end if;
  v_from := (p_start::timestamp) at time zone 'Europe/Bucharest';
  v_to := ((p_end + 1)::timestamp) at time zone 'Europe/Bucharest';

  -- Feed-ul arată doar mențiunile cu conținut (link sau text) și, implicit, doar pe cele care nu sunt în altă limbă.
  -- Cele fără conținut și cele în altă limbă se numără separat, pe aceeași perioadă, sursă, autor și sentiment.
  select count(*) filter (where (m.url is not null or coalesce(m.text, '') <> '')
                            and (coalesce(p_language, 'ro') = 'all' or not metrics.mention_other_language(m.language, m.language_detected))),
         count(*) filter (where m.url is null and coalesce(m.text, '') = ''),
         count(*) filter (where (m.url is not null or coalesce(m.text, '') <> '')
                            and coalesce(p_language, 'ro') = 'ro' and metrics.mention_other_language(m.language, m.language_detected))
    into v_total, v_without, v_other
  from public.mentions m
  where m.brand_id = p_brand_id and m.published_at >= v_from and m.published_at < v_to
    and (p_source is null or coalesce(nullif(btrim(m.source_name), ''), 'necunoscută') = p_source)
    and (coalesce(p_author, 'all') = 'all'
         or (p_author = 'owned' and m.author_is_owned is true)
         or (p_author = 'external' and m.author_is_owned is not true))
    and (p_sentiment is null
         or (p_sentiment = 'unreviewed' and m.sentiment_reviewed_by is null)
         or (p_sentiment <> 'unreviewed' and m.sentiment_reviewed_by is not null and m.sentiment = p_sentiment));
  -- Cu un filtru de sentiment, numărul celor fără conținut nu are sens (nu au sentiment revizuit și nu așteaptă revizuire).
  if p_sentiment is not null then
    v_without := 0;
  end if;

  select coalesce(jsonb_agg(x.j order by x.published_at desc, x.native_id), '[]'::jsonb) into v_items
  from (
    select m.published_at, m.native_id, jsonb_build_object(
      'id', m.native_id, 'brand_id', m.brand_id, 'source_name', coalesce(nullif(btrim(m.source_name), ''), 'necunoscută'), 'author', coalesce(m.author_name, m.author_username),
      'published_at', m.published_at, 'text', coalesce(m.text, ''), 'url', m.url,
      -- „Cont propriu” (D-22): true / false / null (necunoscut).
      'owned_account', m.author_is_owned,
      -- Sentimentul apare doar după revizuirea umană; cel al furnizorului nu se arată ca etichetă (spec 2.7).
      'sentiment', case when m.sentiment_reviewed_by is not null and m.sentiment <> 'unknown' then m.sentiment end,
      'reviewed_by', case when m.sentiment_reviewed_by is not null then 'utilizator ' || left(m.sentiment_reviewed_by::text, 8) end,
      'pv_flag', (
        select jsonb_build_object('id', f.id, 'item', jsonb_build_object('kind', 'mention', 'id', f.entity_ref), 'flagged_at', f.flagged_at,
          'flagged_by', 'utilizator ' || left(f.flagged_by::text, 8), 'notified', f.status <> 'open',
          'status', case f.status when 'open' then 'pending' when 'notified' then 'notified' else 'acknowledged' end)
        from public.pv_flags f
        where f.brand_id = m.brand_id and f.entity_type = 'mention' and f.entity_ref = m.native_id
        order by f.flagged_at desc limit 1)
    ) as j
    from public.mentions m
    where m.brand_id = p_brand_id and m.published_at >= v_from and m.published_at < v_to
      and (m.url is not null or coalesce(m.text, '') <> '')
      and (coalesce(p_language, 'ro') = 'all' or not metrics.mention_other_language(m.language, m.language_detected))
      and (p_source is null or coalesce(nullif(btrim(m.source_name), ''), 'necunoscută') = p_source)
      and (coalesce(p_author, 'all') = 'all'
           or (p_author = 'owned' and m.author_is_owned is true)
           or (p_author = 'external' and m.author_is_owned is not true))
      and (p_sentiment is null
           or (p_sentiment = 'unreviewed' and m.sentiment_reviewed_by is null)
           or (p_sentiment <> 'unreviewed' and m.sentiment_reviewed_by is not null and m.sentiment = p_sentiment))
    order by m.published_at desc, m.native_id
    offset (p_page - 1) * p_page_size limit p_page_size
  ) x;

  -- Platformele perioadei, pentru filtrul de deasupra listei: câte mențiuni afișabile are fiecare, cu aceleași filtre de
  -- sentiment, autor și limbă ca lista, dar FĂRĂ filtrul de platformă (altfel, odată aleasă una, celelalte ar dispărea).
  -- Suma lor este totalul listei fără filtru de platformă.
  select coalesce(jsonb_agg(jsonb_build_object('platform', p.platform, 'total', p.n) order by p.n desc, p.platform), '[]'::jsonb) into v_platforms
  from (
    select coalesce(nullif(btrim(m.source_name), ''), 'necunoscută') as platform, count(*) as n
    from public.mentions m
    where m.brand_id = p_brand_id and m.published_at >= v_from and m.published_at < v_to
      and (m.url is not null or coalesce(m.text, '') <> '')
      and (coalesce(p_language, 'ro') = 'all' or not metrics.mention_other_language(m.language, m.language_detected))
      and (coalesce(p_author, 'all') = 'all'
           or (p_author = 'owned' and m.author_is_owned is true)
           or (p_author = 'external' and m.author_is_owned is not true))
      and (p_sentiment is null
           or (p_sentiment = 'unreviewed' and m.sentiment_reviewed_by is null)
           or (p_sentiment <> 'unreviewed' and m.sentiment_reviewed_by is not null and m.sentiment = p_sentiment))
    group by 1
  ) p;

  return jsonb_build_object('items', v_items, 'total', v_total, 'page', p_page, 'page_size', p_page_size, 'without_content', v_without,
                            'other_language', v_other, 'platforms', v_platforms);
end;
$$;
revoke all on function public.brand_mentions(uuid, date, date, text, text, integer, integer, text, text) from public, anon;
grant execute on function public.brand_mentions(uuid, date, date, text, text, integer, integer, text, text) to authenticated, service_role;
comment on function public.brand_mentions(uuid, date, date, text, text, integer, integer, text, text) is
  'Mențiunile cu conținut (link sau text) ale brandului, paginate, implicit doar cele care nu sunt în altă limbă (p_language = ro), '
  'cu numărul celor fără conținut și al celor în altă limbă și cu numărul de mențiuni pe platformă (`platforms`, fără filtrul de platformă). '
  'SECURITY INVOKER; verifică has_brand_access (E8).';

create function public.brand_mention_platforms(p_brand_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  -- Toate platformele pe care brandul are mențiuni, indiferent de perioadă: lista de valori permise a filtrului.
  -- Clientul brandului vine din `brands`, ca interogarea să folosească indexul (tenant_id, brand_id, published_at).
  return (
    select coalesce(jsonb_agg(p.platform order by p.platform), '[]'::jsonb)
    from (
      select distinct coalesce(nullif(btrim(m.source_name), ''), 'necunoscută') as platform
      from public.mentions m
      where m.brand_id = p_brand_id
        and m.tenant_id = (select b.tenant_id from public.brands b where b.id = p_brand_id)
    ) p
  );
end;
$$;
revoke all on function public.brand_mention_platforms(uuid) from public, anon;
grant execute on function public.brand_mention_platforms(uuid) to authenticated, service_role;
comment on function public.brand_mention_platforms(uuid) is
  'Platformele (numele rețelei din sursă, curățat) pe care brandul are mențiuni, pentru filtrul listei. SECURITY INVOKER; verifică has_brand_access (E8).';
