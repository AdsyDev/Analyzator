-- Decizia CJ (30 dec. 2026): Disease intelligence, al doilea tip de spațiu, lângă Brand intelligence.
-- (a) `brands.intelligence_type` alege meniul și paginile spațiului; brandurile existente rămân `brand`.
-- (b) `disease_reports` ține raportul de cercetare al bolii, pe perioadă. Conținutul e al clientului, deci stă aici, sub RLS,
--     nu în codul aplicației. Forma lui `content`: docs/contracts/disease-report.md.
-- Aditivă: aplicația publicată înainte de migrație nu citește nimic din ce apare aici.

alter table public.brands
  add column intelligence_type text not null default 'brand'
  constraint brands_intelligence_type_check check (intelligence_type in ('brand', 'disease'));

comment on column public.brands.intelligence_type is 'Tipul spațiului (decizia CJ): brand = Brand intelligence, disease = Disease intelligence.';

create table public.disease_reports (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null,
  brand_id     uuid not null,
  period_start date not null,
  period_end   date not null,
  report_date  date not null,
  title        text not null check (length(trim(title)) between 1 and 200),
  subtitle     text check (subtitle is null or length(trim(subtitle)) between 1 and 200),
  -- Fără `coalesce`, o cheie lipsă ar da NULL, iar un CHECK cu NULL trece.
  content      jsonb not null check (coalesce(jsonb_typeof(content -> 'sections'), '') = 'object'),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (period_start <= period_end),
  -- Cheia naturală a importului: același raport, încărcat din nou, se înlocuiește.
  unique (tenant_id, brand_id, period_start, period_end),
  foreign key (tenant_id, brand_id) references public.brands (tenant_id, id) on delete restrict
);

comment on table public.disease_reports is 'Rapoartele Disease intelligence (decizia CJ), scrise doar de worker (disease-report).';

create trigger disease_reports_updated_at before update on public.disease_reports
  for each row execute function private.set_updated_at();
create trigger disease_reports_audit after insert or update or delete on public.disease_reports
  for each row execute function private.audit_row();

revoke all on public.disease_reports from public, anon, authenticated;
grant select on public.disease_reports to authenticated;
grant all on public.disease_reports to service_role;

alter table public.disease_reports enable row level security;
create policy disease_reports_select on public.disease_reports for select to authenticated
  using (brand_id in (select private.accessible_brand_ids()));
create policy disease_reports_insert on public.disease_reports for insert to authenticated with check (false);
create policy disease_reports_update on public.disease_reports for update to authenticated using (false);
create policy disease_reports_delete on public.disease_reports for delete to authenticated using (false);
