begin;
-- Keep the scheduler credential separate from the service role used for database RPCs.
select vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'vocal_push_dispatch')
where not exists(select from vault.secrets where name='vocal_push_dispatch');
select cron.schedule('vocal-web-push','* * * * *',$job$
 delete from vocal_push.jobs where created<=now()-interval '1 hour' or (attempts>=4 and due<=now());
 select net.http_post(url:=(select decrypted_secret from vault.decrypted_secrets where name='vocal_url')||'/functions/v1/send-push',
 headers:=jsonb_build_object('x-vocal-push',(select decrypted_secret from vault.decrypted_secrets where name='vocal_push_dispatch')),
 body:='{}'::jsonb,timeout_milliseconds:=30000)
 where exists(select from vocal_push.jobs where due<=now() and attempts<4);
$job$);
commit;
