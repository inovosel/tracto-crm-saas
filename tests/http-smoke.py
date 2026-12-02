import json, sys, urllib.request as u, urllib.parse as p, urllib.error
base, mode = sys.argv[1:]
email='audit@example.test'
password='tracto-audit-temp-2026'
count=0
class NoRedirect(u.HTTPRedirectHandler):
 def redirect_request(self,*args): return None
opener=u.build_opener(NoRedirect())
def test(label,path,status,method='GET',body=None,headers=None,check=lambda h,b:True):
 global count
 req=u.Request(base+path, data=body, method=method, headers=headers or {})
 try: ans=opener.open(req,timeout=10)
 except urllib.error.HTTPError as e: ans=e
 with ans:
  got=ans.read(); assert (ans.code==status and check(ans.headers,got)), (label,ans.code,got[:130]); count+=1; print('PASS',label,flush=True); return ans.headers,got
origin={'Origin':base}
login=p.urlencode({'email':email,'password':password}).encode()
if mode=='full':
 test('readiness without login','/healthz',200,check=lambda h,b:json.loads(b)=={'status':'ok'})
 test('login form','/login',200,check=lambda h,b:b'password' in b)
 test('private CRM redirect','/crm.html',303,check=lambda h,b:h['Location']=='/login')
 test('private static module','/cloud-crm.js',303)
 test('private API','/api/crm/state',401)
 test('login origin required','/login',403,'POST',login)
 test('bad credentials','/login',401,'POST',b'email=audit%40example.test&password=incorrect',origin)
h,_=test('valid credentials','/login',303,'POST',login,origin,lambda h,b:h['Location']=='/crm.html#crm' and 'HttpOnly' in h['Set-Cookie'] and 'SameSite=Lax' in h['Set-Cookie'])
auth={'Cookie':h['Set-Cookie'].split(';',1)[0]}
auth_write={**auth,**origin,'Content-Type':'application/json'}
state='/api/crm/state'
if mode=='restart':
 test('Docker persisted data after container restart',state,200,headers=auth,check=lambda h,b:json.loads(b)['state'].get('tracto_demo_activities')=='[]')
 print('TOTAL',count); sys.exit(0)
test('authenticated app', '/crm.html',200,headers=auth,check=lambda h,b:b'TRACTO CRM' in b)
test('module caching disabled','/cloud-crm.js',200,headers=auth,check=lambda h,b:h['Cache-Control']=='private, no-store')
test('public manifest HEAD','/crm.webmanifest',200,'HEAD',check=lambda h,b:not b and h.get('Content-Length'))
test('public manifest JSON','/crm.webmanifest',200,check=lambda h,b:json.loads(b)['name']=='TRACTO CRM')
test('public quote logo','/assets/logos/tracto-official.svg',200,
     check=lambda h,b:h.get('Content-Type')=='image/svg+xml' and b'<svg' in b)
test('public quote stylesheet','/crm-sales-documents.css?v=quote-print-1',200,
     check=lambda h,b:h.get('Content-Type','').startswith('text/css') and b'.quote-print-header' in b)
test('public quote print control','/crm-quote-print.js?v=1',200,
     check=lambda h,b:h.get('Content-Type','').startswith('text/javascript') and b'window.print()' in b)
test('missing asset','/absent.txt',404,headers=auth)
_, b=test('read snapshot',state,200,headers=auth,check=lambda h,b:json.loads(b)['isAdmin'] is True)
rev=json.loads(b)['revision']
updated={**json.loads(b)['state'],'tracto_demo_activities':'[]'}
payload=json.dumps({'revision':rev,'state':updated}).encode()
test('write origin required',state,403,'PUT',payload,{**auth,'Content-Type':'application/json'})
test('write content type',state,415,'PUT',payload,{**auth,**origin})
test('invalid JSON',state,400,'PUT',b'{',auth_write)
test('invalid snapshot value type',state,400,'PUT',json.dumps({'revision':rev,'state':{'tracto_demo_leads':[]}}).encode(),auth_write)
test('valid snapshot write',state,200,'PUT',payload,auth_write,lambda h,b:json.loads(b)['revision']==rev+1)
test('stale revision rejected',state,409,'PUT',payload,auth_write)
test('saved state persisted',state,200,headers=auth,check=lambda h,b:json.loads(b)['state']==updated)
for name,path,method in [('e-Računi status','/api/e-racuni/status','GET'),('e-Računi order','/api/e-racuni/order','POST')]:
 test(name+' unavailable',path,503,method,body=b'{}' if method=='POST' else None,headers=auth_write)
test('Gmail inquiry requires a session','/api/crm/mail-inquiries',401,'POST',b'{}',origin)
test('Gmail inquiry reports disconnected','/api/crm/mail-inquiries',503,'POST',b'{}',auth_write,
     check=lambda h,b:json.loads(b)=={'connected':False})
test('logout confirmation','/logout',200,headers=auth)
test('logout invalidates session','/logout',303,'POST',b'',auth_write,lambda h,b:'Max-Age=0' in h['Set-Cookie'])
test('revoked session rejected',state,401,headers=auth)
print('TOTAL',count)
