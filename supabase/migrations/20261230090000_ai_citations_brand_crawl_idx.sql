-- CF-28: colectorul SE Visible găsește ultima zi din arhiva de citări fără să treacă prin toată tabela.
--
-- Prima rulare reală (30 dec. 2026) s-a oprit înainte de orice scriere:
--   GET ai_citations: HTTP 500 57014 canceling statement due to statement timeout
-- Colectorul întreabă, pentru fiecare brand, care e ultima zi scrisă de o altă conexiune (arhiva sursei vechi), în
-- răspunsuri, citări și prezențe: `tenant_id`, `brand_id`, `source_id <> conexiunea`, `order by crawl_at desc limit 1`.
-- `ai_answers` și `ai_brand_observations` au index pe (client, brand, zi, motor); `ai_citations` avea doar cheia unică
-- (…, motor, întrebare, zi, …) și indexul pe domeniu, deci întrebarea citea toate citările tabelei și le sorta.
--
-- Indexul pune ziua imediat după brand, iar conexiunea după zi: ultima zi a altei conexiuni se găsește de la capătul
-- indexului, iar rândurile conexiunii curente (tot mai multe, pe măsură ce SE Visible scrie) se sar din index, fără
-- citirea tabelei. Nicio schimbare de date, de formule sau de permisiuni.
-- Decizia: docs/decisions.md, CF-28. Contract: docs/contracts/sevisible.md.

set statement_timeout = 0;
create index if not exists ai_citations_brand_crawl_idx
  on public.ai_citations (tenant_id, brand_id, crawl_at, source_id);
reset statement_timeout;
