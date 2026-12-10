-- Decizia CE: contul de client al agenției primește acces de citire la clientul demonstrativ „Demo” (brandul „Cont Demo”),
-- la cererea proprietarului produsului, ca prezentările să se poată face și din perspectiva unui client.
--
-- Ce face: adaugă un cont EXISTENT și confirmat ca `client_viewer` în clientul marcat `is_demo` și îi dă acces la brandul
-- demonstrativ. Nu creează conturi, nu trimite emailuri, nu schimbă rolul unei persoane deja membre, nu restabilește un acces
-- revocat și nu atinge niciun client real. Jurnalul de audit primește rândurile prin triggerele obișnuite, cu actor „system”
-- (nu există un om autentificat în migrare), iar `granted_by` rămâne gol.
-- Funcția nu poate fi chemată de nimeni din aplicație sau din worker: o rulează doar migrarea.

create function private.demo_grant_viewer(p_email text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_tenant uuid;
  v_brand uuid;
  v_user uuid;
  v_revoked boolean;
begin
  select t.id, b.id into v_tenant, v_brand
  from public.tenants t join public.brands b on b.tenant_id = t.id
  where t.is_demo and t.status = 'active' and b.slug = 'cont-demo' and b.status = 'active'
  order by t.created_at, t.id limit 1;
  if v_brand is null then
    return jsonb_build_object('status', 'no_demo');
  end if;
  -- Aceeași poartă ca generatorul: refuză orice client care nu e marcat demonstrativ.
  perform private.demo_require(v_tenant, v_brand);

  select u.id into v_user
  from auth.users u
  where lower(u.email) = lower(btrim(p_email)) and u.deleted_at is null and u.email_confirmed_at is not null
  limit 1;
  if v_user is null then
    return jsonb_build_object('status', 'no_user');
  end if;

  insert into public.memberships (tenant_id, user_id, role)
  values (v_tenant, v_user, 'client_viewer')
  on conflict (tenant_id, user_id) do nothing;

  select m.revoked_at is not null into v_revoked
  from public.memberships m where m.tenant_id = v_tenant and m.user_id = v_user;
  if v_revoked then
    return jsonb_build_object('status', 'revoked', 'tenant_id', v_tenant, 'brand_id', v_brand);
  end if;

  insert into public.brand_access (tenant_id, brand_id, user_id, granted_by)
  values (v_tenant, v_brand, v_user, null)
  on conflict (tenant_id, brand_id, user_id) do nothing;

  return jsonb_build_object('status', 'ok', 'tenant_id', v_tenant, 'brand_id', v_brand);
end $$;

revoke all on function private.demo_grant_viewer(text) from public, anon, authenticated, service_role;

select private.demo_grant_viewer('hi@adsymphony.ro');
