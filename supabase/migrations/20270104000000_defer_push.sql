begin;
alter table vocal_push.devices add column tested_at timestamptz;
create or replace function public.push_device(operation text, address text, credentials jsonb default '{}')
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.practice_actor(); session uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if session is null or actor is null then raise insufficient_privilege;end if;
 if operation='test' then
  update vocal_push.devices set tested_at=now()
  where owner=actor and sid=session and endpoint=address and keys=credentials
   and (tested_at is null or tested_at<=now()-interval '30 seconds');
  return found;
 end if;
 if operation='status' then
  return exists(select from vocal_push.devices where owner=actor and sid=session and endpoint=address);
 elsif operation='remove' then
  delete from vocal_push.devices where sid=session and owner=actor;
  return false;
 end if;
 if operation is distinct from 'enable' or length(address)>2000 or address is null
   or address !~ '^https://(fcm[.]googleapis[.]com/(fcm/send|wp)|([a-z0-9-]+[.])*push[.]apple[.]com|updates[.]push[.]services[.]mozilla[.]com)/[a-zA-Z0-9_:.%~/?=&+-]+$'
   or coalesce(credentials->>'p256dh','') !~ '^B[A-Za-z0-9_-]{86}$'
   or coalesce(credentials->>'auth','') !~ '^[A-Za-z0-9_-]{22}$'
 then raise exception '알림 정보를 확인하세요.';end if;
 delete from vocal_push.devices where (sid=session and owner=actor) or
  (endpoint=address and keys->>'auth'=credentials->>'auth');
 insert into vocal_push.devices(owner,sid,endpoint,keys) values(actor,session,address,
  jsonb_build_object('p256dh',credentials->>'p256dh','auth',credentials->>'auth'));
 return true;
end $$;

-- An event survives quiet hours only while the recipient can still open it.
create view vocal_push.valid_jobs as
 select j.id,d.owner,p.kind::text as kind,r.id as recording
 from vocal_push.jobs j join vocal_push.devices d on d.id=j.device
 join public.pairs b on b.id=j.board and d.owner in (b.pupil,b.tutor)
 join public.posts p on p.id=j.event_id
 join public.posts r on r.id=coalesce(p.parent,p.id) and r.author=b.pupil
 where p.ready and not p.removed and (p.expires is null or p.expires>now())
 and (p.parent is null or p.room=b.id)
 and r.ready and not r.removed and r.expires>now() and r.path is not null
 and (r.room=b.id or exists(select from public.board_shares s where s.board=b.id and s.recording=r.id));

create view vocal_push.ready_jobs as
 select v.*,j.due,vocal_push.cutoff(v.owner,now()) as cutoff
 from vocal_push.valid_jobs v join vocal_push.jobs j using(id)
 where j.due<=now() and j.attempts<4 and vocal_push.cutoff(v.owner,now()) is not null;

create or replace function public.claim_push()
returns table(job uuid,endpoint text,keys jsonb,kind text,board uuid,recording uuid,cutoff timestamptz)
language sql security definer set search_path='' as $$
 with batch as (
  select v.*,d.endpoint,d.keys,j.board
  from vocal_push.ready_jobs v join vocal_push.jobs j using(id)
  join vocal_push.devices d on d.id=j.device
  order by v.due,v.id limit 30 for update of j skip locked
 )
 update vocal_push.jobs j set due=now()+interval '2 minutes',attempts=j.attempts+1
 from batch a where j.id=a.id returning a.id,a.endpoint,a.keys,a.kind,a.board,a.recording,a.cutoff
$$;
drop function vocal_push.claim_push();

drop function public.finish_push(uuid[],uuid[]);
create function public.finish_push(sent uuid[], expired uuid[], deferred uuid[] default '{}')
returns void language plpgsql security definer set search_path='' as $$
begin
 delete from vocal_push.devices d using vocal_push.jobs j where j.id=any(expired) and d.id=j.device;
 delete from vocal_push.jobs where id=any(sent);
 -- No provider request was made on a holiday. Retry from the next Korean calendar day.
 update vocal_push.jobs set attempts=greatest(0,attempts-1),
  due=(((due-interval '2 minutes') at time zone 'Asia/Seoul')::date+1)::timestamp at time zone 'Asia/Seoul'
 where id=any(deferred);
end $$;
revoke all on function public.finish_push(uuid[],uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.finish_push(uuid[],uuid[],uuid[]) to service_role;

select cron.schedule('vocal-web-push','* * * * *',$job$
 delete from vocal_push.jobs where (attempts>=4 and due<=now())
 or not exists(select from vocal_push.valid_jobs v where v.id=jobs.id);
 select net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='vocal_url')||'/functions/v1/send-push',
 headers:=jsonb_build_object('x-vocal-push',(select decrypted_secret from vault.decrypted_secrets where name='vocal_push_dispatch')),
 body:='{}'::jsonb,timeout_milliseconds:=30000)
 where exists(select from vocal_push.ready_jobs);
$job$);
commit;
