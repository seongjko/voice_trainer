"""Remove only a recovery test account created by the test runner."""
import json, os, re, sys, urllib.request
from uuid import UUID
uid = str(UUID(sys.argv[1]))
base = os.environ["VITE_SUPABASE_URL"]
key = os.environ["TEST_SERVICE_KEY"]
def request(path, method):
    req = urllib.request.Request(base + path, method=method,
        headers={"apikey":key, "Authorization":"Bearer "+key})
    return urllib.request.urlopen(req, timeout=20).read()
path = "/auth/v1/admin/users/" + uid
email = json.loads(request(path, "GET"))["email"]
if not re.fullmatch(r"practice-[a-f0-9-]{36}@example\.com", email):
    raise ValueError("Unexpected test account")
request("/rest/v1/members?id=eq." + uid,"DELETE")
request(path,"DELETE")
