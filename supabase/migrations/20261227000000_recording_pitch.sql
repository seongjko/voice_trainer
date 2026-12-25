begin;
-- MIDI cents, with 0 reserved for unvoiced frames.
create table public.recording_pitch (
 recording uuid primary key references public.posts(id) on delete cascade,
 cents smallint[] not null check (
   cardinality(cents) between 1 and 1800 and array_ndims(cents)=1
   and array_lower(cents,1)=1 and array_position(cents,null) is null
   and 0 <= all(cents) and 9000 >= all(cents)
 )
);
alter table public.recording_pitch enable row level security;
revoke all on public.recording_pitch from public, anon, authenticated;
grant select, insert on public.recording_pitch to authenticated;
-- The posts read policy enforces board membership, sharing, and parent visibility.
create policy readable_audio on public.recording_pitch to authenticated
 using (exists (select from public.posts p where p.id=recording
   and p.path is not null and p.ready and not p.removed and p.expires>now()));
commit;
