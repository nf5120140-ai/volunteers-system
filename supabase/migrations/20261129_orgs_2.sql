-- Multi-organization support, part 2: isolation policies and org-aware functions

-- every data row is visible / writable only inside the user's own organization
do $$
declare t text;
begin
  foreach t in array array['regions','facilities','volunteers','volunteer_facilities','custom_fields','transactions',
                           'reports','documents','messages','journal','backups'] loop
    execute format('create policy org_iso on %I as restrictive for all using (org_id = my_org()) with check (org_id = my_org())', t);
  end loop;
end $$;
create policy org_iso on profiles as restrictive for all
  using (org_id = my_org() or id = auth.uid()) with check (org_id = my_org());

-- shared integration secrets (Gemini, Yemot) and login logs: platform owner only
create policy platform_only on app_settings as restrictive for all using (is_platform()) with check (is_platform());
create policy platform_only on login_attempts as restrictive for all using (is_platform()) with check (is_platform());

-- organizations
create policy org_read on organizations for select using (id = my_org() or is_platform());
create policy org_update on organizations for update
  using ((id = my_org() and is_admin()) or is_platform()) with check ((id = my_org() and is_admin()) or is_platform());
create policy org_insert on organizations for insert with check (is_platform());

-- files: which organization owns a storage object
create or replace function storage_org(p_name text) returns uuid language sql stable security definer set search_path = public as $$
  select case split_part(p_name, '/', 1)
    when 'org' then (select id from organizations where id::text = split_part(p_name, '/', 2))
    when 'recordings' then (select org_id from reports where id::text = split_part(split_part(p_name, '/', 2), '.', 1))
    when 'volunteers' then (select org_id from volunteers where id::text = split_part(p_name, '/', 2))
    when 'receipts' then (select org_id from transactions where receipt_path = p_name limit 1)
  end
$$;
create policy files_org_iso on storage.objects as restrictive for all
  using (bucket_id <> 'files' or storage_org(name) = my_org())
  with check (bucket_id <> 'files' or storage_org(name) = my_org());

-- joining an organization with its invite code
create or replace function join_org(p_code text) returns json language plpgsql security definer set search_path = public as $$
declare o organizations%rowtype; r text;
begin
  if auth.uid() is null then raise exception 'יש להתחבר קודם'; end if;
  if (select org_id from profiles where id = auth.uid()) is not null then
    return json_build_object('ok', true, 'already', true);
  end if;
  select * into o from organizations where join_code = upper(trim(p_code));
  if not found then raise exception 'קוד ההצטרפות שגוי'; end if;
  r := case when exists (select 1 from profiles where org_id = o.id and role = 'admin') then 'pending' else 'admin' end;
  update profiles set org_id = o.id, role = r where id = auth.uid();
  return json_build_object('ok', true, 'org', o.name, 'role', r);
end $$;

create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
declare o uuid;
begin
  select id into o from organizations where join_code = upper(trim(coalesce(new.raw_user_meta_data->>'join_code', '')));
  insert into profiles(id, email, full_name, role, org_id)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.email),
          case when o is not null and not exists (select 1 from profiles where org_id = o and role = 'admin') then 'admin' else 'pending' end,
          o);
  return new;
end $$;

-- platform owner: list organizations (no volunteer data)
create or replace function platform_orgs() returns json language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform() then raise exception 'אין הרשאה'; end if;
  return coalesce((select json_agg(json_build_object(
      'id', o.id, 'name', o.name, 'slug', o.slug, 'join_code', o.join_code, 'created_at', o.created_at,
      'require_call_login', o.require_call_login,
      'admins', (select coalesce(json_agg(p.email), '[]'::json) from profiles p where p.org_id = o.id and p.role = 'admin'),
      'users', (select count(*) from profiles p where p.org_id = o.id)
    ) order by o.created_at) from organizations o), '[]'::json);
end $$;

create or replace function platform_new_code(p_org uuid) returns text language plpgsql security definer set search_path = public as $$
declare c text := upper(substr(md5(gen_random_uuid()::text), 1, 8));
begin
  if not is_platform() then raise exception 'אין הרשאה'; end if;
  update organizations set join_code = c where id = p_org;
  return c;
end $$;

-- volunteer portal per organization (slug in the URL; phone numbers are unique across all orgs)
create or replace function portal_info(p_slug text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('name', o.name, 'slug', o.slug, 'ivr_number', setting('ivr_number') #>> '{}',
                           'require_call_login', o.require_call_login)
  from organizations o where o.slug = coalesce(nullif(p_slug, ''), 'main')
$$;
create or replace function portal_info() returns json language sql stable security definer set search_path = public as
$$ select portal_info('main') $$;

create or replace function vol_login_start(p_phone text, p_id text, p_slug text) returns json language plpgsql security definer set search_path = public as $$
declare ph text := norm_digits(p_phone); idn text := norm_digits(p_id); v volunteers%rowtype; tok uuid; fails int; rid uuid;
        o organizations%rowtype;
begin
  select count(*) into fails from login_attempts where phone = ph and not ok and at > now() - interval '15 minutes';
  if fails >= 5 then raise exception 'יותר מדי ניסיונות. נסו שוב בעוד רבע שעה'; end if;
  select * into o from organizations where slug = coalesce(nullif(p_slug, ''), 'main');
  select * into v from volunteers where norm_digits(phone) = ph and ltrim(norm_digits(id_number),'0') = ltrim(idn,'0')
    and status = 'active' and org_id = o.id;
  if not found then
    insert into login_attempts(phone, ok) values (ph, false);
    raise exception 'הפרטים אינם תואמים';
  end if;
  insert into login_attempts(phone, ok) values (ph, true);
  if o.require_call_login and coalesce(setting('ivr_number') #>> '{}', '') <> '' then
    insert into login_requests(volunteer_id, phone) values (v.id, norm_digits(v.phone)) returning id into rid;
    return json_build_object('mode', 'call', 'request_id', rid, 'ivr_number', setting('ivr_number') #>> '{}');
  end if;
  insert into volunteer_sessions(volunteer_id) values (v.id) returning token into tok;
  return json_build_object('mode', 'direct', 'token', tok, 'name', v.full_name);
end $$;
create or replace function vol_login_start(p_phone text, p_id text) returns json language sql security definer set search_path = public as
$$ select vol_login_start(p_phone, p_id, 'main') $$;

-- backups per organization; the daily cron call (no user) backs up every organization
create or replace function snapshot_data(p_org uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare t text; out jsonb := '{}'::jsonb; rows jsonb;
begin
  foreach t in array array['regions','profiles','facilities','volunteers','volunteer_facilities','custom_fields',
    'reports','transactions','documents','messages','journal'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from %I x where org_id = $1', t) into rows using p_org;
    out := out || jsonb_build_object(t, rows);
  end loop;
  return out;
end $$;

create or replace function make_org_backup(p_kind text, p_org uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare d jsonb := snapshot_data(p_org); c jsonb := '{}'::jsonb; k text; bid uuid;
begin
  for k in select jsonb_object_keys(d) loop c := c || jsonb_build_object(k, jsonb_array_length(d->k)); end loop;
  insert into backups(kind, created_by, counts, size_bytes, data, org_id)
  values (p_kind, auth.uid(), c, octet_length(d::text), d, p_org) returning id into bid;
  delete from backups where org_id = p_org and kind = 'auto' and created_at < now() - interval '30 days';
  delete from backups where org_id = p_org and kind = 'manual' and created_at < now() - interval '90 days';
  return bid;
end $$;

create or replace function make_backup(p_kind text default 'auto') returns uuid language plpgsql security definer set search_path = public as $$
declare o uuid; bid uuid;
begin
  if auth.uid() is not null then return make_org_backup(p_kind, my_org()); end if;
  for o in select id from organizations loop bid := make_org_backup(p_kind, o); end loop;
  return bid;
end $$;

create or replace function pay_reports(p_ids uuid[], p_method text, p_date date) returns uuid language plpgsql security definer set search_path = public as $$
declare s numeric; n int; tx uuid;
begin
  if not is_admin() then raise exception 'אין הרשאה'; end if;
  select coalesce(sum(total),0), count(*) into s, n from reports
    where id = any(p_ids) and status = 'approved' and org_id = my_org();
  if n = 0 then raise exception 'אין דיווחים מאושרים לתשלום'; end if;
  insert into transactions(kind, date, amount, category, description, method, org_id)
  values ('expense', coalesce(p_date, current_date), s, 'תשלום מתנדבים', 'תשלום עבור ' || n || ' דיווחים', p_method, my_org())
  returning id into tx;
  update reports set status = 'paid', paid_at = now(), payout_tx = tx
    where id = any(p_ids) and status = 'approved' and org_id = my_org();
  return tx;
end $$;

-- internal helpers are not callable from the website
revoke execute on function snapshot_data(uuid), make_org_backup(text, uuid) from public, anon, authenticated;
revoke execute on function snapshot_data(), make_backup(text), setting(text) from public, anon, authenticated;
