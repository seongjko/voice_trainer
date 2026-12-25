"""Explicit opt-in smoke test on an initialized project. No existing users are modified."""
import os,json,uuid,urllib.request as http,urllib.error as errors
url=os.environ['VITE_SUPABASE_URL']
key=os.environ['VITE_SUPABASE_PUBLISHABLE_KEY']
admin=os.environ['TEST_SERVICE_KEY']
def call(route,token,data=None,method=None,deny=False):
 raw=isinstance(data,bytes)
 req=http.Request(url+route, data if raw else None if data is None else json.dumps(data).encode(),{'apikey':admin if token==admin else key,'Authorization':'Bearer '+token,'Cache-Control':'no-cache, no-store','Content-Type':'audio/wav' if raw else 'application/json'},method=method)
 try:
  with http.urlopen(req,timeout=25) as res:
   b=res.read()
   assert not deny,route
   return json.loads(b) if b and 'json' in res.headers['Content-Type'] else b
 except errors.HTTPError as e:
  if deny and e.code in [400,401,403,404]:return
  raise Exception(route,e.code) from None
def rpc(name,t,**args):return call('/rest/v1/rpc/'+name,t,args)
users=[]
try:
 for i in range(3):
  creds=dict(email='studio-'+uuid.uuid4().hex+'@example.com',password=uuid.uuid4().hex+'!A1')
  signup=call('/auth/v1/admin/users',admin,dict(**creds,email_confirm=True,user_metadata={'teacher':i==0,'nickname':'테스트'+str(i)}))
  uid=signup['id']
  users.append(uid)
  t=call('/auth/v1/token?grant_type=password',key,creds)['access_token']
  call('/rest/v1/members',t,dict(id=uid,nickname='테스트'+str(i),teacher=i==0))
  if i==0:a=t
  if i==1:b=t
  if i==0: teacher_login=creds
  if i==2: pupil_login=creds
 print('login ok')
 def practice():
  post=rpc('create_recording',b,channel=users[1],heading='practice',memo='',automatic=True,ext='wav',duration=1)
  call('/storage/v1/object/vocals/'+post['path'],b,b'RIFFtest')
  rpc('post_action',b,item=post['id'],action='publish')
  return '/functions/v1/vocal-audio?id='+post['id']
 before=practice()
 call(before,a,deny=True)
 call('/rest/v1/requests',b,dict(tutor=users[0],pupil=users[1]))
 assert len(call('/rest/v1/requests',a))==1
 call('/rest/v1/rpc/accept_student',b,dict(student=users[1]),deny=True)
 call(before,a,deny=True)
 rpc('accept_student',a,student=users[1])
 call(before,a,deny=True)
 after=practice()
 call(after,a,deny=True)
 rpc('share_recording',b,item=after.split('=')[-1],target=call('/rest/v1/pairs',a)[0]['id'])
 assert call(after,a)==b'RIFFtest'
 call(after,t,deny=True)
 print('private practice, request and acceptance ok')
 room=call('/rest/v1/pairs',a)[0]['id']
 if os.environ.get("RUN_UI"):
  import subprocess
  subprocess.run(["node","tests/ui.mjs"],env={**{k:v for k,v in os.environ.items() if "TOKEN" not in k and "SERVICE" not in k},"PUPIL_EMAIL":pupil_login["email"],"PUPIL_PASSWORD":pupil_login["password"],"UI_EMAIL":teacher_login["email"],"UI_PASSWORD":teacher_login["password"]},check=True)
  call('/rest/v1/pairs?pupil=eq.'+users[2],t,method='DELETE')
 p=rpc('create_recording',b,channel=room,heading='test',memo='',automatic=False,ext='wav',duration=1)
 assert p['kind']=='recording' and not p['automatic_title']
 obj='/storage/v1/object/vocals/'+p['path']
 call(obj,b,b'RIFFtest')
 obj=obj.replace("object/","object/authenticated/")
 rpc('publish_audio',b,item=p['id'],waveform=[60]*100)
 assert not call('/rest/v1/posts?id=eq.'+p['id'],t)
 assert len(call("/rest/v1/posts?id=eq."+p["id"],b))==1
 call(obj,b,deny=True)
 stream="/functions/v1/vocal-audio?id="+p["id"]
 assert call(stream,a)==b"RIFFtest"
 call(stream,t,deny=True)
 call(obj,t,deny=True)
 call("/storage/v1/object/sign/vocals/"+p["path"],b,{"expiresIn":60},deny=True)
 answer=rpc('compose',a,channel=room,heading='',memo='feedback',reply=p['id'],ext=None,duration=None)
 assert answer['kind']=='feedback'
 rpc('mark_read',a,items=[p['id']])
 page=rpc('board_page',b,waiting=False,selected=room,page_number=0,page_size=20,directory=False)
 assert next(x for x in page['posts'] if x['id']==p['id'])['peaks']==[60]*100
 assert next(x for x in page['posts'] if x['id']==p['id'])['readers']==[users[0]]
 assert len(call('/rest/v1/posts',a))>=2
 call('/rest/v1/posts?id=eq.'+p['id'],admin,dict(expires='2020-01-01'),method='PATCH')
 assert not call('/rest/v1/posts?id=eq.'+p['id'],b)
 assert not call('/rest/v1/posts?id=eq.'+answer['id'],a)
 call(obj+'?fresh=1',b,deny=True)
 call(obj,b,deny=True)
 call(stream,b,deny=True)
 call('/rest/v1/pairs?id=eq.'+room,b,method='DELETE')
 call(after,a,deny=True)
 assert call(after,b)==b'RIFFtest'
 print('sharing, feedback, access, expiry ok')
finally:
 for uid in users:
  call('/rest/v1/pairs?or=(tutor.eq.'+uid+',pupil.eq.'+uid+')',admin,method='DELETE')
  call('/rest/v1/posts?parent=not.is.null&author=eq.'+uid,admin,method='DELETE')
 for uid in reversed(users):
  call('/rest/v1/posts?author=eq.'+uid,admin,method='DELETE')
  call('/rest/v1/invites?owner=eq.'+uid,admin,method='DELETE')
  call('/rest/v1/members?id=eq.'+uid,admin,method='DELETE')
  call('/auth/v1/admin/users/'+uid,admin,method='DELETE')
