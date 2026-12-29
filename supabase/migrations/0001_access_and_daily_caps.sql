create table public.access_codes (hash text primary key, label text not null, created_at timestamptz not null default now());
create table public.daily_usage (day date not null, kind text not null, n integer not null default 0, primary key (day, kind));
alter table public.access_codes enable row level security;
alter table public.daily_usage enable row level security;
revoke all on public.access_codes, public.daily_usage from anon, authenticated;
create function public.use_quota(p_kind text, p_cap integer) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare v integer;
begin
  insert into public.daily_usage as u (day, kind, n) values ((now() at time zone 'America/Chicago')::date, p_kind, 1)
  on conflict (day, kind) do update set n = u.n + 1 where u.n < p_cap returning u.n into v;
  return v is not null;
end $$;
revoke all on function public.use_quota(text, integer) from public, anon, authenticated;
grant execute on function public.use_quota(text, integer) to service_role;
grant select on public.access_codes to service_role;
grant select, insert, update on public.daily_usage to service_role;
