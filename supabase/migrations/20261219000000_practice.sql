begin;
alter table pairs add column accepted_at timestamptz not null default clock_timestamp();
create table public.requests(
 tutor uuid references members on delete cascade,
 pupil uuid references members on delete cascade,
 primary key(tutor,pupil)
);
alter table requests enable row level security;
revoke all on requests from public,anon,authenticated;
grant select,delete,insert on requests to authenticated;
create policy involved on requests for select using(auth.uid() in(tutor,pupil));
create policy cancel on requests for delete using(auth.uid() in(tutor,pupil));
create policy apply on requests for insert with check (
 pupil=auth.uid() and exists(select from members where id=pupil and not teacher)
 and exists(select from members where id=tutor and teacher)
 and not exists(select from pairs p where p.pupil=requests.pupil and p.tutor=requests.tutor)
);
create policy directory on members for select to authenticated using(
 teacher or exists(select from requests where tutor=auth.uid() and pupil=members.id)
);
revoke execute on function issue(),connect_peer(text) from public,anon,authenticated;
create function public.accept_student(student uuid) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
 delete from requests where tutor=auth.uid() and pupil=student;
 if not found then raise exception '요청이 만료되었습니다'; end if;
 insert into pairs(tutor,pupil) select a.id,b.id from members a,members b
 where a.id=auth.uid() and a.teacher and b.id=student and not b.teacher;
 if not found then raise exception '역할을 확인하세요'; end if;
end $$;
revoke execute on function accept_student(uuid) from public,anon;
grant execute on function accept_student(uuid) to authenticated;

-- A member UUID identifies a personal studio. Pair UUIDs isolate feedback threads.
create function public.visible_practice(channel uuid, recorded timestamptz, parent_id uuid)
returns boolean language sql stable security definer set search_path=public,pg_temp as $$
 select channel=auth.uid() or exists(select from pairs where
 (id=channel and auth.uid() in(tutor,pupil)) or
 (parent_id is null and pupil=channel and tutor=auth.uid() and recorded>=accepted_at))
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
insert into posts(room,author,title,body,parent,path,seconds,ready,expires) values(channel,auth.uid(),heading,memo,reply,gen_random_uuid()::text||'.'||ext,duration,ext is null,case when ext is not null then now()+interval '1 hour' end) returning * into p;
return p;
end $$;

create or replace function public.post_action(item uuid, action text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
if action='publish' then
update posts p set ready=true,created=o.created_at,expires=o.created_at+interval '14 days' from storage.objects o where p.id=item and p.author=auth.uid() and not p.ready and not p.removed and p.expires>now() and o.bucket_id='vocals' and o.name=p.path and visible_practice(p.room,null,null);
elsif action='seen' then
update posts set seen=true where id=item and author<>auth.uid() and ready and visible_practice(room,created,parent);
elsif action='delete' then
update posts set removed=true where author=auth.uid() and id=item;
else raise exception 'invalid'; end if;
if not found then raise exception '요청을 처리할 수 없습니다'; end if;
end $$;
create or replace function public.can_upload(filename text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
select exists(select from posts where path=filename and author=auth.uid() and not ready and not removed and expires>now() and visible_practice(room,null,null))
$$;
select cron.schedule('vocal-cleanup','* * * * *',$job$
update public.posts p set removed=true where not removed and (expires<=now() or (not exists(select from public.members where id=p.room) and not exists(select from public.pairs where id=p.room)) or exists(select from public.posts root where root.id=p.parent and (root.removed or root.expires<=now())));
select net.http_delete(url:=(select decrypted_secret from vault.decrypted_secrets where name='vocal_url')||'/storage/v1/object/vocals/'||o.name,
headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='vocal_service')))
from storage.objects o where bucket_id='vocals' and not exists(select from public.posts p where path=o.name and not removed) order by random() limit 50;
delete from public.posts p where removed and not exists(select from storage.objects where bucket_id='vocals' and name=p.path) and not exists(select from public.posts where parent=p.id);
$job$);
commit;
