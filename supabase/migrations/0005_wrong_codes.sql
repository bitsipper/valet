-- At most 10 wrong access codes an hour, because the right one can set a new password for the owner. Counted for everyone together: there is
-- one owner, and the address a request says it comes from can be made up. Nothing here is asked when someone is signed in.
-- Running this twice changes nothing. The function works before and after it.
create table if not exists private.wrong_codes (at timestamptz not null default now()); -- only when, never what was typed
alter table private.wrong_codes enable row level security;
revoke all on private.wrong_codes from public, anon, authenticated, service_role;

-- 'yes', 'no', or 'wait'. While it says wait, a right code isn't let in either, or guessing could go on and just look for a different answer.
-- Tries during the wait aren't counted, so it ends an hour after the wrong ones.
create or replace function public.check_code(p_hash text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('valet wrong codes', 0)); -- one at a time, or many at once would all slip through
  delete from private.wrong_codes where at < pg_catalog.now() - interval '1 hour';
  if (select pg_catalog.count(*) from private.wrong_codes) >= 10 then return 'wait'; end if;
  if exists (select 1 from public.access_codes c where c.hash = p_hash) then return 'yes'; end if;
  insert into private.wrong_codes default values;
  return 'no';
end $$;
revoke all on function public.check_code(text) from public, anon, authenticated;
grant execute on function public.check_code(text) to service_role;
