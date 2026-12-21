-- Run only on an isolated, migrated database with no pending push jobs.
begin;
do $$
declare
 pupil_id uuid:=gen_random_uuid();
 tutor_id uuid:=gen_random_uuid();
 sid uuid:=gen_random_uuid();
 link uuid:=gen_random_uuid();
 item uuid;
 task uuid;
begin
 if exists(select from vocal_push.jobs) then raise exception 'queue not empty';end if;
 insert into auth.users(id) values(pupil_id),(tutor_id);
 insert into auth.sessions(id,user_id) values(sid,tutor_id);
 insert into public.members values(pupil_id,'Student',false),(tutor_id,'Teacher',true);
 insert into public.pairs(id,pupil,tutor) values(link,pupil_id,tutor_id);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',tutor_id,'session_id',sid)::text,true);
 perform public.push_device('enable','https://web.push.apple.com/fixture',
  jsonb_build_object('p256dh','B'||repeat('a',86),'auth',repeat('a',22)));
 insert into public.posts(room,author,ready,expires,title) values(link,pupil_id,false,now()+interval '1 hour','practice') returning id into item;
 if exists(select from vocal_push.jobs) then raise exception 'early notification';end if;
 update public.posts set path='fixture.wav',ready=true where id=item;
 select job into strict task from public.claim_push() where kind='recording' and recording=item;
 if exists(select from public.claim_push()) then raise exception 'double claim';end if;
 update vocal_push.jobs set due=now() where id=task;
 if not exists(select from public.claim_push() where job=task) then raise exception 'missing retry';end if;
 update vocal_push.jobs set due=now() where id=task;
 update public.posts set removed=true where id=item;
 if exists(select from public.claim_push()) then raise exception 'deleted audio notification';end if;
 perform public.finish_push('{}',array[task]);
 if exists(select from vocal_push.devices where owner=tutor_id) then raise exception 'expired device';end if;
end $$;
rollback;
