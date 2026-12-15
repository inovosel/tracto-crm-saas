/* A local index of CRM records. External invoice checks require a separate admin action. */
(()=>{
  const tr=(hr,en)=>TractoCrmLanguage.current()==='en'?en:hr;
  const route='#crm/partners', endpoint='/api/crm/partners/review';
  const date=d=>d?d.split('-').reverse().join('.')+'.':'';
  const norm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replaceAll('đ','d');
  const customer=()=>tr('Kupac','Customer');
  const all=()=>tr('Svi partneri','All partners');
  const proposal=()=>tr('Prijedlozi za kupce','Suggested customers');
  const review=()=>tr('Za provjeru','Needs review');
  const stages=()=>({contact:tr('Kontakt','Contact'),lead:tr('Potencijalni kupac','Lead'),customer:customer()});
  const filter={query:'',source:'',stage:'',owner:'',region:'',purchase:'',link:'',group:null};
  const pageSize=25;
  let page=0, busy=false;
  const labelOwner=id=>id?crmSellerName(id)||String(id):tr('Nedodijeljeno','Unassigned');
  const options=items=>Object.entries(items).map(([v,label])=>`<option value="${esc(v)}">${esc(label)}</option>`).join('');
  const select=(key,label,items)=>`<label class="field">${label}<select name="${key}"><option value="">${tr('Sve','All')}</option>${options(items)}</select></label>`;
  function mount(){
    closeOverlay();
    const owners=new Set(),regions=new Set();
    const originalTax=new Map((window.TRACTO_TABIDOO?.partners||[]).map(p=>[String(p.id),String(p.raw?.OIB||'').trim()]));
    const index=leads.map(r=>{
      const owner=String(r.sellerId||''),region=TractoRegions.territory(r)||'';
      if(owner)owners.add(owner);
      if(region)regions.add(region);
      const tabTax=r.tabidooId?originalTax.get(String(r.tabidooId)):'';
      return {r,tabTax,id:String(r.id),stage:crmStage(r),owner:owner||'-',region:region||'-',
        query:norm([r.name,r.oib,tabTax,r.region,r.email,r.id,r.eracuniPartnerId].join(' '))};
    });
    const byId=new Map(index.map(x=>[x.id,x]));
    const linked=x=>Boolean(String(x.r.eracuniPartnerId??'').trim());
    if(filter.group===null)filter.group=index.some(linked)?'primary':'';
    const unmapped=tr('Nije određeno','Unknown');
    const regionNames=Object.fromEntries([...regions].map(k=>[k,TractoRegions.entries.find(x=>x.id===k)?.name||k]));
    const header=`<div class="crmheading"><div><h1>${all()}</h1><p>${tr('Pregled CRM zapisa i prethodnih kupnji','CRM records and previous purchases')}</p></div>
      <a class="btn soft small" href="#crm/clients">${tr('Kupci','Customers')} →</a></div>`;
    $('#app').innerHTML=crmShell(header+`<section class="pr-index">
      <div class="pr-tabs"></div>
      <p class="note pr-mode"></p>
      <div class="card pr-controls">
        <label class="field">${tr('Pretraži partnere','Search partners')}<input type="search" name="query" placeholder="${tr('Naziv, OIB, grad ili ID','Name, tax ID, city or ID')}"></label>
        <button class="btn soft small pr-toggle" type="button" aria-expanded="false">${tr('Filtri','Filters')}</button>
        ${select('source',tr('Izvor','Source'),{erp:'e-računi',tab:'Tabidoo',both:tr('Oba izvora','Both sources'),crm:tr('Samo CRM','CRM only')})}
        ${select('stage',tr('Status','Stage'),stages())}
        ${select('purchase',tr('Kupnje','Purchases'),{yes:tr('Potvrđena kupnja','Purchase found'),invoice:tr('Izdani račun','Issued invoice'),order:tr('CRM narudžba','CRM order'),none:tr('Bez dokaza o kupnji','No purchase found'),unknown:tr('Bez provjere računa','Invoices not checked')})}
        ${select('link',tr('Veza s e-računima','ERP link'),{linked:tr('S ERP ID-em','With ERP ID'),missing:tr('Bez ERP ID-a','No ERP ID'),conflict:tr('Upitna veza','Check link'),duplicate:tr('Mogući duplikat','Possible duplicate')})}
        ${select('owner',tr('Prodavatelj','Seller'),{'-':labelOwner(''),...Object.fromEntries([...owners].map(id=>[id,labelOwner(id)]))})}
        ${select('region',tr('Regija','Region'),{'-':unmapped,...regionNames})}
        <button type="button" class="btn soft small" data-reset>${tr('Očisti filtre','Clear filters')}</button>
      </div>
      <p class="note" role="status" data-info></p><div data-rows></div>
      <p class="note">${tr('Broje se CRM zapisi. Jedan partner može imati više zapisa. Prijedlozi se temelje na narudžbama s ID-em kupca i već provjerenim izdanim računima.','Counts refer to CRM records. One partner can have multiple records. Suggestions use orders with a customer ID and previously checked issued invoices.')}</p>
    </section>`);
    document.title='TRACTO CRM — '+all();
    const root=document.querySelector('.pr-index');
    const info=root.querySelector('[data-info]'),out=root.querySelector('[data-rows]');
    const controls=root.querySelector('.pr-controls'),toggle=controls.querySelector('.pr-toggle');
    toggle.onclick=()=>toggle.setAttribute('aria-expanded',String(controls.classList.toggle('pr-expanded')));
    let revision,ready=false,serial=0;
    const stale=()=>tr('Podaci su promijenjeni. Osvježi stranicu prije nastavka.','Data has changed. Reload before continuing.');
    function draw(){
      const active=Object.entries(filter).filter(([k,v])=>v&&!['query','group'].includes(k)).length;
      toggle.textContent=tr('Filtri','Filters')+(active?' ('+active+')':'');
      const primary=x=>linked(x)&&!x.representedBy;
      const outside=x=>!linked(x);
      const groups=[['primary',tr('Imenik e-računa','ERP directory'),index.filter(primary).length],
        ['outside',tr('Bez ERP veze','Not linked'),index.filter(outside).length],
        ['suggest',proposal(),index.filter(x=>x.suggest).length],
        ['review',review(),index.filter(x=>x.conflict||x.duplicate).length],['',all(),index.length]];
      const grouped=filter.group==='primary',other=filter.group==='outside';
      root.querySelector('.pr-mode').textContent=grouped&&ready?
        tr('Potvrđeni parovi','Verified pairs')+' · '+index.filter(x=>x.erpSource).length+' — '+
        tr('Svaki se par prikazuje jednom. Naziv iz e-računa otvara postojeću CRM karticu.',
           'Verified pairs appear once. The ERP name opens the existing CRM record.'):
        other?tr('Ovi zapisi nemaju ERP vezu. Prije prijenosa provjeri naziv i porezni broj u izvornom popisu.',
                 'These records have no ERP link. Verify the name and tax ID in the source list first.'):'';
      const inGroup=x=>!filter.group||({primary:primary(x),outside:outside(x),suggest:x.suggest,review:x.conflict||x.duplicate})[filter.group];
      root.querySelector('.pr-tabs').innerHTML=groups.map(([k,label,n])=>`<button type="button" data-group="${k}" aria-pressed="${filter.group===k}">${label} <b>${ready||!k||k==='outside'?n:'—'}</b></button>`).join('');
      const q=norm(filter.query.trim());
      const rows=index.filter(x=>{
        const {r,orderDate,count,checkedAt}=x;
        const source=grouped?byId.get(x.erpSource):undefined;
        return inGroup(x)&&(!q||x.query.includes(q)||source?.query.includes(q)) && ['owner','region','stage'].every(k=>!filter[k]||filter[k]===x[k]) &&
          (!filter.source||({erp:r.eracuniPartnerId,tab:r.tabidooId,both:r.eracuniPartnerId&&r.tabidooId,crm:!r.eracuniPartnerId&&!r.tabidooId})[filter.source]) &&
          (!filter.link||({linked:r.eracuniPartnerId,missing:!r.eracuniPartnerId,conflict:x.conflict,duplicate:x.duplicate})[filter.link]) &&
          (!filter.purchase||ready&&({yes:orderDate||count,order:orderDate,invoice:count,none:checkedAt&&!orderDate&&!count,unknown:!checkedAt})[filter.purchase]);
      });
      const pages=Math.max(1,Math.ceil(rows.length/pageSize));
      page=Math.min(page,pages-1);
      const start=page*pageSize;
      info.textContent=(ready?'':tr('Učitavam sažetke… ','Loading summaries… '))+tr('Prikazano','Showing')+' '+(rows.length?start+1:0)+'–'+Math.min(start+pageSize,rows.length)+' / '+rows.length;
      const nav=`<div class="pr-pages"><button class="btn soft small" data-page="-1" ${page?'':'disabled'}>${tr('Prethodna','Previous')}</button>
        <span>${page+1} / ${pages}</span><button class="btn soft small" data-page="1" ${page+1<pages?'':'disabled'}>${tr('Sljedeća','Next')}</button></div>`;
      out.innerHTML=rows.length?`<div class="card pr-list">${rows.slice(start,start+pageSize).map(x=>{
        const {r,id,stage,owner,count,invoiceDate,orderDate,checkedAt}=x;
        const primarySource=grouped?byId.get(x.erpSource):undefined;
        const name=esc(primarySource?.r.name||r.name||id);
        const link=stage==='contact'?`<button class="pr-name" data-contact>${name}</button>`:`<a class="pr-name" href="#crm/partner/${encodeURIComponent(id)}">${name}</a>`;
        const tax=primarySource?.r.oib||r.oib;
        const taxLabel=tax?'OIB / PIB / VAT '+tax:x.tabTax?'OIB / PIB / VAT (Tabidoo) '+x.tabTax:'';
        const details=[primarySource?.r.region||r.region,taxLabel,'#'+id].filter(Boolean).join(' · ');
        const sources=[r.tabidooId&&'Tabidoo',r.eracuniPartnerId&&'e-računi'].filter(Boolean).join(' + ')||'CRM';
        const evidence=[orderDate&&tr('Narudžba ','Order ')+date(orderDate),count&&tr('Računi','Invoices')+' ('+count+') · '+date(invoiceDate)].filter(Boolean);
        const warning=x.conflict?tr('Provjeri ERP vezu','Verify ERP link'):x.duplicate?tr('Mogući duplikat','Possible duplicate'):'';
        const missing=!String(r.eracuniPartnerId??'').trim();
        const blocked=x.representedBy?tr('Povezano s CRM karticom #','Linked to CRM record #')+esc(x.representedBy):missing?tr('Nedostaje veza s e-računima.','Missing e-računi link.'):
          warning?tr('Prvo provjeri podudaranje zapisa.','Verify the match first.'):'';
        const actions=window.crmCanManageAccounts&&ready?[
          x.suggest?`<button class="btn blue small" data-op="approve">${tr('Potvrdi kupca','Confirm customer')}</button>`:'',
          x.canCheck?`<button class="btn soft small" data-op="check">${tr('Provjeri račune','Check invoices')}</button>`:'',
          missing?`<a class="btn soft small" href="#crm/import">${tr('Uvoz partnera','Import partners')}</a>`:''
        ].join(''):'';
        return `<article data-record="${esc(id)}">
          <div>${link}<small>${esc(details)}</small><small>${sources}</small></div>
          <div>${stages()[stage]}<small>${esc(labelOwner(owner==='-'?'':owner))}</small></div>
          <div>${warning?`<strong class="pr-warning">${warning}</strong>`:''}
          ${x.related?.length&&(warning||x.erpSource||x.representedBy)?`<small>${tr('Povezani ID','Related IDs')} ${x.related.map(i=>'#'+esc(i)).join(', ')}</small><button class="btn soft small" data-compare>${tr('Usporedi','Compare')}</button>`:''}
          ${blocked?`<small>${blocked}</small>`:''}
          ${evidence.map(v=>`<span>${esc(v)}</span>`).join('')||(!blocked?(checkedAt?tr('Nema pozitivnih računa','No positive invoices'):tr('Bez provjere računa','Invoices not checked')):'')}
          ${checkedAt?`<small>${tr('Provjera','Checked')} · ${new Date(checkedAt).toLocaleDateString(tr('hr-HR','en-IE'))}</small>`:''}</div>
          <div class="pr-actions">${actions}</div>
        </article>`;
      }).join('')}</div>${pages>1?nav:''}`:`<p>${tr('Nema zapisa za odabrane filtre.','No matching records.')}</p>`;
    }
    async function load(){
      const attempt=++serial;
      try{
        if(!await crmStore.flush())throw Error();
        const res=await fetch(endpoint,{cache:'no-store'});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(!root.isConnected||serial!==attempt)return;
        if(data.revision!==crmStore.currentRevision()){
          ready=false;draw();info.textContent=stale();return;
        }
        revision=data.revision;
        const facts=new Map(data.rows.map(row=>[row.id,row]));
        for(const x of index){
          delete x.erpSource;delete x.representedBy;
          Object.assign(x,facts.get(x.id));
        }
        ready=true;
        draw();
      }catch{ready=false;draw();info.textContent=tr('Sažeci kupnji nisu dostupni. Osvježi stranicu.','Purchase summaries unavailable. Reload the page.')}
    }
    for(const input of root.querySelectorAll('[name]')){
      if(input.tagName==='SELECT'&&![...input.options].some(o=>o.value===filter[input.name]))filter[input.name]='';
      input.value=filter[input.name];
      input.addEventListener('input',()=>{filter[input.name]=input.value;page=0;draw()});
    }
    root.addEventListener('click',async e=>{
      const button=e.target.closest('button');
      if(!button)return;
      const data=button.dataset;
      if('reset' in data){
        for(const input of root.querySelectorAll('[name]'))input.value=filter[input.name]='';
        page=0;draw();return;
      }
      if('group' in data){
        filter.group=data.group;page=0;draw();
        root.querySelector('.pr-tabs [aria-pressed=true]').focus({preventScroll:true});return;
      }
      if(data.page){page+=Number(data.page);draw();root.querySelector('.pr-name')?.focus();return}
      const x=index.find(row=>row.id===button.closest('[data-record]')?.dataset.record);
      if(!x)return;
      if('compare' in data){
        const body=[x,...index.filter(y=>x.related.includes(y.id))].map(({r,id,stage,owner})=>`
          <section class="pr-compare"><h3>${esc(r.name)} · #${esc(id)}</h3>
            <p>${stages()[stage]} · ${esc(labelOwner(owner==='-'?'':owner))}</p>
            <p>OIB / PIB / VAT · ${esc(r.oib||originalTax.get(String(r.tabidooId))||'—')}<br>Tabidoo · ${esc(r.tabidooId||'—')}<br>e-računi · ${esc(r.eracuniPartnerId||'—')}</p>
            <p>${esc(r.businessAddress||r.region||'—')}<br>${esc(r.email||'—')}</p>
          </section>`).join('');
        return openOverlay(tr('Usporedba zapisa','Compare records'),body);
      }
      if('contact' in data)return detail(x.r.id);
      if(!data.op||busy||!ready)return;
      if(revision!==crmStore.currentRevision())return toast(stale(),'error');
      const approve=data.op==='approve';
      const question=approve?tr('Promijeniti status ovog zapisa u Kupac?','Change this record to Customer?'):
        tr('Provjeriti izdane račune za ovog partnera putem e-računa?','Check issued invoices for this partner via e-računi?');
      if(!confirm(x.r.name+' (#'+x.id+')\n'+question))return;
      busy=true;button.disabled=true;
      button.textContent=tr('Obrađujem…','Working…');
      try{
        const result=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({id:x.id,action:data.op,revision})});
        if(!result.ok){
          const reason=(await result.json()).result;
          toast(result.status===409?stale():reason==='paused'?tr('Integracija je zaustavljena.','Integration paused.'):
            tr('Provjera ili spremanje nije uspjelo.','Check or save failed.'),'error');
          draw();return;
        }
        if(approve){
          const saved=await result.json();
          if(!crmStore.acceptPartner(revision,saved))return toast(stale(),'error');
          Object.assign(x.r,saved.record);
          activities.unshift(saved.activity);
          x.stage='customer';
          if(root.isConnected)await load();
          else if(location.hash===route)crmRequestRender();
          toast(tr('Status kupca je potvrđen.','Customer confirmed.'));
          return;
        }
        if(root.isConnected){await load();toast(tr('Provjera završena.','Check complete.'))}
      }catch{draw();toast(tr('Provjeri vezu i osvježi podatke.','Check connection and reload.'),'error')}
      finally{busy=false;button.disabled=false}
    });
    draw();load();
    if(window.crmCanManageAccounts)window.mountPartnerSync(root,load);
  }
  const previous=render;
  render=function(){
    if(location.hash!==route)return previous();
    mount();
  };
})();
