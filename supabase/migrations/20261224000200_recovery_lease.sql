begin;
-- Reserve briefly. Only a committed Auth password change consumes a code.
alter table public.practice_recovery add column reserved_until timestamptz;
create function public.reserve_recovery(login_email text, token text) returns uuid
language sql security definer set search_path='' as $$
 update public.practice_recovery r set reserved_until=now()+interval '2 minutes'
 from auth.users u where r.owner=u.id and lower(u.email)=lower(trim(login_email))
 and r.fingerprint=sha256(convert_to(token,'UTF8'))
 and (r.reserved_until is null or r.reserved_until<now())
 returning r.owner
$$;
revoke all on function public.reserve_recovery(text,text) from public,anon,authenticated;
grant execute on function public.reserve_recovery(text,text) to service_role;
create function public.invalidate_recovery() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 delete from public.practice_recovery where owner=new.id;
 return new;
end $$;
revoke all on function public.invalidate_recovery() from public,anon,authenticated;
create trigger vocal_password_changed after update of encrypted_password on auth.users
 for each row when (old.encrypted_password is distinct from new.encrypted_password)
 execute function public.invalidate_recovery();
commit;
