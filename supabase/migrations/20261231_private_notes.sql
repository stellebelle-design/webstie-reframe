-- Reframe Life: Estelle's private notes about each client, on their page in the hub.
-- Run once in the Supabase SQL Editor. Safe to run again.
-- Only admins can read or write them. There is no rule for clients, so clients can never see them.
create table if not exists public.client_private_notes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text not null check (char_length(note) between 1 and 10000),
  updated_at timestamptz not null default now()
);
alter table public.client_private_notes enable row level security;
revoke all on public.client_private_notes from anon, authenticated;
grant select, insert, update, delete on public.client_private_notes to authenticated, service_role;

drop policy if exists "Admins manage private notes" on public.client_private_notes;
create policy "Admins manage private notes" on public.client_private_notes
  for all to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()))
  with check (exists (select 1 from public.admin_users where user_id = auth.uid()));

notify pgrst, 'reload schema';

-- Shows that it worked: true and 1.
select
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.client_private_notes'::regclass) as notes_locked_should_be_true,
  (select count(*) from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'client_private_notes') as rules_should_be_1;
