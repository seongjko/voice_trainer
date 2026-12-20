begin;
-- Invoker rights: RLS still filters members, posts, pairs, requests and receipts.
create function public.studio_page(selected uuid, page_number integer, page_size integer, directory boolean)
returns jsonb language sql stable security invoker set search_path='' as $$
with actor as (select public.practice_actor() as id),
links as materialized (select * from public.pairs),
pending as materialized (select * from public.requests),
current_room as (
 select coalesce((select id from links where id=selected),
    (select id from links where tutor=actor.id order by id limit 1),actor.id) as id from actor
),
roots as materialized (
 select p.* from public.posts p,current_room c
 where p.parent is null and (p.room=c.id or exists
   (select from links l where l.id=c.id and l.pupil=p.room and p.created>=l.accepted_at))
),
page as (
 select * from roots order by created desc,id desc
 limit least(greatest(page_size,1),50) offset greatest(page_number,0)::bigint*least(greatest(page_size,1),50)
),
entries as (
 select * from page union all
 select p.* from public.posts p join page on page.id=p.parent
 where p.room=(select id from current_room) or (select id from current_room)=(select id from actor)
),
unread as (
 select distinct p.room from public.posts p,actor a where p.author<>a.id
 and not exists(select from public.post_reads r where r.post_id=p.id and r.reader=a.id)
),
remaining as (
 select l.id,count(*) as amount from links l join public.posts p
 on p.author=l.pupil and (p.room=l.id or (p.room=l.pupil and p.created>=l.accepted_at))
 where l.tutor=(select id from actor) and p.parent is null
 and not exists(select from public.posts reply where reply.parent=p.id and reply.room=l.id and reply.kind='feedback')
 group by l.id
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
 'posts',coalesce((select jsonb_agg(to_jsonb(p)||jsonb_build_object('readers',
  array(select reader from public.post_reads where post_id=p.id)) order by created desc,id desc)
  from entries p),'[]')
)
$$;
revoke all on function public.studio_page(uuid,integer,integer,boolean) from public,anon;
grant execute on function public.studio_page(uuid,integer,integer,boolean) to authenticated;
commit;
