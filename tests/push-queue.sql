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
 if vocal_push.cutoff(tutor_id,'2026-12-21 09:00+09') is distinct from '2026-12-21 18:00+09'::timestamptz
 or vocal_push.cutoff(tutor_id,'2026-12-21 08:59+09') is not null
 or vocal_push.cutoff(tutor_id,'2026-12-21 18:00+09') is not null
 or vocal_push.cutoff(tutor_id,'2026-12-20 12:00+09') is not null then raise exception 'weekday defaults';end if;
 if vocal_push.cutoff(tutor_id,'2026-12-21 23:00+09') is not null
 or vocal_push.cutoff(tutor_id,'2026-12-22 09:00+09') is distinct from '2026-12-22 18:00+09'::timestamptz
 then raise exception 'overnight window';end if;
 execute 'set local role authenticated';
 insert into public.push_schedules(weekdays,starts,ends,first_day,last_day) values('{7}',600,720,'2026-12-20','2026-12-20');
 begin
  insert into public.push_schedules(owner) values(pupil_id);
  raise exception 'other schedule';
 exception when insufficient_privilege then null;end;
 begin
  update public.push_schedules set ends=starts;
  raise exception 'empty interval';
 exception when check_violation then null;end;
 execute 'reset role';
 if vocal_push.cutoff(tutor_id,'2026-12-20 10:00+09') is distinct from '2026-12-20 12:00+09'::timestamptz
 or vocal_push.cutoff(tutor_id,'2026-12-27 10:00+09') is distinct from '2026-12-27 12:00+09'::timestamptz
 or vocal_push.cutoff(tutor_id,'2026-12-13 10:00+09') is distinct from '2026-12-13 12:00+09'::timestamptz then raise exception 'custom schedule';end if;
 perform public.push_device('enable','https://web.push.apple.com/fixture',
  jsonb_build_object('p256dh','B'||repeat('a',86),'auth',repeat('a',22)));
 if public.push_device('test','https://web.push.apple.com/fixture','{}')
 or not public.push_device('test','https://web.push.apple.com/fixture',
  jsonb_build_object('p256dh','B'||repeat('a',86),'auth',repeat('a',22)))
 then raise exception 'test device';end if;
 if public.push_device('test','https://web.push.apple.com/fixture',
  jsonb_build_object('p256dh','B'||repeat('a',86),'auth',repeat('a',22)))
 then raise exception 'test throttle';end if;
 insert into public.posts(room,author,ready,expires,title) values(link,pupil_id,false,now()+interval '1 hour','practice') returning id into item;
 if exists(select from vocal_push.jobs) then raise exception 'early notification';end if;
 update public.posts set path='fixture.wav',ready=true where id=item;
 update vocal_push.jobs set created=now()-interval '10 hours';
 update public.push_schedules set weekdays=array[1+extract(isodow from now() at time zone 'Asia/Seoul')::int%7] where owner=tutor_id;
 if exists(select from public.claim_push()) or not exists(select from vocal_push.jobs where attempts=0)
 then raise exception 'quiet hours';end if;
 update public.push_schedules set weekdays='{1,2,3,4,5,6,7}',starts=0,ends=1440 where owner=tutor_id;
 select job into strict task from public.claim_push() where kind='recording' and recording=item;
 if exists(select from public.claim_push()) then raise exception 'double claim';end if;
 perform public.finish_push('{}','{}',array[task]);
 if not exists(select from vocal_push.jobs where id=task and attempts=0 and due>now()) then raise exception 'holiday';end if;
 update vocal_push.jobs set due=now() where id=task;
 if not exists(select from public.claim_push() where job=task) then raise exception 'missing retry';end if;
 update vocal_push.jobs set due=now() where id=task;
 update public.posts set removed=true where id=item;
 if exists(select from public.claim_push()) then raise exception 'deleted audio notification';end if;
 perform public.finish_push('{}',array[task]);
 if exists(select from vocal_push.devices where owner=tutor_id) then raise exception 'expired device';end if;
end $$;
rollback;
