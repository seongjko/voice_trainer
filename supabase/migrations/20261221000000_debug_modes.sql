begin;
-- Provision the single account separately, by verified Auth UUID.
create table public.studio_operator(
 singleton boolean primary key default true check(singleton),
 account uuid not null unique references auth.users on delete cascade
);
alter table public.studio_operator enable row level security;
revoke all on public.studio_operator from public,anon,authenticated,service_role;

create function public.studio_mode(as_teacher boolean default null)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.studio_operator where account=auth.uid()) then
   if as_teacher is null then return false; end if;
   raise insufficient_privilege using message='모드를 전환할 권한이 없습니다.';
 end if;
 if as_teacher is not null then
   update public.members set teacher=as_teacher where id=auth.uid();
   if not found then raise exception '프로필을 찾을 수 없습니다.'; end if;
 end if;
 return true;
end $$;
revoke all on function public.studio_mode(boolean) from public,anon;
grant execute on function public.studio_mode(boolean) to authenticated;
commit;
