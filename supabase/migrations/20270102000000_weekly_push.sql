-- Keep legacy date fields for older clients, without limiting delivery.
create or replace function vocal_push.cutoff(recipient uuid, event_time timestamptz)
returns timestamptz language sql stable set search_path='' as $$
 with local_event as (select event_time at time zone 'Asia/Seoul' as t)
 select (t::date + make_interval(mins=>coalesce(s.ends,1080))) at time zone 'Asia/Seoul'
 from local_event left join public.push_schedules s on s.owner=recipient
 where extract(isodow from t)::int=any(coalesce(s.weekdays,array[1,2,3,4,5]))
 and t>=t::date+make_interval(mins=>coalesce(s.starts,540))
 and t<t::date+make_interval(mins=>coalesce(s.ends,1080))
$$;
