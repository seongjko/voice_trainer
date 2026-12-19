begin;
-- Only the designated operator can simulate both parties. No target IDs accepted.
create function public.practice_self_connection(action text) returns void
language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  teaching boolean;
begin
  select m.teacher into teaching from public.members m
    join public.studio_operator op on op.account=m.id
    where m.id=actor for update of m;
  if not found then
    raise insufficient_privilege using message='테스트 연결 권한이 없습니다.';
  end if;
  if action='request' and not teaching then
    if exists(select from public.pairs where pupil=actor and tutor=actor) then
      raise exception '이미 연결되어 있습니다.';
    end if;
    insert into public.requests(tutor,pupil) values(actor,actor);
  elsif action='accept' and teaching then
    delete from public.requests where pupil=actor and tutor=actor;
    if not found then raise exception '대기 중인 요청이 없습니다.'; end if;
    insert into public.pairs(tutor,pupil) values(actor,actor);
  else
    raise exception '학생 모드에서 요청하고 선생님 모드에서 수락해 주세요.';
  end if;
end $$;
revoke all on function public.practice_self_connection(text) from public,anon;
grant execute on function public.practice_self_connection(text) to authenticated;
commit;
