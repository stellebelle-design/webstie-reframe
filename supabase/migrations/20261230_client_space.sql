-- Reframe Life: the new client space (client-space.html).
-- Run once in the Supabase SQL Editor. Safe to run again.
-- Recipes, the mindset and kitchen words, small wins and notes are for clients with coaching only,
-- and the database checks that itself, so hiding a page is never what keeps them private.

-- Does the person signed in have coaching right now?
-- Coaching counts from the programme start date, not the day they paid. With no start date yet, it stays open.
-- The one place this is worked out, so the website and a later app always agree.
create or replace function public.has_coaching() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  start_day date;
  starts_for timestamptz;
  begins date;
  ends date;
  p record;
begin
  if me is null or not exists (select 1 from public.client_access a where a.user_id = me and a.status = 'active') then
    return false;
  end if;
  if exists (select 1 from public.client_purchases x where x.user_id = me
             and x.product_key = 'coaching_6_month' and x.payment_status = 'active') then
    return true;
  end if;
  select max(s.programme_start_date::date) into start_day from public.client_programme_schedules s where s.user_id = me;
  -- The start date belongs to the newest plan bought by that day.
  select max(x.created_at) into starts_for from public.client_purchases x
    where x.user_id = me and x.payment_status = 'paid' and x.created_at::date <= start_day
      and x.product_key in ('coaching_4_week', 'coaching_8_week', 'coaching_12_week');
  for p in
    select x.created_at, case x.product_key when 'coaching_4_week' then 28 when 'coaching_8_week' then 56 else 84 end as days
    from public.client_purchases x
    where x.user_id = me and x.payment_status = 'paid'
      and x.product_key in ('coaching_4_week', 'coaching_8_week', 'coaching_12_week')
    order by x.created_at
  loop
    if start_day is null then return true; end if;
    -- A second plan carries on from the end of the first.
    begins := greatest(p.created_at::date, ends);
    if p.created_at = starts_for then begins := greatest(begins, start_day); end if;
    ends := begins + p.days;
  end loop;
  return coalesce((now() at time zone 'Europe/London')::date < ends, false);
end $$;
revoke all on function public.has_coaching() from public, anon;
grant execute on function public.has_coaching() to authenticated, service_role;

-- The words on the Mindset and Kitchen pages, kept out of the website's public code.
create table if not exists public.client_content (
  key text primary key,
  body jsonb not null,
  updated_at timestamptz not null default now()
);
-- One note from Estelle to each client. No row, no box.
create table if not exists public.client_notes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null check (char_length(note) between 1 and 2000),
  updated_at timestamptz not null default now()
);
create table if not exists public.client_wins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  win text not null check (char_length(btrim(win)) between 1 and 200),
  created_at timestamptz not null default now()
);
create index if not exists client_wins_user on public.client_wins (user_id, created_at);

alter table public.recipes add column if not exists tags text[] not null default '{}';
alter table public.recipes add column if not exists allergens text not null default '';
alter table public.recipes add column if not exists swap text not null default '';

alter table public.client_content enable row level security;
alter table public.client_notes enable row level security;
alter table public.client_wins enable row level security;

revoke all on public.client_content, public.client_notes, public.client_wins from anon, authenticated;
grant select, insert, update, delete on public.client_content, public.client_notes to authenticated;
-- user_id and created_at are left out so nobody can set them.
grant insert (win) on public.client_wins to authenticated;
grant select, delete on public.client_wins to authenticated;
grant select, insert, update, delete on public.client_content, public.client_notes, public.client_wins to service_role;

drop policy if exists "Coaching clients can read the client space" on public.client_content;
create policy "Coaching clients can read the client space" on public.client_content
  for select to authenticated using ((select public.has_coaching()));
drop policy if exists "Admins manage the client space" on public.client_content;
create policy "Admins manage the client space" on public.client_content
  for all to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

drop policy if exists "Coaching clients can read their own note" on public.client_notes;
create policy "Coaching clients can read their own note" on public.client_notes
  for select to authenticated using (user_id = auth.uid() and (select public.has_coaching()));
drop policy if exists "Admins manage notes" on public.client_notes;
create policy "Admins manage notes" on public.client_notes
  for all to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

drop policy if exists "Coaching clients can add their own wins" on public.client_wins;
create policy "Coaching clients can add their own wins" on public.client_wins
  for insert to authenticated with check (user_id = auth.uid() and (select public.has_coaching()));
drop policy if exists "Clients can see their own wins" on public.client_wins;
create policy "Clients can see their own wins" on public.client_wins
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "Clients can remove their own wins" on public.client_wins;
create policy "Clients can remove their own wins" on public.client_wins
  for delete to authenticated using (user_id = auth.uid());
drop policy if exists "Admins can see wins" on public.client_wins;
create policy "Admins can see wins" on public.client_wins
  for select to authenticated using (exists (select 1 from public.admin_users where user_id = auth.uid()));

-- Recipes: adds to the rules already there, so whatever else allows it, a client also needs coaching.
alter table public.recipes enable row level security;
drop policy if exists "Recipes are for coaching clients" on public.recipes;
create policy "Recipes are for coaching clients" on public.recipes
  as restrictive for select
  using ((select public.has_coaching()) or exists (select 1 from public.admin_users where user_id = auth.uid()));

notify pgrst, 'reload schema';
