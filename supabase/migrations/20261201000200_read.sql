-- Keep membership and expiry mandatory even on releases without operation metadata.
alter policy vocal_read on storage.objects using(bucket_id='vocals'
 and coalesce(storage.operation(),'') not like '%sign%'
 and exists(select from public.posts where path=objects.name));
