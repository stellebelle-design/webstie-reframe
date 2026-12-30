-- Reframe Life: lets Estelle's hub list every client, not only her own login.
-- Run once in the Supabase SQL Editor. Safe to run again. Clients still see only their own row.
drop policy if exists "Admins can see who has access" on public.client_access;
create policy "Admins can see who has access" on public.client_access
  for select to authenticated
  using (exists (select 1 from public.admin_users where user_id = auth.uid()));

-- Shows that it worked, and names any other table the hub reads that admins may not be able to see.
select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'client_access') as access_rules,
  coalesce((
    select string_agg(c.relname, ', ' order by c.relname)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
      and not exists (
        select 1 from pg_policies p
        where p.schemaname = 'public' and p.tablename = c.relname
          and p.cmd in ('SELECT', 'ALL') and p.qual ilike '%admin%')
  ), 'none') as tables_to_check;
