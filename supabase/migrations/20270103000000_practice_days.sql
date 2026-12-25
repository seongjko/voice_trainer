begin;
create schema practice_stats;
revoke all on schema practice_stats from public, anon, authenticated;

create table practice_stats.expired (
  pupil uuid not null references public.members on delete cascade,
  board uuid references public.pairs on delete cascade,
  practiced date not null,
  recordings integer not null,
  unique nulls not distinct (pupil, board, practiced)
);

-- Transfer the count exactly once, before cleanup removes the shares.
create function practice_stats.archive_day() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into practice_stats.expired as e(pupil,board,practiced,recordings)
  select old.author,channels.board,(old.created at time zone 'Asia/Seoul')::date,1
  from (
    select null::uuid as board
    union
    select b.id from public.pairs b
    where b.pupil=old.author and (b.id=old.room or exists(
      select from public.board_shares s where s.recording=old.id and s.board=b.id))
  ) channels
  on conflict (pupil,board,practiced) do update set recordings=e.recordings+1;
  return new;
end $$;
create trigger archive_practice after update of removed on public.posts
for each row when (not old.removed and new.removed and old.ready
  and old.kind='recording' and old.created is not null and old.expires<=now())
execute function practice_stats.archive_day();

create function public.practice_month(selected uuid)
returns table(day_number integer, recordings integer)
language sql stable security definer set search_path='' as $$
  with actor as (select public.practice_actor() id),
  scope as (
    select m.id pupil,null::uuid board from public.members m,actor a
    where m.id=a.id and selected=m.id and not m.teacher
    union all
    select b.pupil,b.id from public.pairs b,actor a where b.id=selected and b.tutor=a.id
  ), days as (
    select e.practiced,e.recordings n from practice_stats.expired e join scope s
      on e.pupil=s.pupil and e.board is not distinct from s.board
    union all
    select (p.created at time zone 'Asia/Seoul')::date,1
    from public.posts p join scope s on p.author=s.pupil
    where p.ready and not p.removed and p.kind='recording' and p.created<=now()
      and (s.board is null or p.room=s.board or exists(
        select from public.board_shares sh where sh.recording=p.id and sh.board=s.board))
  )
  select extract(day from practiced)::integer,sum(n)::integer from days
  where practiced>=date_trunc('month',now() at time zone 'Asia/Seoul')::date
    and practiced<=(now() at time zone 'Asia/Seoul')::date
  group by practiced
$$;
revoke all on function public.practice_month(uuid) from public,anon;
grant execute on function public.practice_month(uuid) to authenticated;
commit;
