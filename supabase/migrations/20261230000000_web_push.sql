begin;
create schema vocal_push;
revoke all on schema vocal_push from public,anon,authenticated;
create table vocal_push.devices(
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references public.members on delete cascade,
 sid uuid not null references auth.sessions(id) on delete cascade,
 endpoint text not null unique, keys jsonb not null,
 unique(sid,owner)
);
create index push_owner on vocal_push.devices(owner);
create table vocal_push.jobs(
 id uuid primary key default gen_random_uuid(),
 device uuid not null references vocal_push.devices on delete cascade,
 event_id uuid not null references public.posts on delete cascade,
 board uuid not null references public.pairs on delete cascade,
 attempts int not null default 0, due timestamptz not null default now(),
 created timestamptz not null default now(),unique(device,event_id,board)
);
create index push_due on vocal_push.jobs(due);

create function public.push_device(operation text, address text, credentials jsonb default '{}')
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.practice_actor(); session uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 if session is null or actor is null then raise insufficient_privilege;end if;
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
revoke all on function public.push_device(text,text,jsonb) from public,anon;
grant execute on function public.push_device(text,text,jsonb) to authenticated;

create function vocal_push.enqueue() returns trigger language plpgsql security definer set search_path='' as $$
declare channel uuid; item uuid;
begin
 if tg_table_name='board_shares' then channel:=new.board;item:=new.recording;
 else channel:=new.room;item:=new.id;
 end if;
 insert into vocal_push.jobs(device,event_id,board)
 select d.id,p.id,b.id from public.posts p join public.pairs b on b.id=channel
 join vocal_push.devices d on d.owner=case when p.author=b.pupil then b.tutor else b.pupil end
 where p.id=item and p.ready and not p.removed and p.author in (b.tutor,b.pupil)
 and p.kind in ('recording','question','feedback')
 on conflict do nothing;
 return null;
end $$;
create trigger push_post after insert on public.posts for each row when(new.ready) execute function vocal_push.enqueue();
create trigger push_published after update of ready on public.posts for each row when(new.ready and not old.ready) execute function vocal_push.enqueue();
create trigger push_share after insert on public.board_shares for each row execute function vocal_push.enqueue();

-- Recheck the session, board and recording at dispatch time.
create function public.claim_push() returns table(job uuid,endpoint text,keys jsonb,kind text,board uuid,recording uuid)
language sql security definer set search_path='' as $$
 with batch as (
 select j.id,d.endpoint,d.keys,p.kind::text as kind,b.id as board,r.id as recording
 from vocal_push.jobs j join vocal_push.devices d on d.id=j.device
 join public.pairs b on b.id=j.board and d.owner in (b.pupil,b.tutor)
 join public.posts p on p.id=j.event_id
 join public.posts r on r.id=coalesce(p.parent,p.id) and r.author=b.pupil
 where j.due<=now() and j.attempts<4 and j.created>now()-interval '1 hour'
 and p.ready and not p.removed and (p.expires is null or p.expires>now())
 and (p.parent is null or p.room=b.id)
 and r.ready and not r.removed and r.expires>now() and r.path is not null
 and (r.room=b.id or exists(select from public.board_shares s where s.board=b.id and s.recording=r.id))
 order by j.due limit 30 for update of j skip locked
 )
 update vocal_push.jobs j set due=now()+interval '2 minutes',attempts=attempts+1
 from batch a where j.id=a.id returning a.id,a.endpoint,a.keys,a.kind,a.board,a.recording
$$;
create function public.finish_push(sent uuid[], expired uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 delete from vocal_push.devices d using vocal_push.jobs j where j.id=any(expired) and d.id=j.device;
 delete from vocal_push.jobs where id=any(sent);
end $$;
revoke all on function public.claim_push(),public.finish_push(uuid[],uuid[]) from public,anon,authenticated;
grant execute on function public.claim_push(),public.finish_push(uuid[],uuid[]) to service_role;

create function public.push_position(channel uuid, recording_id uuid)
returns bigint language sql stable security invoker set search_path='' as $$
 select idx from (
 select p.id,row_number() over(order by coalesce(s.shared_at,p.created) desc,p.id desc)-1 as idx
 from public.posts p left join public.board_shares s on s.recording=p.id and s.board=channel
 where p.parent is null and (p.room=channel or s.board=channel)
 and exists(select from public.pairs where id=channel)
 ) visible where id=recording_id
$$;
revoke all on function public.push_position(uuid,uuid) from public,anon;
grant execute on function public.push_position(uuid,uuid) to authenticated;

select cron.schedule('vocal-web-push','* * * * *',$job$
 delete from vocal_push.jobs where created<=now()-interval '1 hour' or (attempts>=4 and due<=now());
 select net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='vocal_url')||'/functions/v1/send-push',
 headers:=jsonb_build_object('Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='vocal_service')),
 body:='{}'::jsonb,timeout_milliseconds:=30000)
 where exists(select from vocal_push.jobs where due<=now() and attempts<4);
$job$);
commit;
