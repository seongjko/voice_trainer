begin;
-- One flag per pitch sample. 0 = unavailable, 1 = consistent, 2 = changed.
create table public.recording_timbre (
 recording uuid primary key references public.recording_pitch(recording) on delete cascade,
 flags smallint[] not null check (
   cardinality(flags) between 1 and 1800 and array_ndims(flags)=1
   and array_lower(flags,1)=1 and array_position(flags,null) is null
   and 0 <= all(flags) and 2 >= all(flags)
 )
);
alter table public.recording_timbre enable row level security;
revoke all on public.recording_timbre from public, anon, authenticated;
grant select, insert on public.recording_timbre to authenticated;
create policy readable_pitch on public.recording_timbre to authenticated
 using (exists (select from public.recording_pitch p
   where p.recording=recording_timbre.recording and cardinality(p.cents)=cardinality(flags)));
commit;
