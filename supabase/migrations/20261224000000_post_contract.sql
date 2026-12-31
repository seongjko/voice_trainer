begin;
create type public.post_kind as enum ('recording','private_note','question','feedback');
alter table public.posts add column kind public.post_kind,
  add column automatic_title boolean not null default false;
-- One-time compatibility for titles produced before explicit title metadata.
update public.posts p set
  kind=case when parent is null then 'recording'
            when room=author then 'private_note'
            when m.teacher then 'feedback' else 'question' end::public.post_kind,
  automatic_title=parent is null and coalesce(title ~ '^보컬 연습 [0-9. /-]+$',false)
from public.members m where m.id=p.author;
alter table public.posts alter column kind set not null;
create index posts_thread on public.posts(parent) where parent is not null;
create index posts_author on public.posts(author) where path is not null;
create index pairs_student on public.pairs(pupil,accepted_at);

-- A slot is reserved at compose time, including failed attempts. UTC day rollover.
create table public.daily_uploads (
  owner uuid primary key references public.members on delete cascade,
  day date not null, attempts integer not null
);
alter table public.daily_uploads enable row level security;
revoke all on public.daily_uploads from public,anon,authenticated;
create function public.classify_post() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  daily_limit constant integer:=100;
  capacity constant bigint:=500*1024*1024;
  slot_size bigint;
  reserved bigint;
  today date:=(now() at time zone 'UTC')::date;
begin
  if new.parent is null then new.kind:='recording';
  elsif new.room=new.author then new.kind:='private_note';
  elsif exists(select from public.pairs where id=new.room and tutor=new.author) then new.kind:='feedback';
  elsif exists(select from public.pairs where id=new.room and pupil=new.author) then new.kind:='question';
  else raise exception '연결을 확인하세요.'; end if;
  if new.path is not null then
    insert into public.daily_uploads as d values(new.author,today,1)
    on conflict(owner) do update set day=today,
      attempts=case when d.day=today then d.attempts+1 else 1 end
    where d.day<>today or d.attempts<daily_limit;
    if not found then raise exception '오늘의 업로드 한도에 도달했습니다.'; end if;
    select file_size_limit into strict slot_size from storage.buckets where id='vocals';
    select coalesce(sum(coalesce((o.metadata->>'size')::bigint,slot_size)),0)
    into reserved from public.posts p left join storage.objects o
      on o.bucket_id='vocals' and o.name=p.path
    where p.author=new.author and p.path is not null and
      (o.id is not null or (not p.removed and p.expires>now()));
    if reserved+slot_size>capacity then raise exception '보관 용량이 부족합니다. 만료 또는 삭제 후 다시 시도하세요.'; end if;
  end if;
  return new;
end $$;
revoke all on function public.classify_post() from public,anon,authenticated;
create trigger classify_post before insert on public.posts for each row execute function public.classify_post();

-- Keep compose callable by existing clients. Only the mobile editor sets title metadata.
create function public.create_recording(channel uuid,heading text,memo text,ext text,duration real,automatic boolean)
returns public.posts language plpgsql security definer set search_path='' as $$
declare result public.posts;
begin
  result:=public.compose(channel,heading,memo,null,ext,duration);
  if automatic then
    update public.posts set automatic_title=true where id=result.id returning * into result;
  end if;
  return result;
end $$;

create table public.post_reads(
  post_id uuid references public.posts on delete cascade,
  reader uuid references public.members on delete cascade,
  read_at timestamptz default now(),
  primary key(post_id, reader)
);
alter table public.post_reads enable row level security;
revoke all on public.post_reads from public, anon, authenticated;
grant select on public.post_reads to authenticated;
create policy read_receipts on public.post_reads for select to authenticated using(
  reader=public.practice_actor() or exists(select from public.posts p where p.id=post_id and p.author=public.practice_actor())
);
-- Only a direct pair proves who read a legacy post. The timestamp is unknown.
insert into public.post_reads(post_id,reader,read_at)
select p.id,case when p.author=b.tutor then b.pupil else b.tutor end,null
from public.posts p join public.pairs b on b.id=p.room where p.seen;

create function public.mark_read(items uuid[]) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.practice_actor();
begin
  insert into public.post_reads(post_id,reader)
  select id,actor from public.posts
  where id=any(items) and author<>actor and ready and not removed
    and (expires is null or expires>now()) and public.visible_practice(room,created,parent)
  on conflict do nothing;
  -- Legacy clients still expect a single flag. New clients use post_reads only.
  update public.posts p set seen=true where p.id=any(items) and not p.seen
    and exists(select from public.post_reads r where r.post_id=p.id and r.reader=actor);
end $$;

create or replace function public.post_action(item uuid,action text) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=public.practice_actor();
begin
  case action
    when 'publish' then
      update public.posts p set ready=true,created=o.created_at,expires=o.created_at+interval '14 days'
      from storage.objects o where p.id=item and p.author=actor and not p.ready and not p.removed
       and p.expires>now() and o.bucket_id='vocals' and o.name=p.path
       and public.visible_practice(p.room,null,null);
    when 'seen' then perform public.mark_read(array[item]); return;
    when 'delete' then
      update public.posts set removed=true where author=actor and id=item;
    else raise exception 'invalid';
  end case;
  if not found then raise exception '요청을 처리할 수 없습니다'; end if;
end $$;
revoke all on function public.create_recording(uuid,text,text,text,real,boolean),public.mark_read(uuid[]) from public,anon;
grant execute on function public.create_recording(uuid,text,text,text,real,boolean),public.mark_read(uuid[]) to authenticated;
commit;
