-- Reframe Life: tells the form-alert function about each new form entry, so it can
-- email Estelle. Run after 20261222_website_forms.sql. Safe to run again.
-- Only the table's name and the entry's id are sent, never what the person wrote.
create extension if not exists pg_net with schema extensions;

create or replace function public.send_form_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://mzzujnceyspsvlbllzst.supabase.co/functions/v1/form-alert',
    body := jsonb_build_object('table', tg_table_name, 'id', new.id),
    timeout_milliseconds := 15000
  );
  return new;
exception when others then
  -- A problem with the alert must never stop someone's form from being saved.
  raise warning 'Form alert not sent: %', sqlerrm;
  return new;
end;
$$;

revoke all on function public.send_form_alert() from public, anon, authenticated;

drop trigger if exists send_form_alert on public.enquiries;
create trigger send_form_alert after insert on public.enquiries
  for each row execute function public.send_form_alert();

drop trigger if exists send_form_alert on public.plan_end_requests;
create trigger send_form_alert after insert on public.plan_end_requests
  for each row execute function public.send_form_alert();

notify pgrst, 'reload schema';

-- Shows that everything is in place, and who can reach the list of admins
-- (which decides who can read the forms). It shows no names or emails.
select
  (select count(*) from pg_catalog.pg_trigger where tgname = 'send_form_alert' and not tgisinternal) as alerts_ready_should_be_2,
  (select count(*) from public.admin_users) as admins_should_be_1,
  (select relrowsecurity from pg_catalog.pg_class where oid = 'public.admin_users'::regclass) as admin_list_locked_should_be_true,
  (select count(*) from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'admin_users' and cmd <> 'SELECT') as rules_that_change_admins_should_be_0;
