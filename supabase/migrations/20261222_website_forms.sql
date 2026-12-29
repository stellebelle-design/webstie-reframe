-- Reframe Life: answers from the "Tell me about you" (get-started.html) and
-- "End my plan" (end-my-plan.html) forms.
-- Run once in the Supabase SQL Editor. Safe to run again.
-- Visitors can only add an entry. Only admins can read, change or delete them.
create table if not exists public.enquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254 and position('@' in email) > 1),
  plan text not null check (plan in ('coaching_4_week','coaching_8_week','coaching_12_week','coaching_6_month','not_sure')),
  goal text not null check (char_length(goal) between 1 and 2000),
  normal_week text not null check (char_length(normal_week) between 1 and 2000),
  exercise text not null check (char_length(exercise) between 1 and 2000),
  question text not null default '' check (char_length(question) <= 2000),
  is_adult boolean not null check (is_adult)
);

-- What Estelle decided, saved from Applications in her admin hub (admin-applications.js).
alter table public.enquiries
  add column if not exists status text not null default 'new' check (status in ('new','accepted','declined')),
  add column if not exists decided_at timestamptz,
  add column if not exists accepted_plan text check (accepted_plan in ('coaching_4_week','coaching_8_week','coaching_12_week','coaching_6_month')),
  add column if not exists january_price boolean not null default false;

alter table public.enquiries enable row level security;

revoke all on public.enquiries from anon, authenticated;
-- id, created_at and the decision columns are left out so visitors can't set them.
grant insert (name, email, plan, goal, normal_week, exercise, question, is_adult)
  on public.enquiries to anon, authenticated;
grant select, update, delete on public.enquiries to authenticated;
grant select, insert, update, delete on public.enquiries to service_role;

drop policy if exists "Anyone can send an enquiry" on public.enquiries;
create policy "Anyone can send an enquiry" on public.enquiries
  for insert to anon, authenticated with check (true);

drop policy if exists "Admins can manage enquiries" on public.enquiries;
create policy "Admins can manage enquiries" on public.enquiries
  for all to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

create table if not exists public.plan_end_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (char_length(email) between 3 and 254 and position('@' in email) > 1),
  message text not null default '' check (char_length(message) <= 2000)
);

alter table public.plan_end_requests enable row level security;

revoke all on public.plan_end_requests from anon, authenticated;
grant insert (name, email, message) on public.plan_end_requests to anon, authenticated;
grant select, update, delete on public.plan_end_requests to authenticated;
grant select, insert, update, delete on public.plan_end_requests to service_role;

drop policy if exists "Anyone can ask to end a plan" on public.plan_end_requests;
create policy "Anyone can ask to end a plan" on public.plan_end_requests
  for insert to anon, authenticated with check (true);

drop policy if exists "Admins can manage plan end requests" on public.plan_end_requests;
create policy "Admins can manage plan end requests" on public.plan_end_requests
  for all to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));
