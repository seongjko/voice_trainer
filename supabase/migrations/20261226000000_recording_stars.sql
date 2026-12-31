begin;
create table public.recording_stars (
 owner uuid not null references public.members on delete cascade,
 recording uuid not null references public.posts on delete cascade,
 primary key(owner, recording)
);
alter table public.recording_stars enable row level security;
revoke all on public.recording_stars from public, anon, authenticated;
grant select,insert,delete on public.recording_stars to authenticated;
create policy own_stars on public.recording_stars to authenticated
 using (owner=(select public.practice_actor()) and exists(
  select from public.posts p where p.id=recording and p.author=owner and p.kind='recording'
  and p.ready and not p.removed and p.expires>now()
  and exists(select from public.members m where m.id=owner and not m.teacher)
 ));

-- The default preserves calls from earlier clients and studio_page.
drop function public.board_page(uuid,integer,integer,boolean,boolean);
create function public.board_page(selected uuid, page_number integer, page_size integer, directory boolean, waiting boolean, starred_only boolean default false)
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
 where not c.teacher and c.id=a.id and p.parent is null and
  ((not starred_only and p.room=a.id) or
   (starred_only and p.author=a.id and exists(select from public.recording_stars s where s.recording=p.id)))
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
 'posts',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object(
  'starred',exists(select from public.recording_stars s where s.recording=p.id),
  'boards',array(select board from catalog where id=p.id),'readers',
  array(select reader from public.post_reads where post_id=p.id)) order by posted desc,id desc)
  from entries p),'[]')
)
$$;
revoke all on function public.board_page(uuid,integer,integer,boolean,boolean,boolean) from public,anon;
grant execute on function public.board_page(uuid,integer,integer,boolean,boolean,boolean) to authenticated;
commit;
