-- SE Visible (decizia CF, etapa 3): întrebările urmărite la asistenții AI stau în `keywords`, lângă cuvintele de căutare,
-- ca până acum (de acolo își ia pagina textul întrebării unui răspuns, prin `private.ai_question`). Diferența față de
-- arhivă: întrebările SE Visible nu sunt și cuvinte de căutare. Coloana `kind` le desparte, iar „sursa curentă a
-- cuvintelor” (termenii de brand urmăriți, cota de căutare) numără doar cuvintele de căutare (decizia CF-21).
--
-- Nimic altceva nu se schimbă: răspunsurile, citările și prezențele SE Visible intră în tabelele existente, cu cele
-- patru platforme ale produsului, iar subiectele SE Visible sunt grupuri cu identificator propriu (`sv-…`).

alter table public.keywords
  add column kind text not null default 'search' check (kind in ('search', 'ai_prompt'));

comment on column public.keywords.kind is
  'search = cuvânt de căutare urmărit (poate fi și întrebare AI, în arhivă); ai_prompt = întrebare urmărită doar la asistenții AI (SE Visible). Decizia CF-21.';

-- Conexiunea care a citit cel mai recent cuvintele de căutare ale brandului. Întrebările AI nu contează: altfel o
-- colectare SE Visible mai nouă decât cea de poziții ar lăsa brandul fără niciun termen „urmărit”.
create or replace function private.brand_keyword_source(p_tenant_id uuid, p_brand_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  select k.source_id from public.keywords k
  where k.tenant_id = p_tenant_id and k.brand_id = p_brand_id and k.kind = 'search'
  order by k.collected_at desc, k.source_id
  limit 1;
$$;
