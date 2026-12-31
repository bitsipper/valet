-- The morning pick: at most three calls a day, never two at once, and an alarm clock that wakes the server function.
-- The pick itself is a settings record like any other, so phones get it with the rest of the closet.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- The server function reads the closet and saves the pick. It never removes anything.
grant select, insert, update on public.records to service_role;

-- One row per day in daily_usage, kind 'pick', by the date where the user is. `at` is when the call under way began, empty once it is over.
alter table public.daily_usage add column at timestamptz;
create function public.claim_pick(p_day date, p_most integer) returns text
language plpgsql security invoker set search_path = '' as $$
declare v integer;
begin
  insert into public.daily_usage as u (day, kind, n, at) values (p_day, 'pick', 1, now())
  on conflict (day, kind) do update set n = u.n + 1, at = now()
    where u.n < p_most and (u.at is null or u.at < now() - interval '150 seconds') -- a call that never said it was over
  returning u.n into v;
  if v is not null then return 'yes'; end if;
  return (select case when d.n >= p_most then 'spent' else 'busy' end from public.daily_usage d where d.day = p_day and d.kind = 'pick');
end $$;
revoke all on function public.claim_pick(date, integer) from public, anon, authenticated;
grant execute on function public.claim_pick(date, integer) to service_role;

-- The alarm clock has no password that could leak. Each ring leaves a ticket here, and the function takes it in once.
create table private.tickets (id uuid primary key default gen_random_uuid(), at timestamptz not null default now());
revoke all on private.tickets from public, anon, authenticated, service_role;
create function public.use_ticket(p_id uuid) returns boolean
language sql security definer set search_path = '' as $$
  with used as (delete from private.tickets where id = p_id and at > now() - interval '10 minutes' returning 1) select exists (select 1 from used)
$$;
revoke all on function public.use_ticket(uuid) from public, anon, authenticated;
grant execute on function public.use_ticket(uuid) to service_role;

create function private.ring() returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  -- Nothing goes to Google when no phone is signed in, or when none has opened Valet for two weeks.
  if not exists (select 1 from auth.sessions s join public.members m on m.user_id = s.user_id where greatest(s.updated_at, s.created_at, s.refreshed_at at time zone 'utc') > now() - interval '14 days') then return; end if;
  delete from private.tickets where at < now() - interval '1 hour';
  delete from cron.job_run_details where end_time < now() - interval '7 days'; -- the clock's own log grows forever otherwise
  insert into private.tickets default values returning id into v;
  perform net.http_post(
    url := 'https://tojmshajldcwlxrvjqeg.supabase.co/functions/v1/valet',
    body := jsonb_build_object('action', 'tick', 'ticket', v),
    headers := '{"content-type": "application/json"}'::jsonb,
    timeout_milliseconds := 140000);
end $$;
revoke all on function private.ring() from public, anon, authenticated, service_role;
-- Every hour, because it is early morning somewhere else on a trip. The function decides whether it is time.
select cron.schedule('valet-morning-pick', '7 * * * *', 'select private.ring()');
