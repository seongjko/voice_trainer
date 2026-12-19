-- Run as database owner on a clean operator fixture. All changes roll back.
begin;
do $$
begin
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 begin
  perform public.practice_self_connection('request');
  raise exception 'Non-operator could send request';
 exception when insufficient_privilege then null;
 end;
end $$;
select set_config('request.jwt.claim.sub',(select account::text from public.studio_operator),true);
set local role authenticated;
select public.studio_mode(false);
select public.practice_self_connection('request');
select public.studio_mode(true);
select public.practice_self_connection('accept');
do $$
begin
 if not exists(select from public.pairs where pupil=auth.uid() and tutor=auth.uid())
 or exists(select from public.requests where pupil=auth.uid() and tutor=auth.uid()) then
 raise exception 'Acceptance failed';
 end if;
end $$;
rollback;
