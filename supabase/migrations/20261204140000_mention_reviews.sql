-- Etapa 5, punctul 9 din planul machetei (decizia BE): revizuirea sentimentului din aplicație.
--
--   1. `mentions.first_seen_at`: momentul primei colectări a unei mențiuni (de acum încolo), pentru „Timp până la revizuire”;
--   2. `mentions.source_sentiment`: eticheta dată de sursă, păstrată la prima revizuire umană;
--   3. `mention_reviews`: jurnalul revizuirilor. Inserarea trece prin RLS, iar triggerul pune eticheta pe mențiune
--      (ca la tranzițiile analizelor). Revizuiesc `strategist` și `agency_admin` (decizia AU-1);
--   4. `brand_listening_overview`: sentimentul automat folosește eticheta sursei și pentru mențiunile revizuite;
--   5. `brand_mention_review_summary`: câte mențiuni s-au revizuit în perioadă și mediana timpului până la revizuire.
-- Politicile existente de pe `mentions` rămân neschimbate (scrierea directă rămâne închisă).

-- 1. Momentul primei colectări ---------------------------------------------------------------------------------------------

-- Fără valoare implicită la adăugare: mențiunile existente rămân NULL (necunoscut). `collected_at` se rescrie la fiecare
-- colectare, deci momentul lor de intrare nu se mai poate afla și nu se deduce (decizia AT-12).
alter table public.mentions add column first_seen_at timestamptz;
alter table public.mentions alter column first_seen_at set default now();
comment on column public.mentions.first_seen_at is
  'Momentul în care mențiunea a intrat prima dată în Analyzator (decizia BE). NULL = intrată înainte de 4 dec. 2026, moment necunoscut. Nu se schimbă la colectările următoare.';

-- Colectările următoare fac upsert pe aceeași cheie: momentul primei intrări rămâne cel de la început, orice ar trimite.
create function private.mentions_keep_first_seen() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.first_seen_at := old.first_seen_at;
  return new;
end;
$$;
revoke all on function private.mentions_keep_first_seen() from public, anon, authenticated;
create trigger mentions_keep_first_seen before update on public.mentions
  for each row execute function private.mentions_keep_first_seen();

-- 2. Eticheta sursei ---------------------------------------------------------------------------------------------------------

alter table public.mentions add column source_sentiment text
  check (source_sentiment in ('positive', 'neutral', 'negative', 'unknown'));
comment on column public.mentions.source_sentiment is
  'Sentimentul dat de sursă, păstrat la prima revizuire umană din aplicație (decizia BE). NULL = mențiunea nu e revizuită (eticheta sursei e în `sentiment`) sau a fost revizuită pe altă cale, fără ca eticheta sursei să se fi păstrat.';

-- 3. Jurnalul revizuirilor ---------------------------------------------------------------------------------------------------

create table public.mention_reviews (
  id                bigint generated always as identity primary key,
  tenant_id         uuid not null,
  brand_id          uuid not null,
  -- Cheia naturală a mențiunii în brand (`mentions.native_id`), aceeași pe care o primește interfața.
  mention_native_id text not null,
  sentiment         text not null check (sentiment in ('positive', 'neutral', 'negative')),
  -- Eticheta umană de dinainte; NULL = prima revizuire a mențiunii.
  from_sentiment    text check (from_sentiment in ('positive', 'neutral', 'negative')),
  actor_id          uuid not null references auth.users (id) on delete restrict,
  occurred_at       timestamptz not null default now(),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict,
  foreign key (tenant_id, brand_id, mention_native_id) references public.mentions (tenant_id, brand_id, native_id) on delete restrict
);
comment on table public.mention_reviews is
  'Jurnalul revizuirilor de sentiment (decizia BE): un rând la fiecare etichetă pusă de un om pe o mențiune. Doar adăugare; eticheta de pe mențiune o pune triggerul. Scriu strategist și agency_admin (AU-1).';
create index mention_reviews_mention_idx on public.mention_reviews (tenant_id, brand_id, mention_native_id, occurred_at);
create index mention_reviews_occurred_idx on public.mention_reviews (tenant_id, brand_id, occurred_at);

-- SECURITY DEFINER: scrierea pe `mentions` e închisă utilizatorilor (politica de UPDATE e `false`), deci eticheta o pune
-- triggerul, după ce verifică el însuși cine scrie. Rolul se verifică înaintea mențiunii: cine nu revizuiește nu află
-- nici dacă mențiunea există.
create function private.apply_mention_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_tenant uuid;
  v_m      public.mentions%rowtype;
begin
  if v_uid is null or new.brand_id is null or not private.has_brand_role(new.brand_id, private.reviewer_roles()) then
    raise exception 'Doar strategistul sau administratorul agenției poate revizui sentimentul' using errcode = '42501';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = new.brand_id;
  select * into v_m from public.mentions m
  where m.tenant_id = v_tenant and m.brand_id = new.brand_id and m.native_id = new.mention_native_id
  for update;
  if not found then
    raise exception 'Mențiune inexistentă' using errcode = 'P0002';
  end if;
  if v_m.url is null and coalesce(v_m.text, '') = '' then
    raise exception 'Mențiunea nu are text sau link și nu poate fi revizuită' using errcode = '23514';
  end if;
  if v_m.sentiment_reviewed_by is not null and v_m.sentiment = new.sentiment then
    raise exception 'Mențiunea are deja această etichetă' using errcode = '23514';
  end if;

  new.tenant_id := v_m.tenant_id;
  new.actor_id := v_uid;
  new.occurred_at := now();
  new.from_sentiment := case when v_m.sentiment_reviewed_by is not null and v_m.sentiment in ('positive', 'neutral', 'negative') then v_m.sentiment end;

  -- La prima revizuire, eticheta sursei se mută în `source_sentiment`; la următoarele rămâne cea păstrată.
  update public.mentions
  set source_sentiment = case when sentiment_reviewed_by is null then sentiment else source_sentiment end,
      sentiment = new.sentiment,
      sentiment_reviewed_by = v_uid,
      sentiment_reviewed_at = new.occurred_at
  where id = v_m.id;
  return new;
end;
$$;
revoke all on function private.apply_mention_review() from public, anon, authenticated;

create trigger mention_reviews_apply before insert on public.mention_reviews
  for each row execute function private.apply_mention_review();
create trigger mention_reviews_immutable before update or delete on public.mention_reviews
  for each row execute function private.prevent_update();

alter table public.mention_reviews enable row level security;
revoke all on public.mention_reviews from public, anon, authenticated;
grant select on public.mention_reviews to authenticated;
-- Restul coloanelor le completează triggerul; utilizatorul nu le poate trimite.
grant insert (brand_id, mention_native_id, sentiment) on public.mention_reviews to authenticated;
grant all on public.mention_reviews to service_role;

-- Citește oricine are acces la brand: rezultatul revizuirii e deja pe mențiunea pe care o vede și clientul.
-- WITH CHECK rulează după triggerul BEFORE INSERT, care a verificat deja același rol. Rolurile sunt scrise aici, ca la
-- adnotări: `private.reviewer_roles()` e doar a triggerelor și nu se deschide utilizatorilor pentru asta.
create policy mention_reviews_select on public.mention_reviews for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy mention_reviews_insert on public.mention_reviews for insert to authenticated
  with check (private.has_brand_role(brand_id, array['agency_admin', 'strategist']::public.membership_role[]));
create policy mention_reviews_update on public.mention_reviews for update to authenticated using (false);
create policy mention_reviews_delete on public.mention_reviews for delete to authenticated using (false);

-- 4. Sentimentul automat rămâne al sursei --------------------------------------------------------------------------------------

-- Până acum nicio mențiune nu se revizuia din aplicație, deci `sentiment` era eticheta sursei. De acum, pentru o mențiune
-- revizuită, `sentiment` e eticheta omului; distribuția „automată” citește eticheta sursei din `source_sentiment`, iar
-- unde ea nu s-a păstrat, mențiunea se numără la „fără sentiment de la sursă”, nu cu eticheta omului.
do $$
declare
  v_def text;
  v_old constant text := $q$m.sentiment, m.author_is_owned, m.author_name, m.author_username, m.engagement$q$;
  v_new constant text := $q$case when m.sentiment_reviewed_by is null then m.sentiment else coalesce(m.source_sentiment, 'unknown') end as sentiment,
           m.author_is_owned, m.author_name, m.author_username, m.engagement$q$;
begin
  select pg_get_functiondef('public.brand_listening_overview(uuid, date, date)'::regprocedure) into v_def;
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'brand_listening_overview nu mai are coloanele așteptate în baza mențiunilor';
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;

-- 5. Timpul până la revizuire ---------------------------------------------------------------------------------------------------

-- Secundele dintre prima intrare a mențiunii și revizuire. NULL când una dintre ele lipsește sau când ordinea e imposibilă.
create function metrics.review_delay_seconds(p_first_seen timestamptz, p_reviewed timestamptz)
returns numeric language sql immutable set search_path = '' as $$
  select case when p_first_seen is null or p_reviewed is null or p_reviewed < p_first_seen then null
              else extract(epoch from (p_reviewed - p_first_seen))::numeric end;
$$;
comment on function metrics.review_delay_seconds(timestamptz, timestamptz) is
  'Secundele de la prima intrare a mențiunii până la revizuire (decizia BE). NULL dacă lipsește un moment sau revizuirea e înaintea intrării.';

revoke all on all functions in schema metrics from public, anon;
grant execute on all functions in schema metrics to authenticated, service_role;

-- Mențiunile revizuite pentru prima dată în perioadă (zile în Europe/Bucharest, după momentul revizuirii, nu al publicării)
-- și mediana timpului până la revizuire, pe cele cu momentul intrării cunoscut. Cele fără el se numără în `unmeasured`.
-- `can_review` spune interfeței dacă apelantul are rolul care scrie în jurnal; regula însăși e în RLS și în trigger.
create function public.brand_mention_review_summary(p_brand_id uuid, p_start date, p_end date)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  v_tenant uuid;
  v_from   timestamptz;
  v_to     timestamptz;
  r        record;
begin
  if (select auth.uid()) is null or not private.has_brand_access(p_brand_id) then
    raise exception 'Nu ai acces la acest spațiu de brand' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 400 then
    raise exception 'Perioadă invalidă' using errcode = '22023';
  end if;
  select b.tenant_id into v_tenant from public.brands b where b.id = p_brand_id;
  v_from := (p_start::timestamp) at time zone 'Europe/Bucharest';
  v_to := ((p_end + 1)::timestamp) at time zone 'Europe/Bucharest';

  select count(*) as reviewed,
         count(x.delay) as measured,
         round((percentile_cont(0.5) within group (order by x.delay))::numeric) as median_seconds
    into r
  from (
    select metrics.review_delay_seconds(m.first_seen_at, f.reviewed_at) as delay
    from (select mr.mention_native_id, min(mr.occurred_at) as reviewed_at
          from public.mention_reviews mr
          where mr.tenant_id = v_tenant and mr.brand_id = p_brand_id
          group by mr.mention_native_id) f
    join public.mentions m on m.tenant_id = v_tenant and m.brand_id = p_brand_id and m.native_id = f.mention_native_id
    where f.reviewed_at >= v_from and f.reviewed_at < v_to
  ) x;

  return jsonb_build_object(
    'connected', private.brand_source_connected(p_brand_id, 'planable_listening'),
    'can_review', private.has_brand_role(p_brand_id, array['agency_admin', 'strategist']::public.membership_role[]),
    'reviewed', r.reviewed, 'measured', r.measured, 'unmeasured', r.reviewed - r.measured,
    'median_seconds', r.median_seconds);
end;
$$;
comment on function public.brand_mention_review_summary(uuid, date, date) is
  'Revizuirea sentimentului (decizia BE): mențiunile revizuite prima dată în perioadă, câte au momentul intrării cunoscut și mediana timpului până la revizuire, în secunde. SECURITY INVOKER; verifică has_brand_access (E8).';
revoke all on function public.brand_mention_review_summary(uuid, date, date) from public, anon;
grant execute on function public.brand_mention_review_summary(uuid, date, date) to authenticated, service_role;
