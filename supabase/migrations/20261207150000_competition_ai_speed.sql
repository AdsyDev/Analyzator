-- BP: pagina „Concurență” nu mai trece prin toate răspunsurile și citările AI la fiecare cerere.
--
-- Găsit la decizia BM: pe un volum sintetic (204 000 de răspunsuri AI, 1,1 milioane de citări), `brand_competition` dura
-- 15 secunde, iar
-- `brand_competition_channels` (care o cheamă) era oprită la limita de 8 secunde a utilizatorilor autentificați.
-- Tot timpul era în partea de AI a matricei:
--   - `private.ai_assistant_scope` era chemată de două ori pentru brand, de două ori pentru fiecare competitor și o dată
--     pentru data datelor; fiecare apel aducea toate răspunsurile perioadei, cu tot cu textul lor;
--   - citările fiecărui competitor se căutau extrăgând gazda din fiecare adresă citată în perioadă, pentru fiecare competitor.
-- Lista de diferențe (`brand_competition_gaps`) compara fiecare răspuns cu fiecare observație a competitorilor.
--
--   1. `ai_citations.domain`: domeniul citării, calculat o dată la scriere (coloană generată), cu index;
--   2. `brand_competition`: numitorul și cifrele brandului din totalurile zilnice (decizia BM); competitorii într-o singură
--      trecere; citările lor prin indexul pe domeniu. Regula de potrivire a domeniilor rămâne cea dinainte;
--   3. `brand_competition_gaps`: citește doar coloanele de care are nevoie și caută observația pe cheia ei unică.
--
-- Aceleași semnături, aceleași câmpuri și aceleași valori. Formulele și registrul nu se schimbă.
-- Decizia: docs/decisions.md, BP.

-- 1. Domeniul citării ------------------------------------------------------------------------------------------------------------
-- Aceeași valoare ca `metrics.citation_domain(url)`, folosită deja de totalurile zilnice și de „Surse citate”. Coloana e
-- generată: nu o scrie nimeni și nu poate rămâne în urmă față de adresă. Comparația pe coloană poate folosi indexul și
-- pentru un utilizator autentificat (sub RLS, o condiție pe o funcție nu poate).
alter table public.ai_citations
  add column domain text generated always as (metrics.citation_domain(url)) stored;
comment on column public.ai_citations.domain is
  'Domeniul adresei citate: gazda, cu litere mici, fără „www.” (metrics.citation_domain). Coloană generată (decizia BP).';
create index ai_citations_brand_domain_idx on public.ai_citations (tenant_id, brand_id, domain, crawl_at);

-- 2. Matricea --------------------------------------------------------------------------------------------------------------------
create or replace function public.brand_competition(p_brand_id uuid, p_start date, p_end date, p_kind text default 'custom')
returns jsonb language plpgsql stable set search_path = '' as $function$
declare
  v_brand   record;
  v_set     record;
  v_ai      boolean;
  v_na      jsonb;
  v_ai_cells jsonb := '{}'::jsonb;
  v_cit_cells jsonb := '{}'::jsonb;
  v_rec_cells jsonb := '{}'::jsonb;
  v_valid   bigint;
  m         record;
  v_e       jsonb;
  v_num     bigint;
  v_cit     bigint;
  v_status  text;
  v_entities jsonb;
  v_seo_top  jsonb;
  v_seo_vis  jsonb;
  v_listen   jsonb;
  v_social   jsonb;
  v_days     integer := p_end - p_start + 1;
  v_from_ts  timestamptz := p_start::timestamp at time zone 'Europe/Bucharest';
  v_to_ts    timestamptz := (p_end + 1)::timestamp at time zone 'Europe/Bucharest';
  -- Listening și reclame pentru competitori (Y).
  v_ml_connected  boolean;
  v_ads_connected boolean;
  v_ml_cells  jsonb := '{}'::jsonb;
  v_sov_cells jsonb := '{}'::jsonb;
  v_ads_shown jsonb := '{}'::jsonb;
  v_ads_new   jsonb := '{}'::jsonb;
  v_ads_brand jsonb;
  v_words     text[];
  v_ids       text[];
  v_n         bigint;
  v_new       bigint;
  v_cfrom     date;
  v_cto       date;
  v_complete  boolean;
  v_cov_days  integer;
  v_cov       numeric;
  v_reason    text;
  v_total     numeric;
  v_all_ok    boolean;
  v_ads_asof  date;
  -- Social public pe competitori (Planable Competitors).
  v_cs        jsonb;
  v_cad_cells jsonb := '{}'::jsonb;
  v_fol_cells jsonb := '{}'::jsonb;
  v_ipp_cells jsonb := '{}'::jsonb;
  v_c         jsonb;
  v_own_posts numeric;
  v_own_eng   numeric;
  -- AI din totaluri și dintr-o singură trecere pe competitori (decizia BP).
  v_asof      date;
  v_pres      jsonb;
  v_cits      jsonb;
begin
  perform private.ai_check(p_brand_id, p_start, p_end, null, null);
  if coalesce(p_kind, '') not in ('custom', 'mtd', 'yoy') then raise exception 'Tip de perioadă necunoscut: %', p_kind using errcode = '22023'; end if;
  select b.id, b.name, b.tenant_id into v_brand from public.brands b where b.id = p_brand_id;
  select cs.id, cs.version, cs.effective_from into v_set from public.competitor_sets cs
  where cs.brand_id = p_brand_id and cs.effective_from <= p_end order by cs.effective_from desc limit 1;
  if v_set.id is null then
    return jsonb_build_object('has_set', false);
  end if;

  select jsonb_build_array(jsonb_build_object('id', v_brand.id, 'name', v_brand.name, 'kind', 'brand', 'label', v_brand.name))
         || coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'kind', 'competitor', 'label', 'C' || x.rn) order by x.rn), '[]'::jsonb)
    into v_entities
  from (select mm.id, mm.name, row_number() over (order by mm.sort_order, mm.name) as rn from public.competitor_set_members mm where mm.competitor_set_id = v_set.id) x;

  -- AI: același numitor (răspunsurile valide ale brandului) pentru toate entitățile. Numitorul și cifrele brandului vin din
  -- totalurile zilnice (decizia BM): asistenții, fără Google AI Overviews, ca în `private.ai_assistant_scope`.
  v_ai := private.brand_source_connected(p_brand_id, 'seomonitor');
  select coalesce(sum(d.valid), 0), coalesce(sum(d.present), 0), coalesce(sum(d.owned_citation), 0), max(d.crawl_at)
    into v_valid, v_num, v_cit, v_asof
  from public.ai_answer_daily_current d
  where d.tenant_id = v_brand.tenant_id and d.brand_id = p_brand_id and d.crawl_at between p_start and p_end
    and d.engine <> 'google_ai_overview';
  v_status := case when not v_ai then 'not_connected' when coalesce(v_valid, 0) = 0 then 'unavailable' when v_valid < 50 then 'insufficient_sample' else 'ok' end;

  -- Brandul.
  v_ai_cells := v_ai_cells || jsonb_build_object(p_brand_id::text, jsonb_build_object('value', case when v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_num, v_valid, 100) end, 'unit', 'percent', 'status', v_status, 'coverage', null, 'reason', null));
  v_cit_cells := v_cit_cells || jsonb_build_object(p_brand_id::text, jsonb_build_object('value', case when v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_cit, v_valid, 100) end, 'unit', 'percent', 'status', v_status, 'coverage', null, 'reason', null));

  -- Competitorii, toți într-o singură trecere: prezențe din observațiile de competiție, în răspunsurile valide ale brandului.
  select coalesce(jsonb_object_agg(q.id, q.n), '{}'::jsonb) into v_pres
  from (
    select mm.id, count(distinct (o.engine, o.keyword_id, o.crawl_at, o.device)) as n
    from public.competitor_set_members mm
    join public.ai_brand_observations o
      on o.tenant_id = v_brand.tenant_id and o.brand_id = p_brand_id and o.crawl_at between p_start and p_end
     and o.engine <> 'google_ai_overview' and o.observed_domain = mm.domain and o.present
    join public.ai_answers a
      on a.tenant_id = o.tenant_id and a.brand_id = o.brand_id and a.engine = o.engine and a.keyword_id = o.keyword_id
     and a.crawl_at = o.crawl_at and a.device = o.device
    where mm.competitor_set_id = v_set.id and mm.domain is not null and a.status <> 'technical_error'
    group by mm.id
  ) q;

  -- Citările pe domeniul competitorului sau pe un subdomeniu al lui. Regula de potrivire e cea dinainte, neschimbată (ultima
  -- condiție din fiecare ramură). Ce se schimbă e drumul până la rânduri: domeniile citate în perioadă se iau din totalurile
  -- zilnice, se păstrează cele care pot aparține competitorului, iar citările lor se citesc prin indexul pe
  -- `ai_citations.domain`. Condiția de candidat e mai largă decât regula, deci nu poate pierde nicio citare.
  -- Un domeniu de competitor cu caractere de șablon sau gol nu are candidați siguri: pentru el rămâne trecerea prin toate citările.
  select coalesce(jsonb_object_agg(q.id, q.n), '{}'::jsonb) into v_cits
  from (
    select x.id, count(distinct (x.engine, x.keyword_id, x.crawl_at, x.device)) as n
    from (
      select cand.id, c.engine, c.keyword_id, c.crawl_at, c.device
      from (
        select mm.id, mm.domain as member_domain, dd.domain
        from public.competitor_set_members mm
        join (select distinct d.domain from public.ai_cited_domain_daily_current d
              where d.tenant_id = v_brand.tenant_id and d.brand_id = p_brand_id and d.crawl_at between p_start and p_end
                and d.engine <> 'google_ai_overview') dd
          on dd.domain in (mm.domain, 'www.' || mm.domain) or 'www.' || dd.domain = mm.domain
          or dd.domain like '%.' || mm.domain or ('www.' || dd.domain) like '%.' || mm.domain
        where mm.competitor_set_id = v_set.id and mm.domain is not null
          and mm.domain !~ '[%_\\]' and mm.domain not in ('', 'www.')
      ) cand
      join public.ai_citations c
        on c.tenant_id = v_brand.tenant_id and c.brand_id = p_brand_id and c.domain = cand.domain
       and c.crawl_at between p_start and p_end and c.engine <> 'google_ai_overview'
      join public.ai_answers a
        on a.tenant_id = c.tenant_id and a.brand_id = c.brand_id and a.engine = c.engine and a.keyword_id = c.keyword_id
       and a.crawl_at = c.crawl_at and a.device = c.device
      where a.status <> 'technical_error'
        and (lower(regexp_replace(substring(c.url from '^[a-z]+://([^/?#]+)'), '^www\.', '')) in (cand.member_domain, 'www.' || cand.member_domain)
             or lower(substring(c.url from '^[a-z]+://([^/?#]+)')) like '%.' || cand.member_domain)
      union all
      select mm.id, c.engine, c.keyword_id, c.crawl_at, c.device
      from public.competitor_set_members mm
      join public.ai_citations c
        on c.tenant_id = v_brand.tenant_id and c.brand_id = p_brand_id
       and c.crawl_at between p_start and p_end and c.engine <> 'google_ai_overview'
      join public.ai_answers a
        on a.tenant_id = c.tenant_id and a.brand_id = c.brand_id and a.engine = c.engine and a.keyword_id = c.keyword_id
       and a.crawl_at = c.crawl_at and a.device = c.device
      where mm.competitor_set_id = v_set.id and mm.domain is not null
        and (mm.domain ~ '[%_\\]' or mm.domain in ('', 'www.'))
        and a.status <> 'technical_error'
        and (lower(regexp_replace(substring(c.url from '^[a-z]+://([^/?#]+)'), '^www\.', '')) in (mm.domain, 'www.' || mm.domain)
             or lower(substring(c.url from '^[a-z]+://([^/?#]+)')) like '%.' || mm.domain)
    ) x
    group by x.id
  ) q;

  for m in select mm.id, mm.domain from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    v_num := coalesce((v_pres ->> m.id::text)::bigint, 0);
    v_cit := coalesce((v_cits ->> m.id::text)::bigint, 0);
    v_ai_cells := v_ai_cells || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when m.domain is null or v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_num, v_valid, 100) end,
      'unit', 'percent', 'status', case when m.domain is null then 'unavailable' else v_status end, 'coverage', null,
      'reason', case when m.domain is null then 'Competitorul nu are domeniu în setul de competitori.' end));
    v_cit_cells := v_cit_cells || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when m.domain is null or v_status in ('not_connected', 'unavailable') then null else metrics.ratio(v_cit, v_valid, 100) end,
      'unit', 'percent', 'status', case when m.domain is null then 'unavailable' else v_status end, 'coverage', null,
      'reason', case when m.domain is null then 'Competitorul nu are domeniu în setul de competitori.' end));
  end loop;

  -- Rânduri fără date pentru o parte din entități: N/A cu motiv.
  v_na := jsonb_build_object('value', null, 'unit', 'percent', 'status', 'unavailable', 'coverage', null);
  select jsonb_object_agg(e ->> 'id', v_na || jsonb_build_object('reason', 'Colectarea nu marchează recomandarea explicită a unui brand.'))
    into v_rec_cells from jsonb_array_elements(v_entities) e;

  v_seo_top := private.competition_registry_cell(v_brand.tenant_id, p_brand_id, 'seomonitor_keywords_top10', p_start, p_end, p_kind, '{"device": "desktop"}');
  v_seo_vis := private.competition_registry_cell(v_brand.tenant_id, p_brand_id, 'seomonitor_visibility_latest', p_start, p_end, p_kind, '{"device": "desktop"}');
  -- Deciziile AF: brandul din registru (mentions_count v2, doar română), ca și competitorii.
  v_listen := private.competition_registry_cell(v_brand.tenant_id, p_brand_id, 'mentions_count', p_start, p_end, p_kind, '{}');
  v_social := jsonb_build_object('value', (select metrics.ratio(count(*)::numeric, greatest((p_end - p_start + 1)::numeric / 7, 1)) from public.social_posts sp
                                           where sp.brand_id = p_brand_id and sp.published_at >= (p_start::timestamp at time zone 'Europe/Bucharest')
                                             and sp.published_at < ((p_end + 1)::timestamp at time zone 'Europe/Bucharest')),
                                 'unit', 'count', 'coverage', null, 'reason', null,
                                 'status', case when private.brand_source_connected(p_brand_id, 'planable_analytics') then 'ok' else 'not_connected' end);
  if v_social ->> 'status' = 'not_connected' then v_social := v_social || jsonb_build_object('value', null); end if;

  -- Social public pe competitori (Y-13): Planable Competitors. Brandul: ritmul din postările lui (ca mai sus), urmăritorii din
  -- social_daily (suma, pe conturi, a ultimei valori din perioadă, ca în ecranul Social) și interacțiunile pe postare ale paginii
  -- proprii din aceeași comparație Planable ca a competitorilor.
  v_cs := private.competitor_social(p_brand_id, v_set.id, p_start, p_end);
  v_cad_cells := jsonb_build_object(p_brand_id::text, v_social);
  v_fol_cells := jsonb_build_object(p_brand_id::text, case
    when not private.brand_source_connected(p_brand_id, 'planable_analytics') then jsonb_build_object('value', null, 'unit', 'count', 'status', 'not_connected', 'coverage', null, 'reason', null)
    else (select jsonb_build_object('value', sum(l.followers), 'unit', 'count', 'status', case when count(*) = 0 then 'unavailable' else 'ok' end, 'coverage', null,
                                    'reason', case when count(*) = 0 then 'Niciun cont al brandului nu are urmăritori raportați în perioadă.' end)
          from (select distinct on (sd.platform, sd.account_id) sd.followers from public.social_daily sd
                where sd.brand_id = p_brand_id and sd.date between p_start and p_end and sd.followers is not null
                order by sd.platform, sd.account_id, sd.date desc) l)
  end);
  select sum(d.posts), sum(d.engagement) into v_own_posts, v_own_eng from public.competitor_social_daily d
  where d.brand_id = p_brand_id and d.is_own and d.date between p_start and p_end;
  v_ipp_cells := jsonb_build_object(p_brand_id::text, case
    when not exists (select 1 from public.competitor_trackers t where t.brand_id = p_brand_id and t.source = 'planable_competitors')
      then jsonb_build_object('value', null, 'unit', 'count', 'status', 'not_connected', 'coverage', null, 'reason', 'Comparația cu profilurile publice ale competitorilor nu a fost încă colectată.')
    when coalesce(v_own_posts, 0) = 0 then jsonb_build_object('value', null, 'unit', 'count', 'status', case when v_own_posts = 0 then 'base_zero' else 'unavailable' end, 'coverage', null,
      'reason', 'Pagina proprie nu are postări în comparația din perioadă.')
    else jsonb_build_object('value', metrics.ratio(v_own_eng, v_own_posts), 'unit', 'count', 'status', 'ok', 'coverage', null, 'reason', null)
  end);
  for m in select mm.id from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    v_c := v_cs -> m.id::text;
    v_cad_cells := v_cad_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', v_c -> 'posts_per_week', 'unit', 'count', 'status', v_c ->> 'status', 'coverage', v_c -> 'coverage', 'reason', v_c ->> 'reason'));
    v_fol_cells := v_fol_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', v_c -> 'followers', 'unit', 'count', 'status', v_c ->> 'status', 'coverage', v_c -> 'coverage', 'reason', v_c ->> 'reason'));
    v_ipp_cells := v_ipp_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', v_c -> 'interactions_per_post', 'unit', 'count',
      'status', case when v_c ->> 'status' in ('ok', 'partial') and jsonb_typeof(v_c -> 'interactions_per_post') <> 'number' then 'base_zero' else v_c ->> 'status' end,
      'coverage', v_c -> 'coverage',
      'reason', case when v_c ->> 'status' in ('ok', 'partial') and jsonb_typeof(v_c -> 'interactions_per_post') <> 'number' then 'Nicio postare a competitorului în perioadă.' else v_c ->> 'reason' end));
  end loop;

  -- Listening pe competitori (Y-3): mențiunile cuvintelor Planable de tip „competitor” atribuite competitorului (lista lui sau
  -- numele lui), publicate în perioadă (Europe/Bucharest). O mențiune găsită de două cuvinte ale aceluiași competitor se numără o dată.
  -- Acoperirea: zilele perioadei pe care colectarea le-a citit pentru toate cuvintele competitorului.
  v_ml_connected := exists (select 1 from public.competitor_trackers t where t.brand_id = p_brand_id and t.source = 'planable_listening');
  v_ml_cells := v_ml_cells || jsonb_build_object(p_brand_id::text, v_listen);
  for m in select mm.id, mm.name, mm.listening_keywords from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    v_words := case when cardinality(m.listening_keywords) > 0 then m.listening_keywords else array[m.name] end;
    select count(*), max(t.covered_from), min(t.covered_to), coalesce(bool_and(t.complete), false), coalesce(array_agg(t.external_id), '{}')
      into v_n, v_cfrom, v_cto, v_complete, v_ids
    from public.competitor_trackers t
    where t.brand_id = p_brand_id and t.source = 'planable_listening'
      and lower(btrim(t.label)) in (select lower(btrim(w)) from unnest(v_words) w);
    if not v_ml_connected then
      v_ml_cells := v_ml_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', null, 'unit', 'count', 'status', 'not_connected', 'coverage', null,
        'reason', 'Mențiunile competitorilor nu au fost încă colectate (cuvinte urmărite de tip „competitor”).'));
      continue;
    end if;
    if v_n = 0 then
      v_ml_cells := v_ml_cells || jsonb_build_object(m.id::text, jsonb_build_object('value', null, 'unit', 'count', 'status', 'unavailable', 'coverage', null,
        'reason', 'Niciun cuvânt urmărit de tip „competitor” nu corespunde competitorului (căutat: ' || array_to_string(v_words, ', ') || ').'));
      continue;
    end if;
    v_cov_days := greatest(0, least(p_end, v_cto) - greatest(p_start, coalesce(v_cfrom, p_start)) + 1);
    v_cov := round(v_cov_days::numeric / v_days, 4);
    select count(distinct cm.native_id) into v_num from public.competitor_mentions cm
    where cm.brand_id = p_brand_id and cm.keyword_id = any (v_ids) and cm.published_at >= v_from_ts and cm.published_at < v_to_ts
      and not metrics.mention_other_language(null, cm.language_detected);
    v_reason := case
      when v_cov_days = 0 then 'Perioada e în afara zilelor colectate pentru acest competitor (' || coalesce(to_char(v_cfrom, 'DD.MM.YYYY'), '…') || ' – ' || to_char(v_cto, 'DD.MM.YYYY') || ').'
      when v_cov < 1 then 'Mențiunile competitorului sunt colectate doar pentru ' || coalesce(to_char(v_cfrom, 'DD.MM.YYYY'), '…') || ' – ' || to_char(v_cto, 'DD.MM.YYYY') || '.'
      when not v_complete then 'Ultima colectare nu a citit toate mențiunile competitorului.'
    end;
    v_ml_cells := v_ml_cells || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when v_cov_days = 0 then null else v_num end, 'unit', 'count',
      'status', case when v_cov_days = 0 then 'unavailable' when v_cov < 1 or not v_complete then 'partial' else 'ok' end,
      'coverage', v_cov, 'reason', v_reason));
  end loop;

  -- Share of voice în mențiuni: mențiunile entității / mențiunile tuturor entităților din tabel, aceeași perioadă și aceeași sursă.
  -- Cere toți competitorii completi (altfel cota s-ar împărți la un total incomplet) și o valoare pentru brand. Celula brandului
  -- e cea din registru, unde o zi fără mențiuni nu e confirmată de sursă, deci e de obicei „parțială”: cota preia starea ei.
  select bool_and(c.value ->> 'status' = 'ok'), sum((c.value ->> 'value')::numeric) into v_all_ok, v_total
  from jsonb_each(v_ml_cells) c where c.key <> p_brand_id::text;
  v_all_ok := coalesce(v_all_ok, false) and v_listen ->> 'status' in ('ok', 'partial') and jsonb_typeof(v_listen -> 'value') = 'number';
  v_total := coalesce(v_total, 0) + case when v_all_ok then (v_listen ->> 'value')::numeric else 0 end;
  for v_e in select value from jsonb_array_elements(v_entities) loop
    v_sov_cells := v_sov_cells || jsonb_build_object(v_e ->> 'id', case
      when not v_all_ok then jsonb_build_object('value', null, 'unit', 'percent', 'status', 'unavailable', 'coverage', null,
        'reason', 'Cota se calculează când mențiunile tuturor competitorilor sunt complete în perioadă și brandul are mențiuni colectate.')
      when v_total = 0 then jsonb_build_object('value', null, 'unit', 'percent', 'status', 'base_zero', 'coverage', null,
        'reason', 'Nicio mențiune în perioadă pentru brand și competitori.')
      else jsonb_build_object('value', metrics.ratio((v_ml_cells -> (v_e ->> 'id') ->> 'value')::numeric, v_total, 100), 'unit', 'percent',
        'status', v_listen ->> 'status', 'coverage', null,
        'reason', case when v_listen ->> 'status' = 'partial' then 'Mențiunile brandului sunt parțiale în registru: zilele fără mențiuni nu sunt confirmate de sursă.' end)
    end);
  end loop;

  -- Reclame (Y-5): creative-urile advertiserilor competitorului afișate în România, după intervalul declarat de Google.
  -- Acoperirea: până la ziua datelor celei mai vechi colectări dintre advertiserii lui (Google dă tot istoricul păstrat).
  v_ads_connected := exists (select 1 from public.competitor_trackers t where t.brand_id = p_brand_id and t.source = 'google_ads_transparency');
  v_ads_brand := jsonb_build_object('value', null, 'unit', 'count', 'status', 'unavailable', 'coverage', null,
    'reason', 'Reclamele brandului sunt în Paid media, din conturile proprii; din biblioteca publică de reclame Google se colectează doar competitorii.');
  v_ads_shown := jsonb_build_object(p_brand_id::text, v_ads_brand);
  v_ads_new := jsonb_build_object(p_brand_id::text, v_ads_brand);
  for m in select mm.id, mm.ads_advertiser_ids from public.competitor_set_members mm where mm.competitor_set_id = v_set.id loop
    v_reason := null;
    if not v_ads_connected then
      v_reason := 'Reclamele competitorilor nu au fost încă colectate (biblioteca publică de reclame Google).';
      v_status := 'not_connected';
    elsif cardinality(m.ads_advertiser_ids) = 0 then
      v_reason := 'Competitorul nu are ID de advertiser Google în setul de competitori.';
      v_status := 'unavailable';
    else
      select count(*), min(t.covered_to), coalesce(bool_and(t.complete), false) into v_n, v_cto, v_complete
      from public.competitor_trackers t
      where t.brand_id = p_brand_id and t.source = 'google_ads_transparency' and t.external_id = any (m.ads_advertiser_ids);
      if v_n = 0 then
        v_reason := 'ID-urile de advertiser ale competitorului nu au fost încă interogate; apar după următoarea colectare.';
        v_status := 'unavailable';
      else
        v_cov_days := greatest(0, least(p_end, v_cto) - p_start + 1);
        v_cov := round(v_cov_days::numeric / v_days, 4);
        if v_cov_days = 0 then
          v_reason := 'Perioada e după ultima colectare (date până la ' || to_char(v_cto, 'DD.MM.YYYY') || ').';
          v_status := 'unavailable';
        else
          v_status := case when v_cov < 1 or not v_complete or v_n < cardinality(m.ads_advertiser_ids) then 'partial' else 'ok' end;
          v_reason := case
            when v_n < cardinality(m.ads_advertiser_ids) then 'Nu toate ID-urile de advertiser ale competitorului au fost încă interogate.'
            when not v_complete then 'Ultima colectare nu a citit toate reclamele competitorului.'
            when v_cov < 1 then 'Date până la ' || to_char(v_cto, 'DD.MM.YYYY') || '.'
          end;
          select count(*) filter (where a.first_shown <= p_end and a.last_shown >= p_start),
                 count(*) filter (where a.first_shown between p_start and p_end)
            into v_num, v_new
          from public.competitor_ads a
          where a.brand_id = p_brand_id and a.source = 'google_ads_transparency' and a.region_code = 'RO'
            and a.advertiser_id = any (m.ads_advertiser_ids);
        end if;
      end if;
    end if;
    v_ads_shown := v_ads_shown || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when v_status in ('ok', 'partial') then v_num end, 'unit', 'count', 'status', v_status,
      'coverage', case when v_status in ('ok', 'partial') then v_cov end, 'reason', v_reason));
    v_ads_new := v_ads_new || jsonb_build_object(m.id::text, jsonb_build_object(
      'value', case when v_status in ('ok', 'partial') then v_new end, 'unit', 'count', 'status', v_status,
      'coverage', case when v_status in ('ok', 'partial') then v_cov end, 'reason', v_reason));
  end loop;

  return jsonb_build_object('has_set', true, 'entities', v_entities, 'set_version', v_set.version, 'effective_from', v_set.effective_from,
    'data_as_of', v_asof,
    'groups', jsonb_build_array(
      jsonb_build_object('dimension', 'ai', 'title', 'Vizibilitate în AI', 'source', 'Răspunsuri AI', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'ai_mention_rate', 'label', 'Rata de mențiune', 'direction', 'higher_is_better',
          'definition', '100 × răspunsuri valide în care apare entitatea / răspunsuri valide (aceleași întrebări și platforme pentru toți).', 'cells', v_ai_cells),
        jsonb_build_object('key', 'ai_citation_rate', 'label', 'Rată de citare', 'direction', 'higher_is_better',
          'definition', '100 × răspunsuri valide care citează domeniul entității / răspunsuri valide.', 'cells', v_cit_cells),
        jsonb_build_object('key', 'ai_recommendation_rate', 'label', 'Rata de recomandare', 'direction', 'higher_is_better',
          'definition', '100 × răspunsuri valide care recomandă explicit entitatea / răspunsuri valide.', 'cells', v_rec_cells))),
      jsonb_build_object('dimension', 'seo', 'title', 'Căutări și SEO', 'source', 'Poziții în căutări', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'seomonitor_keywords_top10', 'label', 'Cuvinte în Top 10 (desktop)', 'direction', 'higher_is_better',
          'definition', 'Cuvinte-cheie urmărite cu poziția 1–10 la ultima observație.',
          'cells', (select jsonb_object_agg(e ->> 'id', case when e ->> 'kind' = 'brand' then v_seo_top else v_na || jsonb_build_object('unit', 'count', 'reason', 'Pozițiile organice ale competitorilor nu sunt colectate.') end) from jsonb_array_elements(v_entities) e)),
        jsonb_build_object('key', 'seomonitor_visibility_latest', 'label', 'Vizibilitate (desktop)', 'direction', 'higher_is_better',
          'definition', 'Scorul de vizibilitate pe cuvintele-cheie urmărite, la ultima observație.',
          'cells', (select jsonb_object_agg(e ->> 'id', case when e ->> 'kind' = 'brand' then v_seo_vis else v_na || jsonb_build_object('unit', 'score', 'reason', 'Vizibilitatea competitorilor nu e colectată.') end) from jsonb_array_elements(v_entities) e)))),
      jsonb_build_object('dimension', 'social', 'title', 'Social media', 'source', 'Profiluri publice', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'social_cadence', 'label', 'Postări pe săptămână', 'direction', 'neutral',
          'definition', 'Postări publicate în perioadă / numărul de săptămâni ale perioadei (pentru competitori, ale zilelor colectate din profilurile lor publice).',
          'cells', v_cad_cells),
        jsonb_build_object('key', 'social_followers', 'label', 'Urmăritori', 'direction', 'higher_is_better',
          'definition', 'Suma, pe conturi sau profiluri, a ultimei valori a urmăritorilor din perioadă.',
          'cells', v_fol_cells),
        jsonb_build_object('key', 'social_interactions_per_post', 'label', 'Interacțiuni pe postare', 'direction', 'higher_is_better',
          'definition', 'Interacțiunile postărilor publicate în perioadă / postările din perioadă, din comparația profilurilor publice. Interacțiunile competitorilor sunt colectate din pagina publică, iar ale paginii proprii sunt raportate de platformă.',
          'cells', v_ipp_cells))),
      jsonb_build_object('dimension', 'listening', 'title', 'Social listening', 'source', 'Mențiuni', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'mentions_count', 'label', 'Mențiuni', 'direction', 'neutral',
          'definition', 'Mențiuni distincte publicate în perioadă: pentru brand, ale cuvintelor de tip „brand”; pentru competitori, ale cuvintelor de tip „competitor” atribuite lor în set.',
          'cells', v_ml_cells),
        jsonb_build_object('key', 'mentions_sov', 'label', 'Cota de voce (mențiuni)', 'direction', 'higher_is_better',
          'definition', '100 × mențiunile entității / mențiunile brandului și ale tuturor competitorilor din set, în aceeași perioadă. Doar când toate sunt complete.',
          'cells', v_sov_cells))),
      jsonb_build_object('dimension', 'ads', 'title', 'Reclame Google', 'source', 'Biblioteca publică de reclame Google (România)', 'rows', jsonb_build_array(
        jsonb_build_object('key', 'ads_shown', 'label', 'Reclame afișate', 'direction', 'neutral',
          'definition', 'Reclame (creative) distincte ale advertiserilor competitorului pe care Google le declară afișate în România cel puțin o zi din perioadă. Nu arată buget, reach sau eficiență.',
          'cells', v_ads_shown),
        jsonb_build_object('key', 'ads_new', 'label', 'Reclame noi', 'direction', 'neutral',
          'definition', 'Reclame a căror primă afișare în România, declarată de Google, cade în perioadă.',
          'cells', v_ads_new)))
    ));
end;
$function$;

-- 3. „Unde apare competiția și noi lipsim” ------------------------------------------------------------------------------------------
create or replace function public.brand_competition_gaps(p_brand_id uuid, p_start date, p_end date)
returns jsonb language plpgsql stable set search_path = '' as $function$
declare v_set uuid; v_tenant uuid;
begin
  perform private.ai_check(p_brand_id, p_start, p_end, null, null);
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  select cs.id into v_set from public.competitor_sets cs where cs.brand_id = p_brand_id and cs.effective_from <= p_end order by cs.effective_from desc limit 1;
  if v_set is null then return jsonb_build_object('has_set', false); end if;
  if not private.brand_source_connected(p_brand_id, 'seomonitor') then return jsonb_build_object('has_set', true, 'connected', false); end if;
  return jsonb_build_object('has_set', true, 'connected', true, 'gaps', coalesce((
    with last_answer as (
      -- Doar coloanele folosite mai jos, direct din `ai_answers`: fără textul răspunsurilor și fără numele grupului.
      select distinct on (a.keyword_id, a.engine) a.keyword_id, a.engine, a.crawl_at, a.device, a.status
      from public.ai_answers a
      where a.tenant_id = v_tenant and a.brand_id = p_brand_id
        and a.crawl_at between p_start and p_end and a.status <> 'technical_error'
      order by a.keyword_id, a.engine, a.crawl_at desc
    ),
    members as (
      select mm.id, mm.name, mm.domain, row_number() over (order by mm.sort_order, mm.name) as rn
      from public.competitor_set_members mm where mm.competitor_set_id = v_set
    ),
    present as (
      -- Observația se caută pe cheia ei unică completă (tenant, site, motor, keyword, zi, dispozitiv, domeniu): cel mult un
      -- rând pentru fiecare pereche (răspuns, concurent), deci `exists` dă exact rândurile pe care le dădea îmbinarea.
      select l.keyword_id, l.engine, l.status, mm.id as member_id, mm.name, 'C' || mm.rn as label
      from last_answer l
      cross join members mm
      where l.status <> 'brand_present'
        and exists (select 1 from public.ai_brand_observations o
                    where o.tenant_id = v_tenant and o.brand_id = p_brand_id and o.engine = l.engine and o.keyword_id = l.keyword_id
                      and o.crawl_at = l.crawl_at and o.device = l.device and o.observed_domain = mm.domain and o.present)
    )
    select jsonb_agg(jsonb_build_object(
      'id', p.keyword_id || ':' || p.engine, 'dimension', 'ai',
      'subject', coalesce((select k.keyword from public.keywords k where k.brand_id = p_brand_id and k.keyword_id = p.keyword_id limit 1), p.keyword_id)
                 || ' (' || case private.ai_engine_ui(p.engine) when 'chatgpt' then 'ChatGPT' when 'gemini' then 'Gemini' when 'perplexity' then 'Perplexity' else 'AI Overview' end || ')',
      'competitors', p.competitors,
      'brand', case p.status when 'refusal' then 'Motorul a refuzat răspunsul' else 'Absent din ultimul răspuns' end) order by p.keyword_id, p.engine)
    from (select keyword_id, engine, min(status) as status, jsonb_agg(jsonb_build_object('label', label, 'name', name, 'detail', 'Prezent în ultimul răspuns') order by label) as competitors
          from present group by keyword_id, engine) p
  ), '[]'::jsonb));
end;
$function$;

-- 4. Gardă -----------------------------------------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname in ('brand_competition', 'brand_competition_gaps', 'brand_competition_channels') and p.prosecdef) then
    raise exception 'funcțiile paginii Concurență trebuie să rămână INVOKER (RLS al utilizatorului)';
  end if;
end $$;
