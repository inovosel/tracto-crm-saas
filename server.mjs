import {recordSellerActivity,sellerActivity} from './seller-activity.mjs';
import {createPartnerSync} from './partner-sync.mjs';
import {partnerReview,rememberPurchases,approvePartner} from './partner-review.mjs';
import {createGateway,cachedInvoices} from './eracuni-gateway.mjs';
import { bundledProducts, createImageWorker, fileId } from './catalog-images.mjs';
import http from 'node:http';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync, statSync, createReadStream } from 'node:fs';
import path from 'node:path';
import { AccountRequestError, createAccounts } from './accounts.mjs';
import { openStorage } from './storage.mjs';
import { readBuildInfo } from './build-info.mjs';
import { invoicePartner, createERacuniStock, createERacuniInvoices, createERacuniCatalog, createERacuniCheck, createERacuniMedia, createERacuniPartners, createERacuniPriceList, isERacuniCatalogConfigured, isERacuniConfigured } from './eracuni.mjs';
import { savedOrderItemCode, savedOrderReadiness } from './eracuni-order.mjs';
import { createGoogleSso, googleCallbackPath } from './google-sso.mjs';
import { demoStatus, removeDemoData } from './demo-data.mjs';

function loadTabidooDirectory(){
  try{
    const text=readFileSync(new URL('./public/tabidoo-data.js',import.meta.url),'utf8').trim();
    const data=JSON.parse(text.replace(/^window\.TRACTO_TABIDOO\s*=\s*/,'').replace(/;$/,''));
    return {version:data.version,partners:new Map(data.partners.map(p=>[String(p.id),p.raw?.OIB]))};
  }catch{return null}
}
const invoiceDirectory=loadTabidooDirectory();
const evidenceKey=id=>digest(JSON.stringify(['partner',process.env.ERACUNI_API_USERNAME,process.env.ERACUNI_API_TOKEN,String(id)]));

const staging=process.env.CRM_ENVIRONMENT==='staging';
if(staging && Object.keys(process.env).some(k=>/^(ERACUNI_API_|GOOGLE_OAUTH_|SMTP_)/.test(k)&&process.env[k])){
  throw new Error('Staging ne dopušta vjerodajnice vanjskih integracija.');
}
const storage = await openStorage({
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
});
const accounts = createAccounts(storage);
const buildInfo = readBuildInfo(new URL('./build-info.json',import.meta.url));
const gateway=await createGateway(storage,{startPaused:process.env.ERACUNI_START_PAUSED==='true'});
let changingIntegration=false;
const checkERacuni = createERacuniCheck(process.env,gateway.transport('ProductGetByCode'));
const eracuniConfigured = isERacuniConfigured(process.env);
const readERacuniStock = createERacuniStock(process.env,gateway.transport('WarehouseGetArticleStockQuantity'));
const readERacuniCatalog = createERacuniCatalog(process.env,gateway.transport('ProductList'));
const invoices=cachedInvoices(createERacuniInvoices(process.env,gateway.transport('SalesInvoiceList')));
const readERacuniPartners = createERacuniPartners(process.env,gateway.transport('PartnerList'));
const readERacuniMedia = createERacuniMedia(process.env,gateway.transport('ProductImageList'));
const readERacuniPriceList = createERacuniPriceList(process.env,gateway.transport('ProductPriceListGet'));
const eracuniCatalogConfigured = isERacuniCatalogConfigured(process.env);
const themePalettes = new Map([
  ['forest', { primary:'#12664f', 'nav-top':'#15372e', 'nav-bottom':'#0c231d', accent:'#80d3b7', focus:'#3d806b', surface:'#edf5f1' }],
  ['indigo', { primary:'#4847a3', 'nav-top':'#2c2d51', 'nav-bottom':'#191a35', accent:'#b3b6ff', focus:'#6666b9', surface:'#f0f1fa' }],
]);
const palette = themePalettes.get(process.env.CRM_THEME?.trim());
const tractoPreview = { primary:'#087cf0', 'nav-top':'#102439', 'nav-bottom':'#0e1e2d', accent:'#0088ff', surface:'#f1f5fa' };
const themeRule = (selector, colors) =>
  selector + ' {\n' + Object.entries(colors).map(([name, value]) => `  --crm-theme-${name}: ${value};`).join('\n') + '\n}\n';
const themeCss = [
  palette ? themeRule(':root:not([data-crm-palette])', palette) : '',
  themeRule('[data-palette-preview="default"]', palette ?? tractoPreview),
  themeRule('[data-palette-preview="tracto"]', tractoPreview),
  ...Array.from(themePalettes, ([name, colors]) =>
    themeRule(`:root[data-crm-palette="${name}"], [data-palette-preview="${name}"]`, colors)),
].join('');
const publicAssets = new Set([
  '/crm-language.js', '/crm-appearance.js', '/crm-ui.css', '/assets/logos/google-sign-in.png',
  '/crm.webmanifest', '/crm-icon-192.png', '/crm-icon-512.png',
  '/assets/logos/tracto-official.svg', '/crm-sales-documents.css', '/crm-quote-print.js',
]);
const origin=new URL(process.env.APP_URL||'http://localhost:8080').origin, secure=origin.startsWith('https:');
const google = createGoogleSso(process.env, origin);
const demoEnabled = (process.env.CRM_DEMO_MODE ?? 'demo').trim() === 'demo';
const bundledCatalog = process.env.CRM_CATALOG_BASE?.trim() !== 'empty';
const imageWorker=eracuniCatalogConfigured&&process.env.ERACUNI_AUTO_IMAGES!=='false'
  ? createImageWorker({storage,base:bundledCatalog?bundledProducts():[],readMedia:readERacuniMedia,paused:gateway.reason}) : null;
imageWorker?.schedule();
const digest=x=>createHash('sha256').update(x).digest('hex');
const partnerSync=createPartnerSync(storage,{
  directory:invoiceDirectory,key:evidenceKey,configured:eracuniCatalogConfigured,
  load:(id,allowed)=>createERacuniInvoices(process.env,gateway.transport('SalesInvoiceList',false,allowed))(id)
});
const getSession = (token, db) => token && accounts.forSession(digest(token), Date.now(), db);
const writeMethods = new Set(['POST','PUT','PATCH','DELETE']);
const sellersPath = '/api/admin/sellers';
const importKeys = new Map([['catalog','tracto_crm_products_v1'],['partners','tracto_demo_leads']]);
const mediaColumns = 'id,sku,file_name AS "fileName",mime_type AS "mimeType"';
const mediaSort = 'ORDER BY imported_at,position,id';
const cookie=(v,age)=>`tracto_session=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure?'; Secure':''}`;
const allowed=new Set('tracto_crm_products_v1 tracto_demo_leads tracto_demo_orders tracto_demo_activities tracto_demo_rules tracto_company_dashboard_v1 tracto_sales_documents_v1 tracto_general_base_checks_v1 tracto_requests tracto_tabidoo_version tracto_crm_qualification_v1 tracto_crm_campaigns_v1 tracto_crm_market_history_v1'.split(' '));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
const root=path.resolve('public'); const attempts=new Map();
function allowLoginAttempt(ip) {
  const now = Date.now();
  for (const [key,attempt] of attempts) if (attempt.until < now) attempts.delete(key);
  const attempt = attempts.get(ip) ?? { n: 0, until: now + 600000 };
  if (attempt.n >= 10) return false;
  attempt.n++;
  attempts.set(ip, attempt);
  return true;
}

function passwordMatches(password, user) {
  const candidate = scryptSync(password, user?.salt || 'invalid', 64);
  const stored = user && Buffer.from(user.hash, 'hex');
  return Boolean(stored && stored.length === candidate.length && timingSafeEqual(candidate, stored));
}

async function startSession(db, user) {
  const token = randomBytes(32).toString('hex');
  const now = Date.now();
  await db.run('DELETE FROM sessions WHERE expires<=?', now);
  await db.run('INSERT INTO sessions (token,email,expires) VALUES (?,?,?)', digest(token), user.email, now + 86400000);
  await accounts.recordSession(db, user.id, 'login', now);
  return token;
}

let readinessCheck;
function databaseReady() {
  return readinessCheck ??= storage.isReady().catch(() => false).finally(() => { readinessCheck = undefined; });
}
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
function redirect(res,to,headers={}){res.writeHead(303,{Location:to,...headers});res.end();}
async function body(req,max){let n=0,parts=[];for await(const c of req){n+=c.length;if(n>max)throw Object.assign(Error('Prevelik zahtjev'),{status:413});parts.push(c);}return Buffer.concat(parts).toString();}

function activityList(state){
  try{
    const rows=JSON.parse(state.tracto_demo_activities||'[]');
    return Array.isArray(rows)?rows:[];
  }catch{return []}
}

// Legacy activities are newest first and have no IDs. Distinguish identical
// entries by counting occurrences from the oldest end of the history.
function readActivityCount(rows,seen){
  if(!seen)return 0;
  let remaining=seen.occurrences;
  for(let i=rows.length-1;i>=0;i--){
    if(digest(JSON.stringify(rows[i]))===seen.marker&&--remaining===0)return rows.length-i;
  }
  return 0;
}

async function savedCatalogProducts(db) {
  const {state} = await db.get('SELECT state FROM snapshot WHERE id=1');
  const products = JSON.parse(JSON.parse(state).tracto_crm_products_v1 || '[]');
  return Array.isArray(products) ? products : [];
}

function importedProductCode(product) {
  const erpCode = Array.isArray(product?.erp) && product.erp.find(field => field?.name === 'productCode')?.value;
  if (typeof erpCode !== 'string' || !erpCode.trim() || erpCode.length > 512 || /[\u0000-\u001f\u007f]/u.test(erpCode) ||
      typeof product?.sku !== 'string' ||
      erpCode.trim().toLocaleUpperCase('hr') !== product.sku.trim().toLocaleUpperCase('hr')) return null;
  return erpCode.trim();
}

async function importedProductSku(db,id) {
  const products = await savedCatalogProducts(db);
  return importedProductCode(products.find(entry => entry?.id === id));
}

async function pendingMediaImports() {
  const articles = new Map();
  for (const product of await savedCatalogProducts(storage)) {
    if (!Number.isSafeInteger(product?.id) || product.id < 1) continue;
    const sku = importedProductCode(product);
    if (sku && !articles.has(sku)) articles.set(sku,product.id);
  }
  const checked = new Set((await storage.all('SELECT id FROM catalog_media_checks')).map(row=>row.id));
  const products = [...articles].filter(([sku])=>!checked.has(sku)).map(([,id])=>id);
  return {total:articles.size,products};
}

async function automaticImages(db,sku){
  return db.all(`SELECT ${mediaColumns} FROM catalog_auto_images WHERE id IS NOT NULL${sku?' AND sku=?':''}`,...(sku?[sku]:[]));
}

async function importCatalogMedia(db,actor,sku,files) {
  let added = 0;
  const now = Date.now();
  for (const [position,file] of files.entries()) {
    const id = fileId(sku,file);
    added += await db.run(`INSERT INTO catalog_media(id,sku,file_name,mime_type,contents,actor_id,imported_at,position)
      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING`, id,sku,file.fileName,file.mimeType,file.contents,actor.id,now,position);
  }
  if(files.some(file=>file.mimeType.startsWith('image/'))){
    await db.run('DELETE FROM catalog_auto_images WHERE sku=?',sku);
  }
  await db.run(`INSERT INTO catalog_media_checks(id,checked_at) VALUES(?,?)
    ON CONFLICT(id) DO UPDATE SET checked_at=excluded.checked_at`,sku,now);
  const media = await db.all(`SELECT ${mediaColumns} FROM catalog_media WHERE sku=? ${mediaSort}`,sku);
  media.push(...await automaticImages(db,sku));
  return { added,media };
}
const authPage = content => `<!doctype html><html lang="hr" data-crm-lang>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>TRACTO CRM</title>
<script src="/crm-appearance.js?v=1"></script><link rel="stylesheet" href="/crm-theme.css"><script defer src="/crm-language.js?v=login-errors-1"></script>
<style>body{margin:0;font:1rem/1.5 system-ui;background:var(--crm-theme-surface,#eef4fa);color:#12263d;display:grid;place-items:center;min-height:100vh}main{box-sizing:border-box;background:white;padding:clamp(20px,7vw,40px);border-radius:24px;width:min(440px,calc(100% - 24px));box-shadow:0 15px 50px #1232}h1{color:var(--crm-theme-primary,#0b4682)}input,button,select{box-sizing:border-box;width:100%;padding:13px;margin:8px 0 18px;border:1px solid #ccd5df;border-radius:8px;font:inherit}button{background:var(--crm-theme-primary,#087bf5);color:white;border:0;font-weight:bold}.auth-secondary{display:flex;align-items:center;justify-content:center;gap:10px;padding:12px;background:white;color:#1f1f1f;border:1px solid #747775;font:500 .875rem/1.45 'Google Sans',Arial,sans-serif;cursor:pointer}.auth-back{display:block;margin-block:1rem}.login-error{margin:0 0 16px;padding:12px 14px;border:1px solid #efb4b4;border-radius:8px;background:#fff3f2;color:#912018;font-size:.95rem;line-height:1.45}</style><link rel="stylesheet" href="/crm-ui.css?v=1"></head>
<body><main data-crm-auth-page><h1>TRACTO CRM${staging?' · STAGING':''}</h1>${content}<small>The Cleanest Choice</small></main></body></html>`;
const googleSignIn = google ? `<form method="post" action="/auth/google/start">
  <button type="submit" class="auth-secondary"><img src="/assets/logos/google-sign-in.png" width="20" height="20" alt=""><span data-crm-text="Prijavi se Google računom">Prijavi se Google računom</span></button>
</form>` : '';
function loginPage(error='', email='') {
  const escapedEmail = email.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return authPage(`<p data-crm-text="Pristup privatnom CRM prostoru.">Pristup privatnom CRM prostoru.</p>
<form method="post" action="/login" id="crm-login-form">
  ${error ? `<p id="login-error" class="login-error" role="alert" data-crm-text="${error}">${error}</p>` : ''}
  <label><span data-crm-text="E-mail">E-mail</span><input name="email" type="email" required autocomplete="username" value="${escapedEmail}"></label>
  <label><span data-crm-text="Lozinka">Lozinka</span><input name="password" type="password" required autocomplete="current-password" ${error ? 'aria-describedby="login-error" autofocus' : ''}></label>
  <button data-crm-text="Prijavi se">Prijavi se</button>
</form>
${googleSignIn}
<label for="crm-language" data-crm-text="Jezik sučelja">Jezik sučelja</label>
<select id="crm-language" name="language" form="crm-login-form"><option value="hr" lang="hr">Hrvatski</option><option value="en" lang="en">English</option></select>`);
}

function loginFailure(req,res,status,message,email='',apiMessage=message) {
  if (!req.headers.accept?.includes('text/html')) return send(res,status,{error:apiMessage});
  res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'});
  res.end(loginPage(message,email));
}

const logout = authPage(`<form method="post" action="/logout"><button data-crm-text="Potvrdi odjavu">Potvrdi odjavu</button></form>`);
const googleSettingsPath = '/auth/google/settings';
const settingsLink = '<a class="auth-back" href="/crm.html#crm/settings" data-crm-text="Natrag na postavke">Natrag na postavke</a>';
const loginLink = '<a class="auth-back" href="/login" data-crm-text="Natrag na prijavu">Natrag na prijavu</a>';

function sendAuthHtml(res, status, content) {
  res.writeHead(status, {'Content-Type':'text/html; charset=utf-8'});
  res.end(authPage(content));
}

function googleSettings(res, linked, status = 200, incorrect = false) {
  // A native POST from a no-referrer document would send Origin: null.
  res.setHeader('Referrer-Policy', 'same-origin');
  const action = linked ? 'Odspoji Google račun' : 'Poveži Google račun';
  const form = `<form method="post" action="${googleSettingsPath}">
  <input type="hidden" name="action" value="${linked ? 'unlink' : 'link'}">
  ${incorrect ? '<p role="alert" data-crm-text="CRM lozinka nije ispravna.">CRM lozinka nije ispravna.</p>' : ''}
  <label><span data-crm-text="Trenutačna CRM lozinka">Trenutačna CRM lozinka</span><input name="password" type="password" required autocomplete="current-password"></label>
  <button data-crm-text="${action}">${action}</button>
</form>`;
  const content = linked
    ? `<p data-crm-text="Google račun je povezan.">Google račun je povezan.</p>
<details${incorrect ? ' open' : ''}>
  <summary data-crm-text="Odspajanje Google računa">Odspajanje Google računa</summary>
  <p data-crm-text="Odspajanje će odjaviti postojeće sesije.">Odspajanje će odjaviti postojeće sesije.</p>
  ${form}
</details>`
    : `<p data-crm-text="Za povezivanje potvrdi CRM lozinku i odaberi Google račun s istom e-mail adresom.">Za povezivanje potvrdi CRM lozinku i odaberi Google račun s istom e-mail adresom.</p>${form}`;
  sendAuthHtml(res,status,`<h2 data-crm-text="Google prijava">Google prijava</h2>${content}${settingsLink}`);
}

async function handleGoogle(req, res, url, session, sessionHash) {
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (!google) return send(res, 404, {});
  const ip = req.socket.remoteAddress;
  const fail = (link = loginLink) => sendAuthHtml(res,400,
    `<h2 data-crm-text="Google prijava nije dovršena">Google prijava nije dovršena</h2>
<p data-crm-text="Provjeri je li Google račun povezan s aktivnim CRM računom.">Provjeri je li Google račun povezan s aktivnim CRM računom.</p>${link}`);
  const redirectToGoogle = async flow => {
    const start = await google.start(flow);
    if (!start) return send(res, 429, {error:'Pokušaj ponovno za nekoliko minuta.'});
    return redirect(res, start.location, {'Set-Cookie':start.cookie});
  };

  if (url.pathname === '/auth/google/start' && req.method === 'POST') {
    if (session) return redirect(res, '/crm.html#crm');
    if (!allowLoginAttempt(ip)) return send(res, 429, {error:'Pokušaj ponovno za 10 minuta.'});
    return redirectToGoogle();
  }

  if (url.pathname === googleSettingsPath) {
    if (!session) return redirect(res, '/login');
    if (req.method === 'GET') {
      const account = await accounts.googleAccount(session.id);
      if (!account) return redirect(res, '/login');
      return googleSettings(res, Boolean(account.google_subject));
    }
    if (req.method !== 'POST') return send(res, 405, {});
    const form = new URLSearchParams(await body(req, 8192));
    const action = form.get('action');
    if (action !== 'link' && action !== 'unlink') return redirect(res, googleSettingsPath);
    if (!allowLoginAttempt(ip)) return send(res, 429, {error:'Pokušaj ponovno za 10 minuta.'});
    const outcome = await storage.transaction(async db => {
      const activeSession = await accounts.forSession(sessionHash, Date.now(), db);
      if (!activeSession || activeSession.id !== session.id) return { ended:true };
      const account = await accounts.googleAccount(session.id, db);
      if (!account) return { ended:true };
      const linked = Boolean(account.google_subject);
      if (linked !== (action === 'unlink')) return { stale:true };
      if (!passwordMatches(form.get('password') || '', account)) return { incorrect:true, linked };
      if (action === 'link') return { start:true };
      await accounts.changeGoogleLink(db, account, null);
      return { unlinked:true };
    });
    if (outcome.ended) return redirect(res, '/login');
    if (outcome.stale) return redirect(res, googleSettingsPath);
    if (outcome.incorrect) return googleSettings(res, outcome.linked, 401, true);
    attempts.delete(ip);
    if (outcome.unlinked) return redirect(res,'/login',{'Set-Cookie':cookie('',0)});
    return redirectToGoogle({sessionHash, accountId:session.id});
  }

  if (url.pathname !== googleCallbackPath || req.method !== 'GET') return send(res, 404, {});
  const flow = google.consume(req.headers.cookie, url.searchParams.get('state'));
  if (!flow) return fail();
  res.setHeader('Set-Cookie', google.clearCookie);
  if (flow.accountId ? session?.id !== flow.accountId || sessionHash !== flow.sessionHash : Boolean(session)) {
    return fail();
  }
  let identity;
  try {
    identity = await google.verify(url.search, flow);
  } catch {
    return fail(flow.accountId ? settingsLink : loginLink);
  }
  if (!identity) return fail(flow.accountId ? settingsLink : loginLink);
  if (flow.accountId) {
    const linked = await storage.transaction(async db => {
      const activeSession = await accounts.forSession(sessionHash, Date.now(), db);
      if (!activeSession || activeSession.id !== flow.accountId) return false;
      const account = await accounts.googleAccount(flow.accountId, db);
      return account?.email.toLowerCase() === identity.email &&
        accounts.changeGoogleLink(db, account, identity.subject);
    });
    if (!linked) return fail(settingsLink);
    return redirect(res, googleSettingsPath);
  }
  const signedIn = await storage.transaction(async db => {
    const account = await accounts.forGoogleLogin(identity.subject, identity.email, db);
    return account ? startSession(db, account) : null;
  });
  if (!signedIn) return sendAuthHtml(res,400,
    `<h2 data-crm-text="Google prijava nije dovršena">Google prijava nije dovršena</h2>
<p data-crm-text="Prijavi se CRM lozinkom i provjeri Google vezu u Postavkama.">Prijavi se CRM lozinkom i provjeri Google vezu u Postavkama.</p>${loginLink}`);
  attempts.delete(ip);
  return redirect(res, '/crm.html#crm', {'Set-Cookie':[google.clearCookie, cookie(signedIn,86400)]});
}
http.createServer(async(req,res)=>{res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');try{
 if(staging)res.setHeader('X-Robots-Tag','noindex, nofollow');
 const u=new URL(req.url,origin), p=u.pathname, method=req.method;const token=(req.headers.cookie||'').match(/(?:^|;\s*)tracto_session=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(p==='/healthz'){
   if(method!=='GET'&&method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return send(res,405,{});}
   const ready=await databaseReady();
   return send(res,ready?200:503,{status:ready?'ok':'unavailable'});
 }
 if(p==='/crm-theme.css'&&(method==='GET'||method==='HEAD')){
   res.writeHead(200,{'Content-Type':mime['.css'],'Content-Length':Buffer.byteLength(themeCss)});
   return res.end(method==='HEAD' ? undefined : themeCss);
 }
 if(writeMethods.has(method) && req.headers.origin!==origin){
   if(p==='/login' && method==='POST')return loginFailure(req,res,403,'Otvori prijavu na službenoj adresi CRM-a i pokušaj ponovno.','','Nedopušten izvor zahtjeva.');
   return send(res,403,{error:'Nedopušten izvor zahtjeva.'});
 }
 const session=await getSession(token);
 if (p.startsWith('/auth/google/')) {
   return await handleGoogle(req, res, u, session, token ? digest(token) : null);
 }
 if(p==='/login'&&method==='GET'){if(session)return redirect(res,'/crm.html#crm');res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(loginPage());}
 if(p==='/login'&&method==='POST'){
   const ip=req.socket.remoteAddress;
   if(!allowLoginAttempt(ip))return loginFailure(req,res,429,'Previše pokušaja prijave. Pokušaj ponovno za 10 minuta.');
   const form=new URLSearchParams(await body(req,8192));
   const email=(form.get('email')||'').trim().toLowerCase();
   const signedIn=await storage.transaction(async db=>{
     const user=await accounts.forLogin(email,db);
     return passwordMatches(form.get('password')||'',user) ? startSession(db,user) : null;
   });
   if(!signedIn)return loginFailure(req,res,401,'Pogrešan e-mail ili lozinka. Provjeri podatke i pokušaj ponovno.',
     email,form.get('language')==='en'
     ? 'Incorrect email or password. Return to /login.'
     : 'Pogrešan e-mail ili lozinka. Vrati se na /login.');
   attempts.delete(ip);
   return redirect(res,'/crm.html#crm',{'Set-Cookie':cookie(signedIn,86400)});
 }
 if(p==='/logout'){
   if(method==='GET'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(logout);}
   if(method==='POST'){
     if(token)await storage.transaction(async db=>{
       const tokenHash=digest(token),now=Date.now();
       const current=await accounts.forSession(tokenHash,now,db);
       const removed=await db.run('DELETE FROM sessions WHERE token=?',tokenHash);
       if(current&&removed)await accounts.recordSession(db,current.id,'logout',now);
     });
     return redirect(res,'/login',{'Set-Cookie':cookie('',0)});
   }
 }
 if(!session&&!publicAssets.has(p))return p.startsWith('/api/')?send(res,401,{error:'Potrebna je prijava.'}):redirect(res,'/login');
 if(p==='/')return redirect(res,'/crm.html#crm');
 if(p==='/api/admin/account-activity'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Povijest računa dostupna je super administratoru.'});
   if(method!=='GET'){res.setHeader('Allow','GET');return send(res,405,{});}
   return send(res,200,await accounts.listActivity(u.searchParams));
 }
 if(p==='/api/crm/mail-inquiries'){
   if(method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{});}
   return send(res,503,{connected:false});
 }
 if(p==='/api/crm/exports'){
   if(method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{});}
   const snapshot=await storage.transaction(async db=>{
     const actor=await getSession(token,db);
     if(!actor)return null;
     const row=await db.get('SELECT revision,state FROM snapshot WHERE id=1');
     const state=JSON.parse(row.state);
     await db.run('INSERT INTO crm_export_audit (id,actor_id,revision,occurred_at) VALUES (?,?,?,?)',
       randomUUID(),actor.id,row.revision,Date.now());
     return {format:'tracto-crm-v1',state};
   });
   if(!snapshot)return send(res,401,{error:'Potrebna je prijava.'});
   res.setHeader('Content-Disposition','attachment; filename="tracto-crm-kopija.json"');
   return send(res,200,snapshot);
 }
 if(p==='/api/crm/exports/report'){
   if(method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{});}
   if(req.headers['content-type']?.split(';',1)[0].trim().toLowerCase()!=='application/json')return send(res,415,{});
   const input=JSON.parse(await body(req,1024));
   const {kind,format,rowCount}=input??{};
   if(!input||Object.keys(input).length!==3||!['orders','quotes','catalog','partners'].includes(kind)||!['csv','xlsx'].includes(format)
      ||!Number.isSafeInteger(rowCount)||rowCount<1) return send(res,400,{error:'Neispravni podaci o izvozu.'});
   const recorded=await storage.transaction(async db=>{
     const actor=await getSession(token,db);
     if(!actor)return false;
     const {revision}=await db.get('SELECT revision FROM snapshot WHERE id=1');
     await db.run('INSERT INTO crm_export_audit (id,actor_id,revision,occurred_at,report) VALUES (?,?,?,?,?)',
       randomUUID(),actor.id,revision,Date.now(),JSON.stringify({kind,format,rowCount}));
     return true;
   });
   if(!recorded)return send(res,401,{error:'Potrebna je prijava.'});
   return res.writeHead(204).end();
 }
 if(p==='/api/admin/crm-exports'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Povijest izvoza dostupna je super administratoru.'});
   if(method!=='GET'){res.setHeader('Allow','GET');return send(res,405,{});}
   const rows=await storage.all(`SELECT users.name AS "actorName", audit.revision, audit.occurred_at AS "occurredAt", audit.report
     FROM crm_export_audit audit JOIN users ON users.id=audit.actor_id
     ORDER BY audit.occurred_at DESC,audit.id DESC LIMIT 50`);
   return send(res,200,{exports:rows.map(({actorName,occurredAt,revision,report})=>{
     const entry={actorName,occurredAt:Number(occurredAt)};
     if(!report)return {...entry,revision:Number(revision)};
     const {kind,format,rowCount}=JSON.parse(report);
     return {...entry,kind,format,rowCount};
   })});
 }
 if(p==='/api/admin/crm-imports'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Povijest uvoza dostupna je super administratoru.'});
   if(method!=='GET'){res.setHeader('Allow','GET');return send(res,405,{});}
   const rows=await storage.all(`SELECT users.name AS "actorName", audit.revision, audit.occurred_at AS "occurredAt",
     audit.kind, audit.added, audit.updated
     FROM crm_import_audit audit JOIN users ON users.id=audit.actor_id
     ORDER BY audit.occurred_at DESC,audit.id DESC LIMIT 50`);
   return send(res,200,{imports:rows.map(entry=>({...entry,revision:Number(entry.revision),occurredAt:Number(entry.occurredAt)}))});
 }
 if(p==='/api/admin/e-racuni/usage'){
   if(!accounts.canManageAccounts(session))return send(res,403,{});
   res.setHeader('Cache-Control','private, no-store');
   if(method==='GET')return send(res,200,{...await gateway.report(),cacheHits:invoices.hits()});
   if(method!=='POST')return send(res,405,{});
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(res,415,{});
   const {action}=JSON.parse(await body(req,512))??{};
   if(changingIntegration)return send(res,409,{result:'busy'});
   changingIntegration=true;
   try{
     if(action==='pause'){
       await gateway.control('manual');
       return send(res,200,{result:'paused'});
     }
     if(action!=='resume'||!await gateway.reason())return send(res,409,{result:'invalid'});
     // Ignore the five-second product cache: only a new successful probe can resume the queue.
     const probe=createERacuniCheck(process.env,gateway.transport('ProductGetByCode',true));
     const outcome=await probe();
     if(outcome.result==='verified'){await gateway.control('');imageWorker?.schedule()}
     return send(res,outcome.status,outcome);
   }finally{changingIntegration=false}
 }
 if(p==='/api/admin/e-racuni/catalog'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Potrebne su administratorske ovlasti.'});
   if(method!=='POST')return send(res,405,{});
   const {status,result,products}=await readERacuniCatalog();
   const stock=status===200 ? await readERacuniStock() : null;
   if(await gateway.reason())return send(res,503,{result:'paused'});
   return send(res,status,{result,products,stock});
 }
 if(p==='/api/admin/partners/sync'){
   if(!accounts.canManageAccounts(session))return send(res,403,{});
   res.setHeader('Cache-Control','private, no-store');
   if(method==='GET')return send(res,200,await partnerSync.status());
   if(method!=='POST')return send(res,405,{});
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(res,415,{});
   const {action,limit}=JSON.parse(await body(req,512))??{};
   if(!['start','pause','resume','skip','cancel'].includes(action)||
      (action==='start'&&![10,100,'all'].includes(limit)))return send(res,422,{});
   const ok=await partnerSync.control(action,limit);
   return send(res,ok?200:409,await partnerSync.status());
 }
 if(p==='/api/crm/partners/review'){
   res.setHeader('Cache-Control','private, no-store');
   if(method==='GET'){
     const row=await storage.get('SELECT state,revision FROM snapshot WHERE id=1');
     return send(res,200,{revision:Number(row.revision),rows:await partnerReview(storage,JSON.parse(row.state),invoiceDirectory,evidenceKey)});
   }
   if(method!=='POST')return send(res,405,{});
   if(!accounts.canManageAccounts(session))return send(res,403,{});
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(res,415,{});
   const {id,action,revision}=JSON.parse(await body(req,1024))??{};
   if(typeof id!=='string'||!id||!Number.isSafeInteger(revision)||!['check','approve'].includes(action))return send(res,422,{});
   const result=await storage.transaction(async db=>{
     const admin=await getSession(token,db);
     if(!admin||!accounts.canManageAccounts(admin))return {status:403};
     const snapshot=await db.get('SELECT state FROM snapshot WHERE id=1 AND revision=?',revision);
     if(!snapshot)return {status:409};
     const state=JSON.parse(snapshot.state);
     const review=await partnerReview(db,state,invoiceDirectory,evidenceKey);
     const matches=review.filter(r=>r.id===id);
     if(matches.length!==1)return {status:409};
     const item=matches[0];
     if(action==='check'){
       if(!item.canCheck)return {status:409};
       return {partner:String(JSON.parse(state.tracto_demo_leads).find(r=>String(r.id)===id).eracuniPartnerId)};
     }
     if(!item.suggest)return {status:409};
     const updated=approvePartner(state,id,admin.name||admin.id);
     const saved=await db.run('UPDATE snapshot SET state=?,revision=revision+1 WHERE id=1 AND revision=?',JSON.stringify(updated),revision);
     if(!saved)return {status:409};
     await recordSellerActivity(db,admin,state,updated);
     return {status:200,payload:{
       record:JSON.parse(updated.tracto_demo_leads).find(r=>String(r.id)===id),
       activity:JSON.parse(updated.tracto_demo_activities)[0]
     }};
   });
   if(result.status)return send(res,result.status,result.payload||{});
   // Only this explicit action may contact the provider. No polling or bulk loop.
   if(await gateway.reason())return send(res,503,{result:'paused'});
   const data=await invoices.read(result.partner);
   if(data.status!==200)return send(res,data.status,{result:data.result});
   await rememberPurchases(storage,evidenceKey(result.partner),data);
   return send(res,200,{});
 }
 if(p==='/api/crm/customer-invoices'){
   if(method!=='POST')return send(res,405,{});
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(res,415,{});
   const {id,refresh=false}=JSON.parse(await body(req,1024))??{};
   if(typeof refresh!=='boolean')return send(res,422,{});
   const row=await storage.get('SELECT state FROM snapshot WHERE id=1');
   const state=JSON.parse(row.state);
   const records=JSON.parse(state.tracto_demo_leads || '[]');
   const customer=records.find(r=>String(r.id)===id);
   const partner=invoicePartner(customer,records,invoiceDirectory,state.tracto_tabidoo_version);
   if(!partner)return send(res,404,{result:customer?.eracuniPartnerId?'check_link':'not_linked'});
   const {status,...data}=await invoices.read(partner,refresh);
   if(status!==200&&await gateway.reason())return send(res,503,{result:'paused'});
   if(status===200&&!data.cached)await rememberPurchases(storage,evidenceKey(partner),data)
     .catch(()=>console.warn('Sažetak kupnji nije spremljen.'));
   if(status===200&&!data.cached&&imageWorker)void imageWorker.rememberInvoices(data.invoices).catch(()=>{
     console.warn('Šifre artikala s računa nisu dodane u red za dohvat slika.');
   });
   res.setHeader('Cache-Control','private, no-store');
   return send(res,status,data);
 }
 if(p==='/api/admin/e-racuni/partners'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Potrebne su administratorske ovlasti.'});
   if(method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{});}
   const {status,result,partners}=await readERacuniPartners();
   if(await gateway.reason())return send(res,503,{result:'paused'});
   return send(res,status,{result,partners});
 }
 if(p==='/api/crm/catalog-price-list'){
   if(method!=='GET'&&method!=='POST'){res.setHeader('Allow','GET, POST');return send(res,405,{});}
   if(method==='POST'&&!accounts.canManageAccounts(session))return send(res,403,{error:'Potrebne su administratorske ovlasti.'});
   if(method==='POST'&&req.headers['content-type']?.split(';')[0].trim()!=='application/json')return send(res,415,{});
   const {id,date}=method==='GET'?{id:Number(u.searchParams.get('id'))}:JSON.parse(await body(req,1024))??{};
   if(!Number.isSafeInteger(id)||id<1)return send(res,422,{result:'invalid_code'});
   const sku=await importedProductSku(storage,id);
   if(!sku)return send(res,404,{result:'product_not_imported'});
   if(method==='GET'){
     const row=await storage.get('SELECT reference_date,items,imported_at FROM catalog_price_lists WHERE id=?',sku);
     return send(res,200,{priceList:row?{date:row.reference_date,items:JSON.parse(row.items),importedAt:Number(row.imported_at)}:null});
   }
   const {status,result,items}=await readERacuniPriceList(sku,date);
   if(status!==200||result!=='ready')return send(res,status,{result});
   const saved=await storage.transaction(async db=>{
     const actor=await getSession(token,db);
     if(!actor||!accounts.canManageAccounts(actor))return {status:403};
     if(await importedProductSku(db,id)!==sku)return {status:409};
     const importedAt=Date.now();
     await db.run(`INSERT INTO catalog_price_lists(id,reference_date,items,actor_id,imported_at) VALUES(?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET reference_date=excluded.reference_date,items=excluded.items,actor_id=excluded.actor_id,imported_at=excluded.imported_at`,
       sku,date,JSON.stringify(items),actor.id,importedAt);
     return {status:200,priceList:{date,items,importedAt}};
   });
   return send(res,saved.status,saved.priceList?{result,priceList:saved.priceList}:{result:'not_saved'});
 }
 if(p==='/api/crm/catalog-images'){
   if(method!=='GET')return send(res,405,{});
   const since=Number(u.searchParams.get('since'));
   if(!Number.isSafeInteger(since)||since<0)return send(res,400,{});
   const images=await storage.all(`SELECT ${mediaColumns},checked_at AS "checkedAt" FROM catalog_auto_images WHERE id IS NOT NULL AND checked_at>?`,since);
   return send(res,200,{status:imageWorker?.status()??null,images});
 }
 if(p==='/api/admin/e-racuni/catalog-media'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Potrebne su administratorske ovlasti.'});
   if(method==='GET')return send(res,200,await pendingMediaImports());
   if(method!=='POST'){res.setHeader('Allow','GET, POST');return send(res,405,{});}
   if(req.headers['content-type']?.split(';')[0].trim()!=='application/json')return send(res,415,{});
   const {id,batch=false}=JSON.parse(await body(req,1024))??{};
   if(!Number.isSafeInteger(id)||id<1||typeof batch!=='boolean')return send(res,422,{result:'invalid_code'});
   const sku=await importedProductSku(storage,id);
   if(!sku)return send(res,404,{result:'product_not_imported'});
   if(batch && await storage.get('SELECT 1 FROM catalog_media_checks WHERE id=?',sku)){
     return send(res,200,{result:'already_checked',added:0,skipped:0});
   }
   if(await gateway.reason())return send(res,503,{result:'paused'});
   imageWorker?.manual();
   const {status,result,files,skipped}=await readERacuniMedia(sku);
   if(status===429)res.setHeader('Retry-After','2');
   if(status!==200)return send(res,status,{result});
   const outcome=await storage.transaction(async db=>{
     const actor=await getSession(token,db);
     if(!actor||!accounts.canManageAccounts(actor))return {status:403};
     if(await importedProductSku(db,id)!==sku)return {status:409};
     return {status:200,...await importCatalogMedia(db,actor,sku,files)};
   });
   const {status:saveStatus,...saved}=outcome;
   return send(res,saveStatus,saveStatus===200?{result,sku,skipped,...saved}:{result:'not_saved'});
 }
 const mediaMatch=p.match(/^\/api\/crm\/catalog-media\/([0-9a-f]{64})$/);
 if(mediaMatch){
   if(method!=='GET'&&method!=='HEAD'){res.setHeader('Allow','GET, HEAD');return send(res,405,{});}
   const file=await storage.get('SELECT file_name,mime_type,contents FROM catalog_media WHERE id=? UNION ALL SELECT file_name,mime_type,contents FROM catalog_auto_images WHERE id=?',mediaMatch[1],mediaMatch[1]);
   if(!file)return send(res,404,{});
   const bytes=Buffer.from(file.contents,'base64');
   const disposition=file.mime_type.startsWith('image/')?'inline':'attachment';
   const name=encodeURIComponent(file.file_name).replace(/['()*]/g,char=>'%'+char.charCodeAt(0).toString(16).toUpperCase());
   res.writeHead(200,{'Content-Type':file.mime_type,'Content-Length':bytes.length,
     'Content-Disposition':`${disposition}; filename*=UTF-8''${name}`,'Content-Security-Policy':'sandbox',
     'Cross-Origin-Resource-Policy':'same-origin'});
   return res.end(method==='HEAD'?undefined:bytes);
 }
 if(p==='/api/admin/e-racuni/check'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Vezu može provjeriti super administrator.'});
   if(method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{});}
   if(await gateway.reason())return send(res,503,{result:'paused'});
   const {status,result}=await checkERacuni();
   if(await gateway.reason())return send(res,503,{result:'paused'});
   return send(res,status,{result});
 }
 const readiness=p.match(/^\/api\/e-racuni\/orders\/([A-Za-z0-9_-]{1,90})\/readiness$/);
 if(readiness){
   if(method!=='GET'){res.setHeader('Allow','GET');return send(res,405,{});}
   const row=await storage.get('SELECT state FROM snapshot WHERE id=1');
   const report=savedOrderReadiness(JSON.parse(row.state),readiness[1]);
   if(!report)return send(res,404,{error:'Spremljeni nacrt nije dostupan za provjeru.'});
   return send(res,200,report);
 }
 const itemCheck=p.match(/^\/api\/e-racuni\/orders\/([A-Za-z0-9_-]{1,90})\/items\/([1-9][0-9]{0,2})\/check$/);
 if(itemCheck){
   if(method!=='POST'){res.setHeader('Allow','POST');return send(res,405,{});}
   if(req.headers['content-type']?.split(';',1)[0].trim().toLowerCase()!=='application/json')return send(res,415,{});
   const input=JSON.parse(await body(req,4096));
   if(typeof input?.expectedCode!=='string')return send(res,400,{result:'invalid_code'});
   const row=await storage.get('SELECT state FROM snapshot WHERE id=1');
   const sku=savedOrderItemCode(JSON.parse(row.state),itemCheck[1],Number(itemCheck[2]));
   if(sku===null)return send(res,404,{result:'item_unavailable'});
   if(!sku)return send(res,422,{result:'invalid_code'});
   if(sku!==input.expectedCode.trim())return send(res,409,{result:'draft_changed'});
   if(!await getSession(token))return send(res,401,{});
   const {status,result}=await checkERacuni(sku);
   return send(res,status,{result});
 }
 if (p==='/api/admin/my-sales-profile') {
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Potrebne su administratorske ovlasti.'});
   if(method!=='PATCH')return send(res,405,{});
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(res,415,{});
   const salesProfileId=await accounts.setAdminProfile(session,JSON.parse(await body(req,1024)));
   return send(res,200,{salesProfileId});
 }
 if (p==='/api/admin/sales-profiles' || p.startsWith('/api/admin/sales-profiles/')) {
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Računima upravlja super administrator.'});
   const id=p.match(/^\/api\/admin\/sales-profiles\/([1-9][0-9]{0,8})$/)?.[1];
   if(!id && p!=='/api/admin/sales-profiles')return send(res,404,{});
   if(method==='POST' && !id){
     const profileId=await accounts.addProfile();
     return send(res,201,{profileId});
   }
   if(method==='PATCH' && id){
     if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(res,415,{});
     await accounts.setProfileActive(id,JSON.parse(await body(req,1024))?.active);
   }else if(method!=='GET'||id)return send(res,405,{});
   return send(res,200,{profiles:await accounts.salesProfiles(),adminProfileId:session.salesProfileId});
 }
 if (p === sellersPath || p.startsWith(sellersPath + '/')) {
   if (!accounts.canManageAccounts(session)) return send(res,403,{error:'Računima upravlja super administrator.'});
   const id = p === sellersPath ? '' : p.slice(sellersPath.length + 1);
   if (p !== sellersPath && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return send(res,404,{});
   if (!id && method === 'GET') return send(res,200,{sellers:await accounts.listSellers()});
   if (method !== (id ? 'PATCH' : 'POST')) return send(res,405,{});
   if (req.headers['content-type']?.split(';',1)[0].trim().toLowerCase() !== 'application/json') return send(res,415,{});
   const input = JSON.parse(await body(req,8192));
   return id
     ? send(res,200,{seller:await accounts.updateSeller(session,id,input)})
     : send(res,201,{seller:await accounts.addSeller(session,input)});
 }
 if(p==='/api/admin/demo-data'){
   if(!accounts.canManageAccounts(session))return send(res,403,{error:'Potrebne su administratorske ovlasti.'});
   if(method!=='DELETE')return send(res,405,{});
   const result=await storage.transaction(async db=>{
     const actor=await getSession(token,db);
     if(!actor || !accounts.canManageAccounts(actor))return {status:403};
     const row=await db.get('SELECT revision,state FROM snapshot WHERE id=1');
     const state=JSON.parse(row.state);
     const clean=removeDemoData(state);
     if(clean.state===state)return {status:200,removed:0};
     const changed=await db.run('UPDATE snapshot SET revision=revision+1,state=? WHERE id=1 AND revision=?',
       JSON.stringify(clean.state),row.revision);
     return changed?{status:200,removed:clean.removed}:{status:409};
   });
   return send(res,result.status,{removed:result.removed});
 }
 if(p==='/api/crm/activities/read'){
   if(method!=='POST')return send(res,405,{});
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return send(res,415,{});
   const {revision,count}=JSON.parse(await body(req,512))||{};
   if(!Number.isSafeInteger(revision)||!Number.isSafeInteger(count)||count<1)return send(res,400,{});
   const result=await storage.transaction(async db=>{
     const row=await db.get('SELECT state FROM snapshot WHERE id=1 AND revision=?',revision);
     if(!row)return 409;
     const rows=activityList(JSON.parse(row.state));
     if(rows.length!==count)return 409;
     const first=JSON.stringify(rows[0]);
     const occurrences=rows.reduce((n,item)=>n+Number(JSON.stringify(item)===first),0);
     await db.run(`INSERT INTO activity_reads(account_id,marker,occurrences) VALUES(?,?,?)
       ON CONFLICT(account_id) DO UPDATE SET marker=excluded.marker,occurrences=excluded.occurrences`,
       session.id,digest(first),occurrences);
     return 200;
   });
   return send(res,result,{});
 }
 if(p==='/api/crm/seller-activity'){
   if(method!=='GET')return send(res,405,{});
   res.setHeader('Cache-Control','private, no-store');
   return send(res,200,await sellerActivity(storage));
 }
 if(p==='/api/crm/state'){
   if(method==='GET'){
     const row=await storage.get('SELECT revision,state FROM snapshot WHERE id=1');
     const canManageAccounts=accounts.canManageAccounts(session);
     const state=JSON.parse(row.state);
     const catalogMedia=await storage.all(`SELECT ${mediaColumns} FROM catalog_media ${mediaSort}`);
     catalogMedia.push(...await automaticImages(storage));
     const seen=await storage.get('SELECT marker,occurrences FROM activity_reads WHERE account_id=?',session.id);
     const readActivities=readActivityCount(activityList(state),seen);
     return send(res,200,{readActivities,autoImages:Boolean(imageWorker),revision:Number(row.revision),state,isAdmin:true,...(staging?{staging:true}:{}),buildInfo,demo:demoStatus(state,demoEnabled),bundledCatalog,catalogMedia,
       canManageAccounts,...(google?{googleSsoConfigured:true,googleSsoLinked:Boolean(session.googleLinked)}:{}),...(canManageAccounts?{eracuniCheckConfigured:eracuniConfigured,eracuniCatalogConfigured}:{}),
       sellerNames:await accounts.listSellerNames(),salesProfiles:await accounts.salesProfiles(),
       cartScope:digest('crm-cart:'+session.id),
       account:{name:session.name,role:session.role,salesProfileId:session.salesProfileId}});
   }
   if(method!=='PUT')return send(res,405,{});
   if(!req.headers['content-type']?.startsWith('application/json'))return send(res,415,{});
   const {revision,state,imports=[]}=JSON.parse(await body(req,7500000))??{};
   if(!Number.isSafeInteger(revision)||revision<0||!state||typeof state!=='object'||Array.isArray(state)||
      Object.entries(state).some(([key,value])=>!allowed.has(key)||typeof value!=='string')||
      !Array.isArray(imports)||imports.length>10||imports.some(entry=>!entry||typeof entry!=='object'||
        Object.keys(entry).length!==3||!importKeys.has(entry.kind)||
        ![entry.added,entry.updated].every(count=>Number.isSafeInteger(count)&&count>=0)||
        entry.added+entry.updated<1||entry.added+entry.updated>10000))return send(res,400,{error:'Neispravan zapis.'});
   const saved=await storage.transaction(async db=>{
     const actor=await getSession(token,db);
     if(!actor)return 401;
     let previous;
     if(imports.length||actor.salesProfileId){
       const row=await db.get('SELECT state FROM snapshot WHERE id=1 AND revision=?',revision);
       if(!row)return 409;
       previous=JSON.parse(row.state);
     }
     if(imports.length){
       const keys=new Set(imports.map(entry=>importKeys.get(entry.kind)));
       if([...keys].some(key=>state[key]===previous[key]||!state[key]))return 400;
       try {
         if([...keys].some(key=>!Array.isArray(JSON.parse(state[key]))))return 400;
       } catch {
         return 400;
       }
     }
     const changes=await db.run('UPDATE snapshot SET revision=revision+1,state=? WHERE id=1 AND revision=?',JSON.stringify(state),revision);
     if(!changes)return 409;
     const occurredAt=Date.now();
     if(!imports.length&&revision>0)await recordSellerActivity(db,actor,previous,state,occurredAt);
     for(const {kind,added,updated} of imports){
       await db.run('INSERT INTO crm_import_audit (id,actor_id,revision,occurred_at,kind,added,updated) VALUES (?,?,?,?,?,?,?)',
         randomUUID(),actor.id,revision+1,occurredAt,kind,added,updated);
     }
     return 200;
   });
   if(saved===401)return send(res,401,{error:'Potrebna je prijava.'});
   if(saved===400)return send(res,400,{error:'Neispravan zapis.'});
   if(saved===200&&imports.some(entry=>entry.kind==='catalog'))imageWorker?.schedule();
   return saved===200?send(res,200,{revision:revision+1}):send(res,409,{error:'Novija verzija već postoji.'});
 }
 if(p.startsWith('/api/'))return send(res,503,{error:'Integracija nije povezana u samostalnoj testnoj verziji.'});
 if(!['GET','HEAD'].includes(method))return send(res,405,{});const file=path.resolve(root,'.'+decodeURIComponent(p));if(!file.startsWith(root+path.sep))return send(res,404,{});let st;try{st=statSync(file);}catch{return send(res,404,{});}if(!st.isFile())return send(res,404,{});res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':st.size});if(method==='HEAD')return res.end();createReadStream(file).pipe(res);
 }catch(e){
   if(!res.headersSent && req.url==='/login' && req.method==='POST' && req.headers.accept?.includes('text/html')){
     return loginFailure(req,res,e.status||500,e.status===413?'Podaci za prijavu su predugi.':'Prijava trenutačno nije dostupna. Pokušaj ponovno.');
   }
   if(!res.headersSent)send(res,e.status|| (e instanceof SyntaxError?400:500),{error:e instanceof AccountRequestError?e.message:'Zahtjev nije obrađen.'});else res.destroy();}}).listen(Number(process.env.PORT||8080),'0.0.0.0',()=>console.log('TRACTO CRM: '+origin));
