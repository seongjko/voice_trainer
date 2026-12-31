begin;
alter table public.posts add column peaks smallint[];
create table public.board_shares(
 recording uuid not null references public.posts on delete cascade,
 board uuid not null references public.pairs on delete cascade,
 shared_at timestamptz not null default clock_timestamp(),
 primary key(recording,board)
);
create index shares_board on public.board_shares(board,shared_at desc);
alter table public.board_shares enable row level security;
revoke all on public.board_shares from public,anon,authenticated;
grant select on public.board_shares to authenticated;
create policy participants on public.board_shares for select to authenticated
 using(exists(select from public.pairs b where b.id=board));

-- Preserve previously visible recordings for their existing participants.
insert into public.board_shares(recording,board,shared_at)
select p.id,b.id,p.created from public.posts p join public.pairs b on p.room=b.pupil
 where p.parent is null and p.ready and not p.removed and p.expires>now() and p.created>=b.accepted_at;

create function public.share_recording(item uuid, target uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.board_shares(recording,board)
 select p.id,b.id from public.posts p join public.pairs b on b.pupil=p.author
 where p.id=item and b.id=target and p.author=public.practice_actor() and p.author=p.room
 and p.parent is null and p.ready and not p.removed and p.expires>now()
 on conflict do nothing;
 if not found then raise exception '이미 공유했거나 공유할 수 없는 녹음입니다.'; end if;
end $$;

create or replace function public.visible_practice(channel uuid, recorded timestamptz, parent_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select (channel=public.practice_actor() or exists(select from public.pairs
   where id=channel and public.practice_actor() in(tutor,pupil)))
 and (parent_id is null or exists(
   select from public.posts p where p.id=parent_id and p.parent is null
     and p.ready and not p.removed and p.expires>now()
     and (p.room=channel or exists(select from public.board_shares s where s.recording=p.id and s.board=channel))))
$$;
create function public.board_access(item uuid,channel uuid,parent_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select public.visible_practice(channel,null,parent_id) or
  (parent_id is null and exists(select from public.board_shares s join public.pairs b on b.id=s.board
    where s.recording=item and b.pupil=channel and b.tutor=public.practice_actor()))
$$;
alter policy shared on public.posts using(ready and not removed and (expires is null or expires>now())
 and public.board_access(id,room,parent));

create or replace function public.compose(channel uuid, heading text, memo text, reply uuid, ext text, duration real)
returns public.posts language plpgsql security definer set search_path='' as $$
declare p public.posts;
begin
 if channel is null or not public.visible_practice(channel,null,reply)
 or (reply is null and (ext is null or coalesce(trim(heading),'')=''
   or not exists(select from public.members where id=public.practice_actor() and not teacher)))
 or (ext is null and coalesce(trim(memo),'')='')
 or ext not in ('mp3','wav','m4a','webm','ogg','mp4') then raise exception '공유할 수 없습니다'; end if;
 insert into public.posts(room,author,title,body,parent,path,seconds,ready,expires)
 values(channel,public.practice_actor(),heading,memo,reply,gen_random_uuid()::text||'.'||ext,duration,
  ext is null,case when ext is not null then now()+interval '1 hour' end)
 returning * into p;
 return p;
end $$;

create function public.publish_audio(item uuid, waveform smallint[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 if cardinality(waveform)<>100 or array_ndims(waveform)<>1
  or exists(select from unnest(waveform) x where x is null or x not between 0 and 100)
 then raise exception '잘못된 파형입니다.'; end if;
 perform public.post_action(item,'publish');
 update public.posts set peaks=waveform where id=item and author=public.practice_actor();
end $$;
revoke all on function public.share_recording(uuid,uuid),public.board_access(uuid,uuid,uuid),
 public.publish_audio(uuid,smallint[]) from public,anon;
grant execute on function public.share_recording(uuid,uuid),public.board_access(uuid,uuid,uuid),
 public.publish_audio(uuid,smallint[]) to authenticated;
create or replace function public.mark_read(items uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.practice_actor();
begin
  insert into public.post_reads(post_id,reader)
  select id,actor from public.posts
  where id=any(items) and author<>actor and ready and not removed
    and (expires is null or expires>now()) and public.board_access(id,room,parent)
  on conflict do nothing;
  -- Legacy clients still expect a single flag. New clients use post_reads only.
  update public.posts p set seen=true where p.id=any(items) and not p.seen
    and exists(select from public.post_reads r where r.post_id=p.id and r.reader=actor);
end $$;

create function public.board_page(selected uuid, page_number integer, page_size integer, directory boolean, waiting boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
with actor as (select public.practice_actor() as id),
links as materialized (select * from public.pairs),
pending as materialized (select * from public.requests),
current_room as (
 select coalesce((select id from links where id=selected),actor.id) as id,
 exists(select from public.members m where m.id=actor.id and m.teacher) as teacher from actor
),
catalog as materialized (
 select p.id,coalesce(s.board,p.room) as board,coalesce(s.shared_at,p.created) as posted,
  l.pupil=p.author and not exists(select from public.posts reply where reply.parent=p.id and reply.room=l.id and reply.kind='feedback') as unanswered
 from public.posts p left join public.board_shares s on s.recording=p.id
 join links l on l.id=coalesce(s.board,p.room) where p.parent is null
),
roots as (
 select p.*,p.created as posted from public.posts p,current_room c,actor a
 where not c.teacher and c.id=a.id and p.room=a.id and p.parent is null
 union all
 select p.*,b.posted from catalog b join public.posts p on p.id=b.id,current_room c,actor a
 where (b.board=c.id or (c.teacher and c.id=a.id)) and (not waiting or b.unanswered)
),
page as (
 select * from roots order by posted desc,id desc
 limit least(greatest(page_size,1),50) offset greatest(page_number,0)::bigint*least(greatest(page_size,1),50)
),
entries as (
 select * from page union all
 select p.*,p.created from public.posts p join page on page.id=p.parent,current_room c,actor a
 where p.room=c.id or c.id=a.id
),
unread as (
 select distinct coalesce(b.board,p.room) as room from public.posts p
 left join catalog b on b.id=p.id,actor a where p.author<>a.id
 and not exists(select from public.post_reads r where r.post_id=p.id and r.reader=a.id)
),
remaining as (
 select board as id,count(*) as amount from catalog where unanswered group by board
)
select jsonb_build_object(
 'actor',(select id from actor),
 'total',(select count(*) from roots),
 'members',coalesce((select jsonb_agg(m order by nickname,id) from public.members m
  where m.id=(select id from actor) or (directory and m.teacher)
  or exists(select from links l where m.id in (l.tutor,l.pupil))
  or exists(select from pending r where m.id in (r.tutor,r.pupil))),'[]'),
 'rooms',coalesce((select jsonb_agg(to_jsonb(l)||jsonb_build_object('pending',coalesce(r.amount,0)) order by l.id)
 from links l left join remaining r on l.id=r.id),'[]'),
 'requests',coalesce((select jsonb_agg(pending) from pending),'[]'),
 'unread',coalesce((select jsonb_agg(room) from unread),'[]'),
 'posts',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('boards',array(select board from catalog where id=p.id),'readers',
  array(select reader from public.post_reads where post_id=p.id)) order by posted desc,id desc)
  from entries p),'[]')
)
$$;
revoke all on function public.board_page(uuid,integer,integer,boolean,boolean) from public,anon;
grant execute on function public.board_page(uuid,integer,integer,boolean,boolean) to authenticated;
create or replace function public.studio_page(selected uuid,page_number integer,page_size integer,directory boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
 select public.board_page(coalesce((select id from public.pairs where id=selected),
  (select id from public.pairs where tutor=public.practice_actor() order by id limit 1),selected),
  page_number,page_size,directory,false)
$$;
commit;
