-- Multi-organization support, part 1 (additive only)
create table if not exists organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,30}$'),
  join_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  require_call_login boolean not null default false,
  created_at timestamptz not null default now()
);
alter table organizations enable row level security;

insert into organizations(id, name, slug, require_call_login)
values ('00000000-0000-0000-0000-000000000001', 'ארגון ראשי', 'main',
        coalesce((select (value #>> '{}') = 'true' from app_settings where key = 'require_call_login'), false))
on conflict (id) do nothing;

create table if not exists platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table platform_admins enable row level security;
insert into platform_admins(user_id) select id from profiles where email = 'nf5120140@gmail.com' on conflict do nothing;

-- org_id on every data table; existing rows go to the main org
alter table profiles add column if not exists org_id uuid references organizations(id);
update profiles set org_id = '00000000-0000-0000-0000-000000000001' where org_id is null;

do $$
declare t text;
begin
  foreach t in array array['regions','facilities','volunteers','volunteer_facilities','custom_fields','transactions',
                           'reports','documents','messages','journal','backups'] loop
    execute format('alter table %I add column if not exists org_id uuid not null default %L references organizations(id)',
                   t, '00000000-0000-0000-0000-000000000001');
    execute format('create index if not exists %I on %I(org_id)', t || '_org_idx', t);
  end loop;
end $$;

create or replace function my_org() returns uuid language sql stable security definer set search_path = public as
$$ select org_id from profiles where id = auth.uid() $$;

create or replace function is_platform() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from platform_admins where user_id = auth.uid()) $$;

-- fill org_id from the related volunteer / facility, and block cross-org references
create or replace function set_org() returns trigger language plpgsql security definer set search_path = public as $$
declare j jsonb := to_jsonb(new); o1 uuid; o2 uuid;
begin
  if (j->>'volunteer_id') is not null then select org_id into o1 from volunteers where id = (j->>'volunteer_id')::uuid; end if;
  if (j->>'facility_id') is not null then select org_id into o2 from facilities where id = (j->>'facility_id')::uuid; end if;
  if new.org_id is null then new.org_id := coalesce(o1, o2, my_org()); end if;
  if new.org_id is null then raise exception 'לא ניתן לשייך לארגון'; end if;
  if (o1 is not null and o1 <> new.org_id) or (o2 is not null and o2 <> new.org_id) then
    raise exception 'הנתון שייך לארגון אחר';
  end if;
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['regions','facilities','volunteers','volunteer_facilities','custom_fields','transactions',
                           'reports','documents','messages','journal','backups'] loop
    execute format('alter table %I alter column org_id set default my_org()', t);
    execute format('create or replace trigger %I before insert or update on %I for each row execute function set_org()', t || '_set_org', t);
  end loop;
end $$;
