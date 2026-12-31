begin;
create table public.push_schedules(
 owner uuid primary key default public.practice_actor() references public.members on delete cascade,
 weekdays integer[] not null default '{1,2,3,4,5}',
 starts integer not null default 540,
 ends integer not null default 1080,
 first_day date, last_day date,
 check(cardinality(weekdays) between 1 and 7 and array_ndims(weekdays)=1
  and array_position(weekdays,null) is null and weekdays <@ array[1,2,3,4,5,6,7]),
 check(starts>=0 and starts<ends and ends<=1440),
 check(first_day<=last_day)
);
alter table public.push_schedules enable row level security;
revoke all on public.push_schedules from public,anon,authenticated;
grant select,insert,update on public.push_schedules to authenticated;
create policy my_schedule on public.push_schedules to authenticated
 using(owner=(select public.practice_actor())) with check(owner=(select public.practice_actor()));

-- Return the exclusive end of the event's local window, or null for quiet hours.
create function vocal_push.cutoff(recipient uuid, event_time timestamptz)
returns timestamptz language sql stable set search_path='' as $$
 with local_event as (select event_time at time zone 'Asia/Seoul' as t)
 select (t::date + make_interval(mins=>coalesce(s.ends,1080))) at time zone 'Asia/Seoul'
 from local_event left join public.push_schedules s on s.owner=recipient
 where extract(isodow from t)::int=any(coalesce(s.weekdays,array[1,2,3,4,5]))
 and (s.first_day is null or t::date>=s.first_day)
 and (s.last_day is null or t::date<=s.last_day)
 and t>=t::date+make_interval(mins=>coalesce(s.starts,540))
 and t<t::date+make_interval(mins=>coalesce(s.ends,1080))
$$;

-- Keep the existing access and lease checks. Expired or muted jobs are acknowledged without sending.
alter function public.claim_push() set schema vocal_push;
create function public.claim_push() returns table(job uuid,endpoint text,keys jsonb,kind text,board uuid,recording uuid,cutoff timestamptz)
language sql security definer set search_path='' as $$
 select batch.*,vocal_push.cutoff(d.owner,j.created)
 from vocal_push.claim_push() batch join vocal_push.jobs j on j.id=batch.job
 join vocal_push.devices d on d.id=j.device
$$;
revoke all on function public.claim_push() from public,anon,authenticated;
grant execute on function public.claim_push() to service_role;
commit;
