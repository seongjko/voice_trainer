begin;
-- Keep time in milliseconds, independent of graph width and pitch sampling.
alter table public.posts
 add column start_ms integer,
 add column end_ms integer,
 add column rating text,
 add column tags text[],
 add column responds_to uuid references public.posts(id) on delete set null;

create function public.mark_pitch(channel uuid, recording uuid, memo text,
 start_at integer, end_at integer, verdict text default '', labels text[] default '{}',
 target uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 item public.posts;
begin
 if channel is null or recording is null or not public.visible_practice(channel,null,recording)
 or not exists(select from public.posts p where p.id=recording and p.path is not null
   and p.seconds > 0 and p.seconds < 'Infinity'::real and end_at <= round(p.seconds::double precision*1000))
 or start_at is null or end_at is null or start_at<0 or end_at<start_at
 or coalesce(btrim(memo),'')='' or length(memo)>4000
 then raise exception '녹음과 표시할 시간을 확인해 주세요.'; end if;
 if target is not null and not exists(
   select from public.posts q where q.id=target and q.parent=recording and q.room=channel
    and q.kind='question' and q.ready and not q.removed and q.start_ms=start_at and q.end_ms=end_at
    and (q.expires is null or q.expires>now()))
 then raise exception '질문을 확인해 주세요.'; end if;
 item:=public.compose(channel,'',btrim(memo),recording,null,0);
 if verdict is null or labels is null or
    (item.kind='feedback' and verdict not in ('correct','good','tip')) or
    (item.kind<>'feedback' and (verdict<>'' or cardinality(labels)>0 or target is not null))
    or cardinality(labels)>8 or coalesce(array_ndims(labels),1)<>1
    or not labels <@ array['목 조임','호흡 누출','접촉 불안정','음정','공명','발음','힘 과다','기타']
 then raise exception '평가 항목을 확인해 주세요.'; end if;
 update public.posts set start_ms=start_at,end_ms=end_at,rating=nullif(verdict,''),
   tags=labels,responds_to=target where id=item.id;
 return item.id;
end $$;
revoke all on function public.mark_pitch(uuid,uuid,text,integer,integer,text,text[],uuid) from public,anon;
grant execute on function public.mark_pitch(uuid,uuid,text,integer,integer,text,text[],uuid) to authenticated;
commit;
