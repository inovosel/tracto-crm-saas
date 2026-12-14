import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const day=86400000;
export function bundledProducts(){
  const source=readFileSync(new URL('./public/catalog-data.js',import.meta.url),'utf8');
  const marker='window.TRACTO_PRODUCTS=';
  const start=source.indexOf(marker);
  if(start<0)throw Error('Nedostaje katalog artikala.');
  return JSON.parse(source.slice(start+marker.length).trim().replace(/;$/,''));
}

function validCode(value){
  if(typeof value!=='string'||value.length>512||/[\u0000-\u001f\u007f]/.test(value))return '';
  return value.trim();
}

export function missingImages(base,patches,invoices=[]){
  const products=new Map();
  for(const p of base){
    products.set(p.id,p);
    for(const v of p.variants||[])if(v.id!==p.id)products.set(v.id,{...v,img:v.img||p.img,parent:p.id});
  }
  for(const p of patches){
    if(Number.isSafeInteger(p?.id)&&p.id>0)products.set(p.id,{...products.get(p.id),...p});
  }
  const codes=new Set(invoices);
  for(const p of products.values()){
    const code=validCode(p.sku);
    if(!code)continue;
    if(p.img||products.get(p.parent)?.img){
      codes.delete(code);
      for(const old of Array.isArray(p.previousSkus)?p.previousSkus:[])codes.delete(old);
      continue;
    }
    const linked=Array.isArray(p.erp)&&p.erp.find(x=>x?.name==='productCode')?.value;
    if(linked&&String(linked).trim().toUpperCase()!==code.toUpperCase())continue;
    codes.add(code);
  }
  return codes;
}

export const fileId=(sku,file)=>createHash('sha256').update(`${sku}\0${file.fileName}\0${file.contents}`).digest('hex');

export function createImageWorker({storage,base,readMedia,now=Date.now,paused}){
  let queue=[],revision,pausedUntil=0,failures=0,timer,busy=false;
  const stats={pending:0,waiting:0};
  let dirty=false;
  async function rememberInvoices(rows){
    const unique=new Set();
    for(const row of rows)for(const item of row.items||[]){
      const sku=validCode(item.sku);
      if(sku)unique.add(sku);
    }
    if(!unique.size)return;
    const changed=await storage.transaction(async db=>{
      let count=0;
      const codes=[...unique];
      for(let i=0;i<codes.length;i+=200){
        const batch=codes.slice(i,i+200);
        count+=await db.run(`INSERT INTO catalog_auto_images(sku,checked_at,retry_at,from_invoice)
          VALUES ${batch.map(()=>'(?,0,0,1)').join(',')}
          ON CONFLICT(sku) DO UPDATE SET from_invoice=1 WHERE catalog_auto_images.from_invoice=0`,...batch);
      }
      return count;
    });
    if(changed){
      dirty=true;
      schedule(1000);
    }
  }
  async function scan(){
    const row=await storage.get('SELECT revision,state FROM snapshot WHERE id=1');
    const patches=JSON.parse(JSON.parse(row.state).tracto_crm_products_v1||'[]');
    dirty=false;
    const invoices=await storage.all('SELECT sku FROM catalog_auto_images WHERE from_invoice=1 AND id IS NULL');
    const codes=missingImages(base,Array.isArray(patches)?patches:[],invoices.map(x=>x.sku));
    for(const {sku} of await storage.all("SELECT DISTINCT sku FROM catalog_media WHERE mime_type LIKE 'image/%'"))codes.delete(sku);
    for(const {sku} of await storage.all('SELECT sku FROM catalog_auto_images WHERE id IS NOT NULL'))codes.delete(sku);
    const total=codes.size;
    for(const {sku} of await storage.all('SELECT sku FROM catalog_auto_images WHERE retry_at>?',now()))codes.delete(sku);
    for(const {id} of await storage.all('SELECT id FROM catalog_media_checks WHERE checked_at>?',now()-7*day))codes.delete(id);
    queue=[...codes];
    revision=row.revision;
    stats.pending=queue.length;
    stats.waiting=total-queue.length;
  }
  async function step(){
    if(paused&&await paused()){dirty=false;return 60000}
    if(now()<pausedUntil)return pausedUntil-now();
    if(dirty||!queue.length||revision!==(await storage.get('SELECT revision FROM snapshot WHERE id=1')).revision)await scan();
    if(!queue.length)return 300000;
    const sku=queue[0];
    const result=await readMedia(sku);
    if(result.status===429)return 3000;
    const success=result.status===200;
    const image=success&&result.files.find(f=>['image/png','image/jpeg','image/webp'].includes(f.mimeType));
    const time=now();
    const saved=await storage.transaction(async db=>{
      // Never hold the write lock during an external API call.
      if((await db.get('SELECT revision FROM snapshot WHERE id=1')).revision!==revision)return false;
      if(await db.get("SELECT 1 FROM catalog_media WHERE sku=? AND mime_type LIKE 'image/%'",sku))return true;
      await db.run(`INSERT INTO catalog_auto_images(sku,id,file_name,mime_type,contents,checked_at,retry_at)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(sku) DO UPDATE SET id=excluded.id,file_name=excluded.file_name,
        mime_type=excluded.mime_type,contents=excluded.contents,checked_at=excluded.checked_at,retry_at=excluded.retry_at
        WHERE catalog_auto_images.id IS NULL`,sku,image?fileId(sku,image):null,image?.fileName??null,
        image?.mimeType??null,image?.contents??null,time,image?0:time+(success?7*day:3600000));
      return true;
    });
    if(saved){
      queue.shift();
      stats.pending=queue.length;
      if(!image)stats.waiting++;
    }
    failures=success?0:failures+1;
    if(failures>=3)pausedUntil=time+900000;
    return success?2200:30000;
  }
  function schedule(delay=5000){
    if(busy)return;
    clearTimeout(timer);
    timer=setTimeout(async()=>{
      busy=true;
      let next=60000;
      try{next=await step()}
      catch{console.warn('Pozadinski dohvat slika privremeno je zaustavljen. Slijedi ponovni pokušaj.')}
      finally{busy=false;schedule(Math.max(pausedUntil-now(),dirty?1000:next))}
    },delay);
    timer.unref();
  }
  return {step,schedule,rememberInvoices,stop:()=>clearTimeout(timer),status:()=>({...stats,paused:now()<pausedUntil}),
    manual(){dirty=true;pausedUntil=Math.max(pausedUntil,now()+45000)}};
}
