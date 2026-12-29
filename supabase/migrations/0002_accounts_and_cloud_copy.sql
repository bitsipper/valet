-- One owner, and a cloud copy of the closet that only the owner can reach.
-- Anyone can call Supabase's public sign-up, so being signed in proves nothing here. Being in members does,
-- and only the server function adds a row there, after checking the access code.
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index members_only_one on public.members ((true));
alter table public.members enable row level security;
revoke all on public.members from public, anon, authenticated, service_role;
grant select, insert on public.members to service_role;

create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.members m where m.user_id = (select auth.uid()))
$$;
revoke all on function private.is_member() from public, anon;
grant execute on function private.is_member() to authenticated;

-- Finds an account that was made without finishing (ours), or by a stranger through public sign-up (not ours).
create function public.find_account(p_email text) returns table (id uuid, ours boolean)
language sql stable security definer set search_path = '' as $$
  select u.id, coalesce(u.raw_app_meta_data ->> 'valet' = 'owner', false) from auth.users u where lower(u.email) = lower(p_email) limit 1
$$;
revoke all on function public.find_account(text) from public, anon, authenticated;
grant execute on function public.find_account(text) to service_role;

-- No cascade from members on purpose: an account with clothes in it can't be deleted by accident in the dashboard.
create table public.records (
  user_id uuid not null references public.members (user_id),
  kind text not null check (kind in ('items', 'wears', 'trips', 'settings')),
  id text not null check (char_length(id) between 1 and 100),
  data jsonb check (octet_length(data::text) <= 100000),
  deleted boolean not null default false,
  seq bigint not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id),
  constraint records_deleted_or_data check (deleted = (data is null))
);
create unique index records_by_seq on public.records (user_id, seq);
create sequence private.records_seq;
revoke all on sequence private.records_seq from public, anon, authenticated;

-- Phones ask for everything after the last seq they saw. The lock lasts until commit, so a lower seq can never
-- appear after a higher one was already read.
create function private.stamp_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.user_id::text, 0));
  new.seq := pg_catalog.nextval('private.records_seq'::regclass);
  new.updated_at := pg_catalog.now();
  return new;
end $$;
revoke all on function private.stamp_record() from public, anon, authenticated;
create trigger stamp_record before insert or update on public.records for each row execute function private.stamp_record();

alter table public.records enable row level security;
revoke all on public.records from public, anon, authenticated;
grant select, insert, update on public.records to authenticated; -- no delete: removing is marking as deleted
create policy "owner reads" on public.records for select to authenticated
  using ((select auth.uid()) = user_id and (select private.is_member()));
create policy "owner adds" on public.records for insert to authenticated
  with check ((select auth.uid()) = user_id and (select private.is_member()));
create policy "owner changes" on public.records for update to authenticated
  using ((select auth.uid()) = user_id and (select private.is_member()))
  with check ((select auth.uid()) = user_id and (select private.is_member()));

-- Photos live at <user_id>/<photo id>. This fails if a bucket called photos already exists, rather than trusting its settings.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 10485760, array['image/webp', 'image/png', 'image/jpeg', 'image/avif', 'image/gif']);
create policy "owner sees photos" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
create policy "owner adds photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
create policy "owner replaces photos" on storage.objects for update to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()))
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
create policy "owner removes photos" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select private.is_member()));
