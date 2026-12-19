begin;
create table public.practice_recovery (
  owner uuid primary key references auth.users on delete cascade,
  fingerprint bytea not null unique
);
alter table public.practice_recovery enable row level security;
revoke all on public.practice_recovery from public, anon, authenticated;

create function public.new_recovery_code() returns text
language plpgsql security definer set search_path='' as $$
declare
  token text := replace(gen_random_uuid()::text,'-','');
begin
  insert into public.practice_recovery(owner,fingerprint)
  values(auth.uid(),sha256(convert_to(token,'UTF8')))
  on conflict(owner) do update set fingerprint=excluded.fingerprint;
  return token;
end $$;
revoke all on function public.new_recovery_code() from public, anon;
grant execute on function public.new_recovery_code() to authenticated;

-- Bind to the current email and consume exactly once even on concurrent requests.
create function public.use_recovery_code(login_email text, token text) returns uuid
language sql security definer set search_path='' as $$
  delete from public.practice_recovery r using auth.users u
  where r.owner=u.id and lower(u.email)=lower(trim(login_email))
    and r.fingerprint=sha256(convert_to(token,'UTF8'))
  returning r.owner;
$$;
revoke all on function public.use_recovery_code(text,text) from public, anon, authenticated;
grant execute on function public.use_recovery_code(text,text) to service_role;
commit;
