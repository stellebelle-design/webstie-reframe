-- Reframe Life: the workouts clients save on their phone (workout.html).
-- Run once in the Supabase SQL Editor. Safe to run again.
-- Clients can add, see and remove only their own. Only admins can see everyone's.
-- The programme itself stays in the client's Google spreadsheet; this only holds what they did.
create table if not exists public.client_workouts (
  -- Made on the phone, so a workout sent twice over poor gym signal is only saved once.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  onboarding_id uuid not null references public.client_onboarding (id) on delete cascade,
  session_name text not null check (char_length(session_name) between 1 and 80),
  started_at timestamptz not null,
  finished_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 2000),
  -- [{"exercise":"Hip thrust","performed_as":"Glute bridge","set":1,"kg":40,"reps":8}]
  sets jsonb not null check (jsonb_typeof(sets) = 'array' and pg_column_size(sets) < 60000),
  created_at timestamptz not null default now()
);
create index if not exists client_workouts_user_finished on public.client_workouts (user_id, finished_at desc);

alter table public.client_workouts enable row level security;

revoke all on public.client_workouts from anon, authenticated;
-- user_id and created_at are left out so nobody can set them.
grant insert (id, onboarding_id, session_name, started_at, finished_at, note, sets) on public.client_workouts to authenticated;
grant select, delete on public.client_workouts to authenticated;
grant select, insert, update, delete on public.client_workouts to service_role;

drop policy if exists "Clients can save their own workouts" on public.client_workouts;
create policy "Clients can save their own workouts" on public.client_workouts
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.client_access a where a.user_id = auth.uid() and a.status = 'active')
    and exists (select 1 from public.client_onboarding o where o.id = onboarding_id and o.user_id = auth.uid())
  );

drop policy if exists "Clients can see their own workouts" on public.client_workouts;
create policy "Clients can see their own workouts" on public.client_workouts
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "Clients can remove their own workouts" on public.client_workouts;
create policy "Clients can remove their own workouts" on public.client_workouts
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists "Admins can see workouts" on public.client_workouts;
create policy "Admins can see workouts" on public.client_workouts
  for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));
drop policy if exists "Admins can remove workouts" on public.client_workouts;
create policy "Admins can remove workouts" on public.client_workouts
  for delete to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));

notify pgrst, 'reload schema';

-- Shows that everything is in place.
select
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.client_workouts'::regclass) as workouts_locked_should_be_true,
  (select count(*) from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'client_workouts') as rules_should_be_5;
