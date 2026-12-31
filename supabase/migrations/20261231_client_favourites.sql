-- Reframe Life: favourite recipes in the client space.
-- Run once in the Supabase SQL Editor. Safe to run again.
-- Each client sees and changes only their own. Saving needs coaching, like the recipes themselves.

-- recipe_id copies the type of recipes.id. Deleting a recipe or an account removes its favourites too.
do $$
begin
  execute format(
    'create table if not exists public.client_favourites (
      user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
      recipe_id %s not null references public.recipes (id) on delete cascade,
      created_at timestamptz not null default now(),
      primary key (user_id, recipe_id)
    )',
    (select format_type(a.atttypid, a.atttypmod) from pg_catalog.pg_attribute a
     where a.attrelid = 'public.recipes'::regclass and a.attname = 'id')
  );
end $$;
create index if not exists client_favourites_recipe on public.client_favourites (recipe_id);

alter table public.client_favourites enable row level security;
revoke all on public.client_favourites from anon, authenticated;
-- user_id and created_at are left out so nobody can set them.
grant insert (recipe_id) on public.client_favourites to authenticated;
grant select, delete on public.client_favourites to authenticated;
grant select, insert, update, delete on public.client_favourites to service_role;

drop policy if exists "Coaching clients can save their own favourites" on public.client_favourites;
create policy "Coaching clients can save their own favourites" on public.client_favourites
  for insert to authenticated with check (user_id = auth.uid() and (select public.has_coaching()));
drop policy if exists "Clients can see their own favourites" on public.client_favourites;
create policy "Clients can see their own favourites" on public.client_favourites
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "Clients can remove their own favourites" on public.client_favourites;
create policy "Clients can remove their own favourites" on public.client_favourites
  for delete to authenticated using (user_id = auth.uid());

notify pgrst, 'reload schema';

-- Check: this should show 3.
select count(*) as favourites_rules from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'client_favourites';
