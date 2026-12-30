-- BP: partea de AI a paginii „Concurență” citește din totalurile zilnice și prin indexul pe domeniul citării.
-- Regula de potrivire a domeniilor competitorilor e cea dinainte; testul o verifică pe cazurile-limită și față de o
-- numărătoare de referință făcută cu expresia veche, direct pe rândurile brute.
-- Seed: seomonitor T1 = 5000…0010; set competitori 1A (4000…0011): competitor1..3.test. Admin T1 = 3000…0001, client T1 = 3000…0004.
begin;
create extension if not exists pgtap with schema extensions;
select * from no_plan();

-- Un competitor cu un caracter de șablon în domeniu: pentru el rămâne trecerea prin toate citările (regula veche folosea LIKE).
insert into public.competitor_set_members (tenant_id, brand_id, competitor_set_id, name, domain, sort_order)
values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '40000000-0000-0000-0000-000000000011', 'Competitor șablon', 'comp_titor9.test', 9);

-- Asistenți, ziua d-3: 12 răspunsuri (5 cu brand, 5 fără, 1 refuz, 1 eroare tehnică). Rezumate AI, d-3: 2. Asistenți, d-10: 3.
insert into public.ai_answers (tenant_id, brand_id, source_id, campaign_id, engine, surface, device, keyword_id, crawl_at, content, my_brand_present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001'::uuid, '20000000-0000-0000-0000-000000000011'::uuid, '50000000-0000-0000-0000-000000000010'::uuid, '1', 'openai', 'ai_search', 'none', n::text, current_date - 3,
       'Răspuns ' || n, case when n <= 5 then true when n <= 10 then false end,
       case when n <= 5 then 'brand_present' when n <= 10 then 'brand_absent' when n = 11 then 'refusal' else 'technical_error' end,
       '7', 1, now(), repeat('a', 64), 't'
from generate_series(1, 12) n
union all
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'google_ai_overview', 'ai_overview', 'desktop', 'o' || n, current_date - 3,
       'Rezumat ' || n, false, 'brand_absent', '7', 1, now(), repeat('a', 64), 't'
from generate_series(1, 2) n
union all
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', 'gemini', 'ai_search', 'none', n::text, current_date - 10,
       'Vechi ' || n, false, 'brand_absent', '7', 1, now(), repeat('a', 64), 't'
from generate_series(1, 3) n;

insert into public.ai_citations (tenant_id, brand_id, source_id, engine, device, keyword_id, crawl_at, url, position, is_own_domain, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', v.engine, v.device, v.k, current_date - v.ago, v.url,
       row_number() over (), v.own, now(), repeat('a', 64), 't'
from (values
  ('openai', 'none', '1', 3, 'https://www.1a.test/produs', true),
  ('openai', 'none', '1', 3, 'https://competitor1.test/a', false),
  -- două gazde ale aceluiași competitor în același răspuns: un singur răspuns
  ('openai', 'none', '2', 3, 'https://www.competitor1.test/b', false),
  ('openai', 'none', '2', 3, 'https://blog.competitor1.test/c', false),
  -- gazdă cu majuscule: se potrivește
  ('openai', 'none', '3', 3, 'https://WWW.Competitor1.TEST/d', false),
  -- protocol cu majuscule: regula veche nu îl citește; rămâne necitit
  ('openai', 'none', '4', 3, 'HTTPS://competitor1.test/e', false),
  -- nume care doar seamănă, domeniu continuat, port: nu sunt ale competitorului
  ('openai', 'none', '5', 3, 'https://notcompetitor1.test/f', false),
  ('openai', 'none', '5', 3, 'https://competitor1.test.evil.example/g', false),
  ('openai', 'none', '5', 3, 'https://competitor1.test:8080/h', false),
  ('openai', 'none', '6', 3, 'https://shop.eu.competitor2.test/x', false),
  -- competitorul cu șablon: `_` ține locul oricărui caracter, ca în regula veche
  ('openai', 'none', '7', 3, 'https://x.compatitor9.test/y', false),
  ('openai', 'none', '8', 3, 'https://comp_titor9.test/z', false),
  -- răspuns cu eroare tehnică și rezumat AI: nu intră
  ('openai', 'none', '12', 3, 'https://competitor1.test/eroare', false),
  ('google_ai_overview', 'desktop', 'o1', 3, 'https://competitor1.test/rezumat', false),
  -- altă zi
  ('gemini', 'none', '1', 10, 'https://competitor1.test/vechi', false)
) v (engine, device, k, ago, url, own);

insert into public.ai_brand_observations (tenant_id, brand_id, source_id, campaign_id, engine, device, keyword_id, crawl_at, observed_domain, is_own_brand, present, status, attributed_group_id, mapping_version, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', '1', v.engine, v.device, v.k, current_date - 3, v.d, false, v.present, 'brand_absent', '7', 1, now(), repeat('a', 64), 't'
from (values
  ('openai', 'none', '1', 'competitor1.test', true),
  ('openai', 'none', '6', 'competitor1.test', true),
  ('openai', 'none', '9', 'competitor1.test', false),
  ('openai', 'none', '12', 'competitor1.test', true),
  ('google_ai_overview', 'desktop', 'o1', 'competitor1.test', true),
  ('openai', 'none', '2', 'competitor2.test', true)
) v (engine, device, k, d, present);

-- O celulă din rândul dat al matricei: valoarea, pentru brand (`null`) sau pentru competitorul cu domeniul dat.
create function pg_temp.cell(p_doc jsonb, p_row text, p_domain text) returns numeric language sql as $$
  select (r -> 'cells' -> coalesce((select m.id::text from public.competitor_set_members m
                                    where m.competitor_set_id = '40000000-0000-0000-0000-000000000011' and m.domain = p_domain),
                                   '20000000-0000-0000-0000-000000000011') ->> 'value')::numeric
  from jsonb_array_elements(p_doc -> 'groups') g, jsonb_array_elements(g -> 'rows') r
  where g ->> 'dimension' = 'ai' and r ->> 'key' = p_row;
$$;
-- Numărătoarea de referință: regula veche, cuvânt cu cuvânt, pe rândurile brute (fără totaluri și fără coloana `domain`).
create function pg_temp.old_citations(p_domain text, p_start date, p_end date) returns bigint language sql as $$
  select count(distinct (c.engine, c.keyword_id, c.crawl_at, c.device))
  from public.ai_citations c
  join public.ai_answers s on s.brand_id = c.brand_id and s.engine = c.engine and s.keyword_id = c.keyword_id and s.crawl_at = c.crawl_at and s.device = c.device
  where c.brand_id = '20000000-0000-0000-0000-000000000011' and s.crawl_at between p_start and p_end and s.engine <> 'google_ai_overview'
    and s.status <> 'technical_error'
    and (lower(regexp_replace(substring(c.url from '^[a-z]+://([^/?#]+)'), '^www\.', '')) in (p_domain, 'www.' || p_domain)
         or lower(substring(c.url from '^[a-z]+://([^/?#]+)')) like '%.' || p_domain);
$$;
create function pg_temp.plan(p_sql text) returns text language plpgsql as $$
declare r record; t text := '';
begin
  for r in execute 'explain (costs off) ' || p_sql loop t := t || r."QUERY PLAN" || E'\n'; end loop;
  return t;
end;
$$;

-- BP1. Valorile, cu zilele încă nepregătite (totalurile se numără din rândurile brute) --------------------------------------------
select is((select count(*)::int from public.ai_daily_pending where brand_id = '20000000-0000-0000-0000-000000000011'), 2, 'BP1: cele două zile scrise sunt marcate, nepregătite');

select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
create temporary table snap on commit drop as
select 'raw7'::text as state, public.brand_competition('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) as doc
union all
select 'raw14', public.brand_competition('20000000-0000-0000-0000-000000000011', current_date - 13, current_date);
grant all on snap to public;

select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_mention_rate', null), metrics.ratio(5, 11, 100),
          'BP1: brandul, 5 din 11 răspunsuri valide ale asistenților (fără eroarea tehnică și fără rezumatele AI)');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_citation_rate', null), metrics.ratio(1, 11, 100), 'BP1: citarea proprie a brandului');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_mention_rate', 'competitor1.test'), metrics.ratio(2, 11, 100),
          'BP1: prezența competitorului: doar observațiile cu prezență, din răspunsuri valide ale asistenților');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_mention_rate', 'competitor2.test'), metrics.ratio(1, 11, 100), 'BP1: al doilea competitor');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_mention_rate', 'competitor3.test'), 0::numeric, 'BP1: un competitor fără nicio apariție are 0, nu lipsă');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_citation_rate', 'competitor1.test'), metrics.ratio(3, 11, 100),
          'BP1: citările competitorului: domeniul, www și subdomeniile lui, o dată pe răspuns; nu protocolul cu majuscule, numele asemănătoare, portul, eroarea tehnică sau rezumatele AI');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_citation_rate', 'competitor2.test'), metrics.ratio(1, 11, 100), 'BP1: subdomeniu pe două niveluri');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_citation_rate', 'competitor3.test'), 0::numeric, 'BP1: fără citări: 0');
select is(pg_temp.cell((select doc from snap where state = 'raw7'), 'ai_citation_rate', 'comp_titor9.test'), metrics.ratio(2, 11, 100),
          'BP1: domeniul cu caracter de șablon păstrează potrivirea veche');
select is((select doc ->> 'data_as_of' from snap where state = 'raw7'), (current_date - 3)::text, 'BP1: data datelor = ultima colectare a asistenților din perioadă');
select is(pg_temp.cell((select doc from snap where state = 'raw14'), 'ai_citation_rate', 'competitor1.test'), metrics.ratio(4, 14, 100),
          'BP1: o perioadă mai lungă adaugă ziua mai veche, la numărător și la numitor');
select is((select doc ->> 'has_set' from snap where state = 'raw7'), 'true', 'BP1: setul de competitori în vigoare');

-- BP2. Aceeași numărătoare ca regula veche, pentru fiecare competitor și ambele perioade -------------------------------------------
reset role;
select is(pg_temp.cell((select doc from snap where state = s.state), 'ai_citation_rate', m.domain),
          metrics.ratio(pg_temp.old_citations(m.domain, s.d0, current_date), s.valid, 100),
          format('BP2: %s, %s: citările sunt cele ale regulii vechi', m.domain, s.state))
from (values ('raw7', current_date - 6, 11), ('raw14', current_date - 13, 14)) s (state, d0, valid),
     public.competitor_set_members m
where m.competitor_set_id = '40000000-0000-0000-0000-000000000011'
order by s.state, m.domain;

-- BP3. După pregătirea totalurilor, matricea e identică ---------------------------------------------------------------------------
select is((public.refresh_ai_daily('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', 30) ->> 'remaining')::int, 0, 'BP3: totalurile pregătite');
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
select is(public.brand_competition('20000000-0000-0000-0000-000000000011', current_date - 6, current_date), (select doc from snap where state = 'raw7'),
          'BP3: 7 zile: aceeași matrice din totaluri pregătite ca din rânduri brute');
select is(public.brand_competition('20000000-0000-0000-0000-000000000011', current_date - 13, current_date), (select doc from snap where state = 'raw14'),
          'BP3: 14 zile: la fel');

-- BP4. „Unde apare competiția și noi lipsim”: aceleași rânduri ------------------------------------------------------------------------
select is((select jsonb_agg(g ->> 'id' order by g ->> 'id') from jsonb_array_elements(public.brand_competition_gaps('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) -> 'gaps') g),
          '["6:openai", "o1:google_ai_overview"]'::jsonb,
          'BP4: competitor prezent în ultimul răspuns valid în care brandul lipsește; răspunsul cu brand și eroarea tehnică nu intră');

-- BP5. Citările unui domeniu se citesc prin index și pentru un utilizator autentificat (sub RLS) -------------------------------------
-- Planul se judecă pe un volum cu statistici (20.000 de citări, 200 de domenii, 100 de zile), ca în producție. Pe cele
-- câteva rânduri de mai sus, orice index al tabelei costă la fel, iar alegerea dintre indexul pe domeniu și cel pe zi
-- (decizia CF-28) ar fi întâmplătoare.
reset role;
insert into public.ai_citations (tenant_id, brand_id, source_id, engine, device, keyword_id, crawl_at, url, position, is_own_domain, collected_at, payload_hash, schema_version)
select '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000011', '50000000-0000-0000-0000-000000000010', 'openai', 'none', 'volum',
       current_date - d, 'https://volum' || n || '.test/' || d, 1, false, now(), repeat('a', 64), 't'
from generate_series(1, 200) n, generate_series(0, 99) d;
analyze public.ai_citations;
select tests.authenticate_as('30000000-0000-0000-0000-000000000004');
set local enable_seqscan = off;
select matches(pg_temp.plan($q$select 1 from public.ai_citations c
    where c.tenant_id = '10000000-0000-0000-0000-000000000001' and c.brand_id = '20000000-0000-0000-0000-000000000011'
      and c.domain = 'competitor1.test' and c.crawl_at between current_date - 6 and current_date$q$),
  'ai_citations_brand_domain_idx[^\n]*\n[^\n]*Cond: [^\n]*domain = ',
  'BP5: domeniul e condiție de index, nu filtru aplicat după RLS');
reset enable_seqscan;

-- BP6. Acces ------------------------------------------------------------------------------------------------------------------------
select tests.authenticate_as('30000000-0000-0000-0000-000000000011');
select throws_ok($$ select public.brand_competition('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) $$, '42501', null, 'BP6: alt client: refuzat');
select throws_ok($$ select public.brand_competition_gaps('20000000-0000-0000-0000-000000000011', current_date - 6, current_date) $$, '42501', null, 'BP6: la fel pentru diferențe');
select is((select count(*)::int from public.ai_citations where brand_id = '20000000-0000-0000-0000-000000000011'), 0, 'BP6: alt client nu vede citările, nici prin coloana nouă');

-- BP7. Structura --------------------------------------------------------------------------------------------------------------------
reset role;
select is((select a.attgenerated::text from pg_catalog.pg_attribute a where a.attrelid = 'public.ai_citations'::regclass and a.attname = 'domain'), 's',
          'BP7: `domain` e coloană generată: nu o scrie nimeni');
select is((select count(*)::int from public.ai_citations c where c.domain is distinct from metrics.citation_domain(c.url)), 0,
          'BP7: `domain` = metrics.citation_domain(url), pe toate rândurile');
select throws_ok($$ update public.ai_citations set domain = 'altceva.test' where url = 'https://competitor1.test/a' $$, '428C9', null, 'BP7: coloana nu poate fi scrisă');
select has_index('public', 'ai_citations', 'ai_citations_brand_domain_idx', array['tenant_id', 'brand_id', 'domain', 'crawl_at'], 'BP7: index pe domeniul citării');
select is((select count(*)::int from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('brand_competition', 'brand_competition_gaps', 'brand_competition_channels') and not p.prosecdef
             and exists (select 1 from unnest(p.proconfig) s where s = 'search_path=""')), 3,
          'BP7: funcțiile paginii rămân INVOKER, cu search_path gol');
select doesnt_match(pg_catalog.pg_get_functiondef('public.brand_competition(uuid, date, date, text)'::regprocedure), 'ai_assistant_scope\s*\(',
                    'BP7: matricea nu mai aduce toate răspunsurile perioadei pentru fiecare competitor');

select * from finish();
rollback;
