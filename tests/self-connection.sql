-- Run in a transaction after provisioning an operator with an active session.
begin;
do $$
declare student uuid; instructor_id uuid; sid uuid; practice uuid; private_note uuid;
 link uuid; reply_id uuid; person jsonb;
begin
 select account,instructor into strict student,instructor_id from public.studio_operator;
 select id into strict sid from auth.sessions where user_id=student limit 1;
 perform set_config('request.jwt.claims',jsonb_build_object('session_id',sid,'sub',gen_random_uuid())::text,true);
 begin
   perform public.operator_profile(true);
   raise exception 'Unprivileged role switch';
 exception when insufficient_privilege then null;
 end;
 perform set_config('request.jwt.claims',jsonb_build_object('session_id',sid,'sub',student)::text,true);
 person:=public.operator_profile(false);
 if (person->>'id')::uuid<>student then raise exception 'student mismatch'; end if;
 select id into link from public.pairs where tutor=instructor_id and pupil=student;
 if link is null then
  insert into public.requests(tutor,pupil) values(instructor_id,student) on conflict do nothing;
  perform public.operator_profile(true);
  perform public.accept_student(student);
  perform public.operator_profile(false);
  select id into strict link from public.pairs where tutor=instructor_id and pupil=student;
 end if;
 insert into public.posts(author,room,title,ready,created,expires) values(student,student,'fixture',true,clock_timestamp(),now()+interval '1 day') returning id into practice;
 perform public.share_recording(practice,link);
 private_note:=(public.compose(student,'','note',practice,null,null)).id;
 person:=public.operator_profile(true);
 if (person->>'id')::uuid<>instructor_id then raise exception 'teacher mismatch'; end if;
 execute 'set local role authenticated';
 if not exists(select from public.posts where id=practice) or exists(select from public.posts where id=private_note) then raise exception 'privacy mismatch';end if;
 perform public.post_action(practice,'seen');
 reply_id:=(public.compose(link,'','feedback',practice,null,null)).id;
 if not exists(select from public.posts where id=reply_id and author=instructor_id) then raise exception 'feedback mismatch';end if;
 begin
   perform public.post_action(practice,'delete');
   raise exception 'teacher deleted student practice' using errcode='XX000';
 exception when raise_exception then null;
 end;
 perform public.operator_profile(false);
 perform public.post_action(reply_id,'seen');
 if (select count(*) from public.posts where id in(practice,reply_id) and seen)<>2 then raise exception 'read status mismatch'; end if;
 begin
   perform public.post_action(reply_id,'delete');
   raise exception 'student deleted feedback' using errcode='XX000';
 exception when raise_exception then null;
 end;
 execute 'reset role';
end $$;
rollback;
