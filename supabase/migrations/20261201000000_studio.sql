create table public.members(id uuid primary key references auth.users, nickname text not null check(length(nickname) between 1 and 40), teacher boolean not null);
create table public.invites(owner uuid primary key references members, code text unique default upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)));
create table public.pairs(id uuid primary key default gen_random_uuid(), tutor uuid references members not null, pupil uuid references members not null, unique(tutor,pupil));
create table public.posts(id uuid primary key default gen_random_uuid(), room uuid not null, author uuid not null references members, parent uuid references posts, title text check(length(title)<=120), body text check(length(body)<=4000), path text unique, seconds real, created timestamptz default now(), expires timestamptz, ready boolean default false, seen boolean default false, removed boolean default false);
create index on posts(room,created desc);
alter table members enable row level security;
alter table invites enable row level security;
alter table pairs enable row level security;
alter table posts enable row level security;
revoke all on members,invites,pairs,posts from public,anon,authenticated;
grant select on members,invites,pairs,posts to authenticated;
grant insert on members to authenticated;
grant delete on pairs to authenticated;
create policy own on members for insert with check(id=auth.uid());
create policy participant on pairs for all using(auth.uid() in(tutor,pupil));
create policy contacts on members for select using(id=auth.uid() or exists(select from pairs where members.id in(tutor,pupil)));
create policy mine on invites for select using(owner=auth.uid());
create policy shared on posts for select using(ready and not removed and (expires is null or expires>now()) and exists(select from pairs where pairs.id=room));

create function public.issue() returns text language plpgsql security definer set search_path=public,pg_temp as $$
declare result text;
begin
insert into invites(owner) values(auth.uid()) on conflict(owner) do update set code=default returning code into result;
return result;
end $$;
create function public.connect_peer(token text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare other uuid;
begin
delete from invites where code=upper(trim(token)) returning owner into other;
insert into pairs(tutor,pupil) select a.id,b.id from members a,members b where a.teacher and not b.teacher and other is not null and auth.uid() is not null and a.id in(other,auth.uid()) and b.id in(other,auth.uid());
if not found then raise exception '잘못된 코드이거나 같은 역할입니다'; end if;
end $$;

create function public.compose(channel uuid, heading text, memo text, reply uuid, ext text, duration real) returns posts language plpgsql security definer set search_path=public,pg_temp as $$
declare p posts;
begin
if not exists(select from pairs where id=channel and auth.uid() in(tutor,pupil)) or
(reply is not null and not exists(select from posts where id=reply and room=channel and parent is null and ready and not removed and expires>now())) or
(reply is null and (ext is null or coalesce(trim(heading),'')='')) or
(ext is null and coalesce(trim(memo),'')='') or ext not in ('mp3','wav','m4a','webm','ogg','mp4') then raise exception '공유할 수 없습니다'; end if;
insert into posts(room,author,title,body,parent,path,seconds,ready,expires) values(channel,auth.uid(),heading,memo,reply,gen_random_uuid()::text||'.'||ext,duration,ext is null,case when ext is not null then now()+interval '1 hour' end) returning * into p;
return p;
end $$;

create function public.post_action(item uuid, action text) returns void language plpgsql security definer set search_path=public,pg_temp as $$
begin
if action='publish' then
update posts p set ready=true,created=o.created_at,expires=o.created_at+interval '14 days' from storage.objects o where p.id=item and p.author=auth.uid() and not p.ready and not p.removed and p.expires>now() and o.bucket_id='vocals' and o.name=p.path and exists(select from pairs where id=p.room and auth.uid() in(tutor,pupil));
elsif action='seen' then
update posts set seen=true where id=item and author<>auth.uid() and ready and exists(select from pairs where id=room and auth.uid() in(tutor,pupil));
elsif action='delete' then
update posts set removed=true where author=auth.uid() and id=item;
else raise exception 'invalid'; end if;
if not found then raise exception '요청을 처리할 수 없습니다'; end if;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('vocals','vocals',false,52428800,array['audio/mpeg','audio/wav','audio/mp4','audio/webm','audio/ogg']);
create function public.can_upload(filename text) returns boolean language sql stable security definer set search_path=public,pg_temp as $$
select exists(select from posts join pairs on pairs.id=room where path=filename and author=auth.uid() and not ready and not removed and expires>now() and auth.uid() in(tutor,pupil))
$$;
create policy vocal_write on storage.objects for insert to authenticated with check(bucket_id='vocals' and public.can_upload(name));
create policy vocal_read on storage.objects for select to authenticated using(bucket_id='vocals' and storage.allow_only_operation('storage.object.get_authenticated') and exists(select from public.posts where path=name));
revoke execute on function issue(),connect_peer(text),compose(uuid,text,text,uuid,text,real),post_action(uuid,text),can_upload(text) from public,anon;
grant execute on function issue(),connect_peer(text),compose(uuid,text,text,uuid,text,real),post_action(uuid,text),can_upload(text) to authenticated;

create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('vocal-cleanup','* * * * *',$job$
update public.posts p set removed=true where not removed and (expires<=now() or not exists(select from public.pairs where id=p.room) or exists(select from public.posts root where root.id=p.parent and (root.removed or root.expires<=now())));
select net.http_delete(url:=(select decrypted_secret from vault.decrypted_secrets where name='vocal_url')||'/storage/v1/object/vocals/'||o.name,
headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='vocal_service')))
from storage.objects o where bucket_id='vocals' and not exists(select from public.posts p where path=o.name and not removed) order by random() limit 50;
delete from public.posts p where removed and not exists(select from storage.objects where bucket_id='vocals' and name=p.path) and not exists(select from public.posts where parent=p.id);
$job$);
