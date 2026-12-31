-- One more kind of record: `days`, what happened on Today, so the suggestions can learn from it (js/days.js).
-- Only the list of kinds gets longer. No record is touched, and running this twice changes nothing. One statement, so there is never
-- a moment without the check. The app can go live before or after this: until then the days wait on the phone.
alter table public.records
  drop constraint if exists records_kind_check,
  add constraint records_kind_check check (kind in ('items', 'wears', 'trips', 'settings', 'days'));
