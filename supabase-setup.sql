-- Grow Community: database setup for Supabase (paste into SQL Editor and run once)
create extension if not exists pgcrypto;

-- ===== Tables =====
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default ''
);
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null,
  join_code text unique not null default upper(substr(encode(gen_random_bytes(4),'hex'),1,6)),
  created_at timestamptz default now()
);
create table memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role text not null,
  level text not null check (level in ('owner','admin','manager','member')),
  unique (org_id, user_id)
);
create table classes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  name text not null,
  subject text not null,
  teacher_id uuid not null references auth.users
);
create table enrollments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  class_id uuid not null references classes on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  unique (class_id, user_id)
);
create table tasks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  author_id uuid not null references auth.users,
  title text not null,
  description text default '',
  due_date date,
  priority text default 'Normal',
  audience text not null default 'all' check (audience in ('all','class','role','person')),
  target text,
  created_at timestamptz default now()
);
create table submissions (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  task_id uuid not null references tasks on delete cascade,
  user_id uuid not null references auth.users,
  body text default '',
  score int check (score between 0 and 100),
  feedback text,
  created_at timestamptz default now(),
  unique (task_id, user_id)
);
create table posts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references organizations on delete cascade,
  author_id uuid not null references auth.users,
  body text not null,
  pinned boolean default false,
  created_at timestamptz default now()
);

-- ===== Helper functions (they bypass row security safely, so policies do not loop) =====
create function my_level(o uuid) returns text language sql stable security definer set search_path = public as
$$ select level from memberships where org_id = o and user_id = auth.uid() $$;
create function my_role(o uuid) returns text language sql stable security definer set search_path = public as
$$ select role from memberships where org_id = o and user_id = auth.uid() $$;
create function is_staff(o uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(my_level(o) in ('owner','admin','manager'), false) $$;
create function is_admin(o uuid) returns boolean language sql stable security definer set search_path = public as
$$ select coalesce(my_level(o) in ('owner','admin'), false) $$;

-- ===== New user gets a profile =====
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as
$$ begin
  insert into profiles (id, name) values (new.id, coalesce(new.raw_user_meta_data->>'name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ===== Sign-up actions (the only way to create or join an organisation) =====
create function create_org(p_name text, p_type text, p_role text) returns uuid
language plpgsql security definer set search_path = public as
$$ declare oid uuid; begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into organizations (name, type) values (p_name, p_type) returning id into oid;
  insert into memberships (org_id, user_id, role, level) values (oid, auth.uid(), p_role, 'owner');
  return oid;
end $$;

create function join_org(p_code text, p_role text) returns uuid
language plpgsql security definer set search_path = public as
$$ declare oid uuid; begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into oid from organizations where join_code = upper(p_code);
  if oid is null then raise exception 'Invalid organisation code'; end if;
  if p_role not in ('Student','Staff','Intern','Admin Staff','Nurse','Pharmacist','Volunteer','Member') then
    raise exception 'Pick a member-level role; admins promote you later';
  end if;
  insert into memberships (org_id, user_id, role, level) values (oid, auth.uid(), p_role, 'member')
    on conflict do nothing;
  return oid;
end $$;

revoke execute on function create_org(text, text, text) from public, anon;
revoke execute on function join_org(text, text) from public, anon;
grant execute on function create_org(text, text, text) to authenticated;
grant execute on function join_org(text, text) to authenticated;

-- ===== Row level security =====
alter table profiles enable row level security;
alter table organizations enable row level security;
alter table memberships enable row level security;
alter table classes enable row level security;
alter table enrollments enable row level security;
alter table tasks enable row level security;
alter table submissions enable row level security;
alter table posts enable row level security;

-- profiles: yourself, or people who share an organisation with you
create policy "profiles read" on profiles for select using (
  id = auth.uid() or exists (
    select 1 from memberships a join memberships b on a.org_id = b.org_id
    where a.user_id = auth.uid() and b.user_id = profiles.id));
create policy "profiles update own" on profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- organizations
create policy "org read" on organizations for select using (my_level(id) is not null);
create policy "org update owner" on organizations for update using (my_level(id) = 'owner');

-- memberships: admins can change roles but never touch or create owners
create policy "members read" on memberships for select using (my_level(org_id) is not null);
create policy "members update" on memberships for update
  using (is_admin(org_id) and level <> 'owner')
  with check (is_admin(org_id) and level <> 'owner');
create policy "members delete" on memberships for delete
  using (level <> 'owner' and (is_admin(org_id) or user_id = auth.uid()));

-- classes and enrollments: everyone in the org reads, staff manage
create policy "classes read" on classes for select using (my_level(org_id) is not null);
create policy "classes staff" on classes for all using (is_staff(org_id)) with check (is_staff(org_id));
create policy "enroll read" on enrollments for select using (my_level(org_id) is not null);
create policy "enroll staff" on enrollments for all using (is_staff(org_id)) with check (is_staff(org_id));

-- tasks: you see what is addressed to you, what you wrote, or everything if admin
create policy "tasks read" on tasks for select using (
  my_level(org_id) is not null and (
    is_admin(org_id) or author_id = auth.uid() or audience = 'all'
    or (audience = 'role' and target = my_role(org_id))
    or (audience = 'person' and target = auth.uid()::text)
    or (audience = 'class' and exists (
      select 1 from enrollments e where e.class_id::text = target and e.user_id = auth.uid()))));
create policy "tasks insert" on tasks for insert with check (
  is_staff(org_id) and author_id = auth.uid() and (
    audience <> 'class' or is_admin(org_id) or exists (
      select 1 from classes c where c.id::text = target and c.org_id = tasks.org_id and c.teacher_id = auth.uid())));
create policy "tasks update" on tasks for update using (author_id = auth.uid() or is_admin(org_id));
create policy "tasks delete" on tasks for delete using (author_id = auth.uid() or is_admin(org_id));

-- submissions: students submit once and cannot grade themselves; the task author or an admin grades
create policy "subs read" on submissions for select using (
  user_id = auth.uid() or is_admin(org_id)
  or exists (select 1 from tasks t where t.id = task_id and t.author_id = auth.uid()));
create policy "subs insert" on submissions for insert with check (
  user_id = auth.uid() and score is null and feedback is null and my_level(org_id) is not null
  and exists (select 1 from tasks t where t.id = task_id and t.org_id = submissions.org_id));
create policy "subs grade" on submissions for update using (
  is_admin(org_id) or exists (select 1 from tasks t where t.id = task_id and t.author_id = auth.uid()));

-- announcements
create policy "posts read" on posts for select using (my_level(org_id) is not null);
create policy "posts insert" on posts for insert with check (is_staff(org_id) and author_id = auth.uid());
create policy "posts update" on posts for update using (author_id = auth.uid() or is_admin(org_id));
create policy "posts delete" on posts for delete using (author_id = auth.uid() or is_admin(org_id));
