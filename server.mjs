import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync, statSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { AccountRequestError, createAccounts } from './accounts.mjs';
const dir=process.env.DATA_DIR||'./data'; mkdirSync(dir,{recursive:true,mode:0o700});
const db=new DatabaseSync(path.join(dir,'crm.sqlite')); db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT NOT NULL,expires INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS snapshot(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,state TEXT NOT NULL); INSERT OR IGNORE INTO snapshot VALUES(1,0,'{}');`);
const accounts = createAccounts(db, {
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
});
const origin=new URL(process.env.APP_URL||'http://localhost:8080').origin, secure=origin.startsWith('https:');
const digest=x=>createHash('sha256').update(x).digest('hex');
const getSession = token => token && accounts.forSession(digest(token), Date.now());
const writeMethods = new Set(['POST','PUT','PATCH','DELETE']);
const sellersPath = '/api/admin/sellers';
const cookie=(v,age)=>`tracto_session=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure?'; Secure':''}`;
const allowed=new Set('tracto_crm_products_v1 tracto_demo_leads tracto_demo_orders tracto_demo_activities tracto_demo_rules tracto_company_dashboard_v1 tracto_sales_documents_v1 tracto_general_base_checks_v1 tracto_requests tracto_tabidoo_version tracto_crm_qualification_v1 tracto_crm_campaigns_v1 tracto_crm_market_history_v1'.split(' '));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
const root=path.resolve('public'); const attempts=new Map();
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
function redirect(res,to,headers={}){res.writeHead(303,{Location:to,...headers});res.end();}
async function body(req,max){let n=0,parts=[];for await(const c of req){n+=c.length;if(n>max)throw Object.assign(Error('Prevelik zahtjev'),{status:413});parts.push(c);}return Buffer.concat(parts).toString();}
const login=`<!doctype html><html lang="hr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>TRACTO CRM</title><style>body{margin:0;font:16px system-ui;background:#eef4fa;color:#12263d;display:grid;place-items:center;min-height:100vh}main{background:white;padding:40px;border-radius:24px;width:min(360px,75vw);box-shadow:0 15px 50px #1232}h1{color:#0b4682}input,button{box-sizing:border-box;width:100%;padding:13px;margin:8px 0 18px;border:1px solid #ccd5df;border-radius:8px;font:inherit}button{background:#087bf5;color:white;border:0;font-weight:bold}</style><main><h1>TRACTO CRM</h1><p>Pristup privatnom CRM prostoru.</p><form method="post" action="/login"><label>E-mail<input name="email" type="email" required autocomplete="username"></label><label>Lozinka<input name="password" type="password" required autocomplete="current-password"></label><button>Prijavi se</button></form><small>The Cleanest Choice</small></main></html>`;
http.createServer(async(req,res)=>{res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');try{
 const u=new URL(req.url,origin), p=u.pathname, method=req.method;const token=(req.headers.cookie||'').match(/(?:^|;\s*)tracto_session=([a-f0-9]{64})(?:;|$)/)?.[1];const session=getSession(token);
 if(writeMethods.has(method)){if(req.headers.origin!==origin)return send(res,403,{error:'Nedopušten izvor zahtjeva.'});}
 if(p==='/login'&&method==='GET'){if(session)return redirect(res,'/crm.html#crm');res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(login);}
 if(p==='/login'&&method==='POST'){const ip=req.socket.remoteAddress;const now=Date.now();for(const [k,v] of attempts)if(v.until<now)attempts.delete(k);const a=attempts.get(ip)||{n:0,until:now+600000};if(a.n>=10)return send(res,429,{error:'Pokušaj ponovno za 10 minuta.'});a.n++;attempts.set(ip,a);const f=new URLSearchParams(await body(req,8192));const user=accounts.forLogin((f.get('email')||'').trim().toLowerCase());const hash=scryptSync(f.get('password')||'',user?.salt||'invalid',64);if(!user||!timingSafeEqual(hash,Buffer.from(user.hash,'hex')))return send(res,401,{error:'Pogrešan e-mail ili lozinka. Vrati se na /login.'});attempts.delete(ip);const t=randomBytes(32).toString('hex');db.prepare('DELETE FROM sessions WHERE expires<=?').run(now);db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(t),user.email,now+86400000);return redirect(res,'/crm.html#crm',{'Set-Cookie':cookie(t,86400)});}
 if(p==='/logout'){if(method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<form method="post" action="/logout"><button>Potvrdi odjavu</button></form>');}if(method==='POST'){if(token)db.prepare('DELETE FROM sessions WHERE token=?').run(digest(token));return redirect(res,'/login',{'Set-Cookie':cookie('',0)});}}
 if(!session)return p.startsWith('/api/')?send(res,401,{error:'Potrebna je prijava.'}):redirect(res,'/login');
 if(p==='/')return redirect(res,'/crm.html#crm');
 if (p === sellersPath || p.startsWith(sellersPath + '/')) {
   if (!accounts.canManageAccounts(session)) return send(res,403,{error:'Računima upravlja super administrator.'});
   const id = p === sellersPath ? '' : p.slice(sellersPath.length + 1);
   if (p !== sellersPath && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return send(res,404,{});
   if (!id && method === 'GET') return send(res,200,{sellers:accounts.listSellers()});
   if (method !== (id ? 'PATCH' : 'POST')) return send(res,405,{});
   if (req.headers['content-type']?.split(';',1)[0].trim().toLowerCase() !== 'application/json') return send(res,415,{});
   const input = JSON.parse(await body(req,8192));
   return id
     ? send(res,200,{seller:accounts.updateSeller(session,id,input)})
     : send(res,201,{seller:accounts.addSeller(session,input)});
 }
 if(p==='/api/crm/state'){const row=db.prepare('SELECT revision,state FROM snapshot WHERE id=1').get();if(method==='GET')return send(res,200,{revision:row.revision,state:JSON.parse(row.state),isAdmin:true,canManageAccounts:accounts.canManageAccounts(session),account:{name:session.name,role:session.role,salesProfileId:session.salesProfileId}});if(method!=='PUT')return send(res,405,{});if(!req.headers['content-type']?.startsWith('application/json'))return send(res,415,{});const {revision,state}=JSON.parse(await body(req,7500000));if(!getSession(token))return send(res,401,{error:'Potrebna je prijava.'});if(!Number.isSafeInteger(revision)||revision<0||!state||typeof state!=='object'||Array.isArray(state)||Object.entries(state).some(([k,v])=>!allowed.has(k)||typeof v!=='string'))return send(res,400,{error:'Neispravan zapis.'});const result=db.prepare('UPDATE snapshot SET revision=revision+1,state=? WHERE id=1 AND revision=?').run(JSON.stringify(state),revision);return result.changes?send(res,200,{revision:revision+1}):send(res,409,{error:'Novija verzija već postoji.'});}
 if(p.startsWith('/api/'))return send(res,503,{error:'Integracija nije povezana u samostalnoj testnoj verziji.'});
 if(!['GET','HEAD'].includes(method))return send(res,405,{});const file=path.resolve(root,'.'+decodeURIComponent(p));if(!file.startsWith(root+path.sep))return send(res,404,{});let st;try{st=statSync(file);}catch{return send(res,404,{});}if(!st.isFile())return send(res,404,{});res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':st.size});if(method==='HEAD')return res.end();createReadStream(file).pipe(res);
 }catch(e){if(!res.headersSent)send(res,e.status|| (e instanceof SyntaxError?400:500),{error:e instanceof AccountRequestError?e.message:'Zahtjev nije obrađen.'});else res.destroy();}}).listen(Number(process.env.PORT||8080),'0.0.0.0',()=>console.log('TRACTO CRM: '+origin));
