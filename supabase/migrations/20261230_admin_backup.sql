-- The "Download a backup" button in the hub's Settings. Admins only.
-- Collects every table in the public schema, so tables added later are included by themselves.
-- Left out: any table holding a password-like token (the Google Drive connection), which would
-- be unsafe in a file. Reconnecting Google Drive makes a new one.
-- Safe to run more than once.
create or replace function public.admin_backup()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  item record;
  found_rows jsonb;
  tables jsonb := '{}';
  left_out jsonb := '[]';
begin
  if not exists (select 1 from public.admin_users where user_id = auth.uid()) then
    raise exception 'Administrator access required.' using errcode = '42501';
  end if;
  for item in
    select c.relname::text as name,
      c.relname in ('google_drive_connections', 'google_drive_oauth_states') or exists (
        select 1 from pg_catalog.pg_attribute a
        where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attname ~* '(token|secret|password)'
      ) as is_secret
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
    order by c.relname
  loop
    if item.is_secret then
      left_out := left_out || to_jsonb(item.name);
    else
      execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]'') from public.%I x', item.name) into found_rows;
      tables := tables || jsonb_build_object(item.name, found_rows);
    end if;
  end loop;
  return jsonb_build_object(
    'made_at', now(),
    'accounts', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at) order by u.created_at), '[]') from auth.users u),
    'left_out', left_out,
    'tables', tables
  );
end $$;
revoke all on function public.admin_backup() from public, anon;
grant execute on function public.admin_backup() to authenticated;
notify pgrst, 'reload schema';

-- Check: this should show the number of tables in the backup, and the ones left out.
select count(*) filter (where not secret) as tables_backed_up, string_agg(name, ', ') filter (where secret) as left_out
from (
  select c.relname::text as name, c.relname in ('google_drive_connections', 'google_drive_oauth_states') or exists (
    select 1 from pg_catalog.pg_attribute a where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attname ~* '(token|secret|password)') as secret
  from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
) list;
