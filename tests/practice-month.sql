begin;
do $$
declare
 student uuid:=gen_random_uuid();
 tutor uuid:=gen_random_uuid();
 board uuid:=gen_random_uuid();
 item uuid;
begin
 insert into auth.users(id) values(student),(tutor);
 insert into public.members values(student,'Student',false),(tutor,'Teacher',true);
 insert into public.pairs(id,pupil,tutor) values(board,student,tutor);
 insert into public.posts(room,author,ready,created,expires,title)
 values(student,student,true,now(),now(),'shared') returning id into item;
 insert into public.board_shares(recording,board) values(item,board);
 insert into public.posts(room,author,ready,created,expires,title)
 values(student,student,true,now(),now(),'private');
 perform set_config('request.jwt.claims',jsonb_build_object('sub',student)::text,true);
 if (select sum(recordings) from public.practice_month(student)) is distinct from 2 then raise exception 'live'; end if;
 update public.posts set removed=true where author=student;
 if (select sum(recordings) from public.practice_month(student)) is distinct from 2 then raise exception 'expired'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',tutor)::text,true);
 if exists(select from public.practice_month(student)) or
 (select sum(recordings) from public.practice_month(board)) is distinct from 1 then raise exception 'privacy'; end if;
 delete from public.pairs where id=board;
 if exists(select from public.practice_month(board)) then raise exception 'unlink'; end if;
end $$;
rollback;
