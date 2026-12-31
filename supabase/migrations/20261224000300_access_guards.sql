begin;
-- Deploy after recover-practice has switched to reserve_recovery.
revoke execute on function public.use_recovery_code(text,text) from service_role;
create or replace function public.new_recovery_code() returns text
language plpgsql security definer set search_path='' as $$
declare token text:=replace(gen_random_uuid()::text,'-','');
begin
  insert into public.practice_recovery(owner,fingerprint)
  values(auth.uid(),sha256(convert_to(token,'UTF8')))
  on conflict(owner) do update set fingerprint=excluded.fingerprint,reserved_until=null;
  return token;
end $$;

-- Replies must disappear immediately when the parent is removed or expires,
-- even between cleanup runs. The definer reads the parent without RLS recursion.
create or replace function public.visible_practice(channel uuid, recorded timestamptz, parent_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select (channel=public.practice_actor() or exists(
    select from public.pairs where
      (id=channel and public.practice_actor() in(tutor,pupil)) or
      (parent_id is null and pupil=channel and tutor=public.practice_actor() and recorded>=accepted_at)
  )) and (parent_id is null or exists(
    select from public.posts root where root.id=parent_id and root.parent is null
      and root.ready and not root.removed and root.expires>now()
      and (root.room=channel or exists(
        select from public.pairs b where b.id=channel and b.pupil=root.room and root.created>=b.accepted_at
      ))
  ))
$$;
create or replace function public.can_upload(filename text) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select from public.posts where path=filename and author=public.practice_actor()
    and not ready and not removed and expires>now() and public.visible_practice(room,created,parent))
$$;
commit;
