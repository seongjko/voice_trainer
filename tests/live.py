"""Explicit opt-in smoke test on an initialized project. No existing users are modified."""
import os,json,uuid,urllib.request as http,urllib.error as errors
url=os.environ['VITE_SUPABASE_URL']
key=os.environ['VITE_SUPABASE_PUBLISHABLE_KEY']
admin=os.environ['TEST_SERVICE_KEY']
def call(route,token,data=None,method=None,deny=False):
 raw=isinstance(data,bytes)
 req=http.Request(url+route, data if raw else None if data is None else json.dumps(data).encode(),{'apikey':admin if token==admin else key,'Authorization':'Bearer '+token,'Cache-Control':'no-cache, no-store','Content-Type':'audio/wav' if raw else 'application/json'},method=method)
 try:
  with http.urlopen(req) as res:
   b=res.read()
   assert not deny,route
   return json.loads(b) if b and 'json' in res.headers['Content-Type'] else b
 except errors.HTTPError as e:
  if deny and e.code in [400,401,403,404]:return
  raise Exception(route,e.code,e.read()[:180]) from None
def rpc(name,t,**args):return call('/rest/v1/rpc/'+name,t,args)
users=[]
try:
 for i in range(3):
  creds=dict(email='studio-'+uuid.uuid4().hex+'@example.com',password=uuid.uuid4().hex+'!A1')
  signup=call('/auth/v1/admin/generate_link',admin,dict(**creds,type='signup',data={'teacher':i==0,'nickname':'테스트'+str(i)}))
  uid=signup['id']
  users.append(uid)
  call('/auth/v1/verify',key,dict(type='signup',token_hash=signup['hashed_token']))
  t=call('/auth/v1/token?grant_type=password',key,creds)['access_token']
  call('/rest/v1/members',t,dict(id=uid,nickname='테스트'+str(i),teacher=i==0))
  if i==0:a=t
  if i==1:b=t
  if i==0: teacher_login=creds
 print('login ok')
 rpc('connect_peer',b,token=rpc('issue',a))
 room=call('/rest/v1/pairs',a)[0]['id']
 if os.environ.get("RUN_UI"):
  import subprocess
  subprocess.run(["node","tests/ui.mjs"],env={**{k:v for k,v in os.environ.items() if "TOKEN" not in k and "SERVICE" not in k},"UI_EMAIL":teacher_login["email"],"UI_PASSWORD":teacher_login["password"]},check=True)
 p=rpc('compose',a,channel=room,heading='test',memo='',reply=None,ext='wav',duration=1)
 obj='/storage/v1/object/vocals/'+p['path']
 call(obj,a,b'RIFFtest')
 obj=obj.replace("object/","object/authenticated/")
 rpc('post_action',a,item=p['id'],action='publish')
 assert not call('/rest/v1/posts',t)
 assert len(call("/rest/v1/posts?id=eq."+p["id"],b))==1
 call(obj,b,deny=True)
 stream="/functions/v1/vocal-audio?id="+p["id"]
 assert call(stream,b)==b"RIFFtest"
 call(stream,t,deny=True)
 call(obj,t,deny=True)
 call("/storage/v1/object/sign/vocals/"+p["path"],b,{"expiresIn":60},deny=True)
 rpc('compose',b,channel=room,heading='',memo='feedback',reply=p['id'],ext=None,duration=None)
 assert len(call('/rest/v1/posts',a))>=2
 call('/rest/v1/posts?id=eq.'+p['id'],admin,dict(expires='2020-01-01'),method='PATCH')
 assert not call('/rest/v1/posts?id=eq.'+p['id'],b)
 call(obj+'?fresh=1',b,deny=True)
 call(obj,b,deny=True)
 call(stream,b,deny=True)
 print('sharing, feedback, access, expiry ok')
finally:
 for uid in users:
  call('/rest/v1/pairs?or=(tutor.eq.'+uid+',pupil.eq.'+uid+')',admin,method='DELETE')
 for uid in reversed(users):
  call('/rest/v1/posts?author=eq.'+uid,admin,method='DELETE')
  call('/rest/v1/invites?owner=eq.'+uid,admin,method='DELETE')
  call('/rest/v1/members?id=eq.'+uid,admin,method='DELETE')
  call('/auth/v1/admin/users/'+uid,admin,method='DELETE')
