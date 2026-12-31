begin;
-- The original login keeps the student identity. The teacher is a non-login Auth user.
alter table public.studio_operator add column instructor uuid unique references public.members, add constraint distinct_profiles check(instructor<>account);
create table public.teacher_sessions (
 session_id uuid primary key references auth.sessions(id) on delete cascade,
 account uuid not null references public.studio_operator(account) on delete cascade
);
alter table public.teacher_sessions enable row level security;
revoke all on public.teacher_sessions from public, anon, authenticated, service_role;

do $$
declare student uuid; tutor_id uuid;
begin
 select account into student from public.studio_operator;
 if student is null then return; end if;
 select id into strict tutor_id from auth.users where raw_app_meta_data->>'vocalog_operator_teacher'='true' and banned_until>now();
 insert into public.members(id,nickname,teacher) values(tutor_id,'어드민 선생님',true);
 update public.studio_operator set instructor=tutor_id where account=student;
 update public.members set teacher=false,nickname='어드민 학생' where id=student;
 update public.requests set tutor=tutor_id where tutor=student;
 update public.pairs set tutor=tutor_id where tutor=student;
end $$;

create function public.practice_actor() returns uuid
language sql stable security definer set search_path='' as $$
 select coalesce((select o.instructor from public.studio_operator o
 join public.teacher_sessions s on s.account=o.account
 where o.account=auth.uid() and s.session_id=(auth.jwt()->>'session_id')::uuid),auth.uid())
$$;
create function public.operator_profile(as_teacher boolean default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare student uuid:=auth.uid(); tutor_id uuid; sid uuid:=(auth.jwt()->>'session_id')::uuid; active uuid;
begin
 select instructor into tutor_id from public.studio_operator where account=student;
 if tutor_id is null or sid is null then raise insufficient_privilege; end if;
 if as_teacher is true then
   insert into public.teacher_sessions(session_id,account) values(sid,student) on conflict do nothing;
 elsif as_teacher is false then
   delete from public.teacher_sessions where session_id=sid and account=student;
 end if;
 active:=public.practice_actor();
 return (select to_jsonb(m)||jsonb_build_object('canSwitch',true,'instructor',tutor_id) from public.members m where id=active);
end $$;
revoke all on function public.practice_actor(),public.operator_profile(boolean) from public,anon;
grant execute on function public.practice_actor(),public.operator_profile(boolean) to authenticated;
drop function public.studio_mode(boolean);
drop function public.practice_self_connection(text);

alter policy participant on public.pairs using(public.practice_actor() in(tutor,pupil));
alter policy contacts on public.members using(id=public.practice_actor() or exists(select from public.pairs where members.id in(tutor,pupil)));
alter policy involved on public.requests using(public.practice_actor() in(tutor,pupil));
alter policy cancel on public.requests using(public.practice_actor() in(tutor,pupil));
alter policy apply on public.requests with check (
 pupil=public.practice_actor() and exists(select from public.members where id=pupil and not teacher)
 and exists(select from public.members where id=tutor and teacher)
 and not exists(select from public.pairs p where p.pupil=requests.pupil and p.tutor=requests.tutor)
);
-- The test teacher appears only for the operator, not in the public directory.
create function public.listed_teacher(candidate uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select not exists(select from public.studio_operator where instructor=candidate and account<>auth.uid())
$$;
revoke all on function public.listed_teacher(uuid) from public,anon;
grant execute on function public.listed_teacher(uuid) to authenticated;
alter policy directory on public.members using(
 (teacher and public.listed_teacher(id)) or exists(select from public.requests where tutor=public.practice_actor() and pupil=members.id)
);
create or replace function public.accept_student(student uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 delete from requests where tutor=public.practice_actor() and pupil=student;
 if not found then raise exception '요청이 만료되었습니다'; end if;
 insert into pairs(tutor,pupil) select a.id,b.id from members a,members b
 where a.id=public.practice_actor() and a.teacher and b.id=student and not b.teacher;
 if not found then raise exception '역할을 확인하세요'; end if;
end $$;
revoke execute on function accept_student(uuid) from public,anon;
grant execute on function accept_student(uuid) to authenticated;

-- A member UUID identifies a personal studio. Pair UUIDs isolate feedback threads.
create or replace function public.visible_practice(channel uuid, recorded timestamptz, parent_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select channel=public.practice_actor() or exists(select from pairs where
 (id=channel and public.practice_actor() in(tutor,pupil)) or
 (parent_id is null and pupil=channel and tutor=public.practice_actor() and recorded>=accepted_at))
$$;
revoke execute on function visible_practice(uuid,timestamptz,uuid) from public,anon;
grant execute on function visible_practice(uuid,timestamptz,uuid) to authenticated;
alter policy shared on posts using(ready and not removed and (expires is null or expires>now()) and visible_practice(room,created,parent));
create or replace function public.compose(channel uuid, heading text, memo text, reply uuid, ext text, duration real) returns posts language plpgsql security definer set search_path=public,pg_temp as $$
declare p posts;
begin
if channel is null or not visible_practice(channel,null,null) or
(reply is not null and not exists(select from posts where id=reply and (room=channel or exists(select from pairs b where b.id=channel and b.pupil=posts.room and posts.created>=b.accepted_at)) and parent is null and ready and not removed and expires>now())) or
(reply is null and (ext is null or coalesce(trim(heading),'')='')) or
(ext is null and coalesce(trim(memo),'')='') or ext not in ('mp3','wav','m4a','webm','ogg','mp4') then raise exception '공유할 수 없습니다'; end if;
insert into posts(room,author,title,body,parent,path,seconds,ready,expires) values(channel,public.practice_actor(),heading,memo,reply,gen_random_uuid()::text||'.'||ext,duration,ext is null,case when ext is not null then now()+interval '1 hour' end) returning * into p;
return p;
end $$;

create or replace function public.post_action(item uuid, action text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
if action='publish' then
update posts p set ready=true,created=o.created_at,expires=o.created_at+interval '14 days' from storage.objects o where p.id=item and p.author=public.practice_actor() and not p.ready and not p.removed and p.expires>now() and o.bucket_id='vocals' and o.name=p.path and visible_practice(p.room,null,null);
elsif action='seen' then
update posts set seen=true where id=item and author<>public.practice_actor() and ready and visible_practice(room,created,parent);
elsif action='delete' then
update posts set removed=true where author=public.practice_actor() and id=item;
else raise exception 'invalid'; end if;
if not found then raise exception '요청을 처리할 수 없습니다'; end if;
end $$;
create or replace function public.can_upload(filename text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
select exists(select from posts where path=filename and author=public.practice_actor() and not ready and not removed and expires>now() and visible_practice(room,null,null))
$$;
commit;
