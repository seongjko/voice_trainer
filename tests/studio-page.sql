-- All fixture rows are rolled back. Run as the database owner on a migrated project.
begin;
do $$
declare
  pupil_id uuid:=gen_random_uuid();
  first_id uuid:=gen_random_uuid();
  second_id uuid:=gen_random_uuid();
  stranger uuid:=gen_random_uuid();
  link1 uuid:=gen_random_uuid();
  link2 uuid:=gen_random_uuid();
  root_id uuid;
  note_id uuid;
  feedback_id uuid;
  result jsonb;
  old_id uuid;
  reservation public.posts;
  code text;
  login text:=pupil_id::text||'@example.com';
begin
 insert into auth.users(id,email) values(pupil_id,login),(first_id,null),(second_id,null),(stranger,null);
 insert into public.members values(pupil_id,'Student',false),(first_id,'First',true),(second_id,'Second',true),(stranger,'Unrelated',true);
 insert into public.pairs(id,pupil,tutor,accepted_at) values
  (link1,pupil_id,first_id,now()-interval '1 hour'),(link2,pupil_id,second_id,now()-interval '1 hour');
 insert into public.posts(room,author,ready,created,expires,title)
 values(pupil_id,pupil_id,true,now()-interval '2 hours',now()+interval '1 day','before') returning id into old_id;
 insert into public.posts(room,author,ready,created,expires,title)
 values(pupil_id,pupil_id,true,now(),now()+interval '1 day','after') returning id into root_id;
 update public.posts set path=gen_random_uuid()::text||'.wav' where id=root_id;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',pupil_id)::text,true);
 execute 'set local role authenticated';
 insert into public.recording_stars values(pupil_id,old_id);
 result:=public.board_page(pupil_id,0,1,false,false,true);
 if (result->>'total')::int<>1 or result#>>'{posts,0,id}' is distinct from old_id::text
  or result#>>'{posts,0,starred}' is distinct from 'true' then raise exception 'star pagination'; end if;
 delete from public.recording_stars where recording=old_id;
 if (public.board_page(pupil_id,0,20,false,false,true)->>'total')::int<>0 then raise exception 'unstar'; end if;
 insert into public.recording_stars values(pupil_id,root_id);
 insert into public.recording_pitch values(root_id,array[6000,0,6150]::smallint[]);
 insert into public.recording_pitch values(root_id,array[0]::smallint[]) on conflict do nothing;
 begin
   insert into public.recording_timbre values(root_id,array[1,2]::smallint[]);
   raise exception 'mismatched timbre length';
 exception when insufficient_privilege then null;end;
 insert into public.recording_timbre values(root_id,array[0,0,1]::smallint[]);
 if (select cents[1] from public.recording_pitch where recording=root_id) is distinct from 6000 then raise exception 'pitch overwritten'; end if;
 begin
   update public.recording_pitch set cents=array[0]::smallint[] where recording=root_id;
   raise exception 'pitch update allowed';
 exception when insufficient_privilege then null; end;
 code:=public.new_recovery_code();
 note_id:=(public.compose(pupil_id,'','personal',root_id,null,null)).id;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',first_id)::text,true);
 if exists(select from public.recording_pitch where recording=root_id) then raise exception 'private pitch leaked';end if;
 if exists(select from public.recording_timbre where recording=root_id) then raise exception 'private timbre leaked';end if;
 if exists(select from public.posts where id=root_id) then raise exception 'private practice leaked';end if;
 begin
   perform public.compose(link1,'','hidden',root_id,null,null);
   raise exception 'comment on private practice' using errcode='XX000';
 exception when raise_exception then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',pupil_id)::text,true);
 perform public.share_recording(root_id,link1);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',second_id)::text,true);
 if exists(select from public.posts where id=root_id) then raise exception 'wrong teacher';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',pupil_id)::text,true);
 perform public.share_recording(root_id,link2);
 perform public.compose(link1,'','question',root_id,null,null);
 reservation:=public.create_recording(pupil_id,'automatic','','wav',1,true);
 if not reservation.automatic_title or reservation.kind<>'recording' then raise exception 'recording metadata';end if;
 result:=public.studio_page(pupil_id,1,1,false);
 if (result->>'total')::int<>2 or result#>>'{posts,0,id}' is distinct from old_id::text then raise exception 'pagination';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',first_id)::text,true);
 if not exists(select from public.recording_pitch where recording=root_id) then raise exception 'shared pitch missing'; end if;
 if not exists(select from public.recording_timbre where recording=root_id) then raise exception 'shared timbre missing'; end if;
 if exists(select from public.recording_stars) then raise exception 'private star leaked'; end if;
 begin
   insert into public.recording_stars values(first_id,root_id);
   raise exception 'teacher starred student recording';
 exception when insufficient_privilege then null; end;
 perform public.mark_read(array[root_id,root_id,note_id,old_id]);
 result:=public.studio_page(link1,0,20,false);
 if (result->>'total')::int<>1 or jsonb_array_length(result->'posts')<>2
    or not result->'posts' @> '[{"kind":"question"}]' then raise exception 'teacher visibility';end if;
 feedback_id:=(public.compose(link1,'','answer',root_id,null,null)).id;
 if (public.board_page(first_id,0,20,false,true)->>'total')::int<>0 then raise exception 'pending filter';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',second_id)::text,true);
 if (public.board_page(second_id,0,20,false,true)->>'total')::int<>1 then raise exception 'pending list';end if;
 result:=public.studio_page(link2,0,20,false);
 if jsonb_array_length(result->'posts')<>1 or result#>'{posts,0,readers}' is distinct from '[]'::jsonb
    or (result#>>'{rooms,0,pending}')::int<>1 then raise exception 'teacher isolation';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',stranger)::text,true);
 perform public.mark_read(array[root_id]);
 if exists(select from public.posts where id in(root_id,note_id,feedback_id)) then raise exception 'stranger visibility';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',pupil_id)::text,true);
 result:=public.studio_page(pupil_id,0,1,false);
 if not result->'posts' @> jsonb_build_array(jsonb_build_object('id',root_id,'readers',array[first_id]))
   or not result->'posts' @> '[{"kind":"feedback"},{"kind":"private_note"}]'
   or (select count(*) from public.post_reads where post_id in(root_id,note_id,old_id))<>1
   then raise exception 'author receipts';end if;
 perform public.post_action(root_id,'delete');
 if exists(select from public.recording_pitch where recording=root_id) then raise exception 'deleted pitch leaked';end if;
 if exists(select from public.recording_timbre where recording=root_id) then raise exception 'deleted timbre leaked';end if;
 if exists(select from public.posts where id in(note_id,feedback_id)) then raise exception 'orphaned replies';end if;
 execute 'reset role';
 if public.reserve_recovery(login,code) is distinct from pupil_id then raise exception 'reservation';end if;
 if public.reserve_recovery(login,code) is not null then raise exception 'double reservation';end if;
 update public.practice_recovery set reserved_until=now()-interval '1 second' where owner=pupil_id;
 if public.reserve_recovery(login,code) is distinct from pupil_id then raise exception 'retry';end if;
 update public.daily_uploads set attempts=100 where owner=pupil_id;
 begin
  perform public.create_recording(pupil_id,'limit','','wav',1,false);
  raise exception 'daily limit not enforced' using errcode='XX000';
 exception when raise_exception then
   if sqlerrm not like '%한도%' then raise;end if;
 end;
end $$;
rollback;
