(() => {
  const t=(hr,en)=>crmCatalogEnglish()?en:hr;
  const locale=crmCatalogEnglish()?'en-IE':'hr-HR';
  const collator=new Intl.Collator(locale,{numeric:true,sensitivity:'base'});
  const euros=new Intl.NumberFormat(locale,{style:'currency',currency:'EUR',maximumFractionDigits:5});
  const quantities=new Intl.NumberFormat(locale,{maximumFractionDigits:5});
  const erp=(p,key)=>p.erp?.find(f=>f.name===key)?.value;
  let programs=new Map();
  const program=p=>crmCatalogText(programs.get(p.cat)||p.cat||'');
  const columns=[
    ['name','Proizvod','Product',p=>p.name],
    ['sku','Šifra','SKU',p=>p.sku],
    ['brand','Brend','Brand',p=>p.brand],
    ['category','Program','Category',program],
    ['price','Cijena bez PDV-a','Price excl. VAT',p=>p.price,'eur'],
    ['stock','Zaliha','Stock',p=>p.erpStock,'number'],
    ['unit','Jedinica mjere','Unit',p=>p.unit],
    ['subcategory','Podkategorija','Subcategory',p=>crmCatalogTaxonomyLabel(p.subcategory)],
    ['ean','EAN','EAN',p=>erp(p,'barCode')||p.ean],
    ['variants','Varijante','Variants',p=>Math.max(1,p.variants?.length||0),'number'],
    ['source','Izvor','Source',p=>p.erp?.length?'e-računi':p.source?'tracto.hr':'CRM'],
    ['status','ERP status','ERP status',p=>({active:t('Aktivan','Active'),inactive:t('Neaktivan','Inactive')})[erp(p,'status')]||erp(p,'status')],
  ].map(([id,hr,en,value,type])=>({id,label:()=>t(hr,en),value,type}));
  const keys=columns.map(c=>c.id);
  const column=id=>columns.find(c=>c.id===id);
  const sizes=[10,20,50,100];
  const storageKey='tracto_catalog_layout_v1';
  const defaults=()=>({view:'cards',size:20,order:[...keys],visible:keys.slice(0,6),sort:null});
  const prefs=defaults();
  try{
    const saved=JSON.parse(localStorage.getItem(storageKey));
    if(saved?.view==='table')prefs.view='table';
    if(sizes.includes(saved?.size))prefs.size=saved.size;
    if(Array.isArray(saved?.order))prefs.order=[...new Set([...saved.order.filter(column),...keys])];
    if(Array.isArray(saved?.visible)&&saved.visible.some(column))prefs.visible=[...new Set(saved.visible.filter(column))];
    if(column(saved?.sort?.id)&&[1,-1].includes(saved.sort.dir))prefs.sort=saved.sort;
  }catch{}
  const persist=()=>{try{localStorage.setItem(storageKey,JSON.stringify(prefs))}catch{}};
  const filters=new Map();
  const isTable=()=>prefs.view==='table';
  const visible=()=>prefs.order.filter(id=>prefs.visible.includes(id));
  const empty=v=>v==null||v==='';
  const normalize=v=>String(v??'').trim().toLocaleLowerCase('hr');
  const ops={
    contains:['Sadrži','Contains'],equals:['Jednako','Equals'],prefix:['Počinje s','Starts with'],
    excludes:['Ne sadrži','Does not contain'],range:['Raspon','Range'],min:['Najmanje','At least'],
    max:['Najviše','At most'],empty:['Prazno','Empty'],filled:['Nije prazno','Not empty']
  };
  function accepts(value,f){
    if(f.op==='empty')return empty(value);
    if(f.op==='filled')return !empty(value);
    if(empty(value))return false;
    switch(f.op){
      case 'min':return value>=f.a;
      case 'max':return value<=f.a;
      case 'range':return value>=f.a&&value<=f.b;
      case 'equals':return normalize(value)===normalize(f.a);
      case 'prefix':return normalize(value).startsWith(normalize(f.a));
      case 'excludes':return !normalize(value).includes(normalize(f.a));
      default:return normalize(value).includes(normalize(f.a));
    }
  }
  function apply(rows){
    programs=new Map(catalogCategories().map(c=>[c.id,c.name]));
    const checks=Array.from(filters,([id,f])=>[column(id),f]);
    const result=checks.length?rows.filter(p=>checks.every(([c,f])=>accepts(c.value(p),f))):rows;
    if(!prefs.sort)return result;
    const {id,dir}=prefs.sort;
    const c=column(id);
    return result.map(p=>({p,v:c.value(p)})).sort(({v:a},{v:b})=>{
      if(empty(a)||empty(b))return Number(empty(a))-Number(empty(b));
      return dir*(c.type?a-b:collator.compare(a,b));
    }).map(entry=>entry.p);
  }
  const glyph=path=>`<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="${path}"/></svg>`;
  const cardsIcon=glyph('M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z');
  const tableIcon=glyph('M2 4h20v16H2z M2 9h20M2 15h20M9 9v11');
  const columnsIcon=glyph('M2 4h20v16H2z M9 4v16M15 4v16');
  const down=glyph('M6 9l6 6 6-6');
  const filterIcon=glyph('M3 5h18l-7 8v6l-4 2v-8z');
  function toolbar(){
    const chips=[];
    if(prefs.sort){
      const {id,dir}=prefs.sort;
      chips.push(`<button type="button" data-ct-clear="sort" aria-label="${t('Ukloni sortiranje','Clear sort')}">${column(id).label()} ${dir===1?'↑':'↓'} ×</button>`);
    }
    for(const [id,f] of filters){
      const label=column(id).label()+' · '+t(...ops[f.op])+' '+[f.a,f.b].filter(v=>v!=null).join(' – ');
      chips.push(`<button type="button" data-ct-clear="${id}" aria-label="${esc(t('Ukloni filtar','Clear filter')+' '+label)}">${esc(label)} ×</button>`);
    }
    return `<div class="ct-toolbar">
      <div class="ct-switch" role="group" aria-label="${t('Prikaz proizvoda','Product view')}">
        <button type="button" data-ct-view="cards" aria-pressed="${!isTable()}">${cardsIcon}${t('Kartice','Cards')}</button>
        <button type="button" data-ct-view="table" aria-pressed="${isTable()}">${tableIcon}${t('Tablica','Table')}</button>
      </div>
      ${isTable()?`<button type="button" data-ct-columns aria-haspopup="dialog">${columnsIcon}${t('Stupci','Columns')}</button>`:''}
      <label>${t('Po stranici','Per page')}<select data-ct-size>${sizes.map(n=>`<option ${n===prefs.size?'selected':''}>${n}</option>`).join('')}</select></label>
    </div>${chips.length?`<div class="ct-chips">${chips.join('')}</div>`:''}`;
  }
  function cell(p,c,primary){
    const raw=c.value(p);
    const value=empty(raw)?c.id==='price'?t('Na upit','On request'):'—':
      c.type==='eur'?euros.format(raw):c.type?quantities.format(raw):String(raw);
    const photo=c.id==='name'?catalogPhoto(p):'';
    const id=esc(p.id);
    const content=primary?`<button type="button" class="ct-open product-open" data-action="product" data-id="${id}" aria-label="${esc(t('Otvori','Open')+' '+p.name)}">
      ${c.id==='name'?`<span class="ct-photo">${photo?`<img loading="lazy" src="${esc(photo)}" alt="">`:icon('box')}</span>`:''}
      <span>${esc(value)}${c.id==='name'&&p.variants?.length>1?`<small>${t('Varijante','Variants')} · ${p.variants.length}</small>`:''}</span></button>`:esc(value);
    return `<td class="ct-${c.id} ${c.type?'ct-num':''}">${content}</td>`;
  }
  function table(rows){
    const fields=visible().map(column);
    const main=prefs.visible.includes('name')?'name':fields[0].id;
    return `<table class="ct-grid" aria-label="${t('Proizvodi','Products')}"><thead><tr>${fields.map(c=>{
      const dir=c.id===prefs.sort?.id?prefs.sort.dir:0;
      return `<th scope="col" draggable="true" data-ct-key="${c.id}" ${dir?`aria-sort="${dir===1?'ascending':'descending'}"`:''}>
        <button type="button" data-ct-head="${c.id}" aria-haspopup="dialog" class="${filters.has(c.id)?'ct-filtered':''}">
          ${c.label()} ${dir===1?'↑':dir===-1?'↓':''}${filters.has(c.id)?filterIcon:down}
        </button></th>`;
    }).join('')}<th scope="col" class="ct-action"><span class="sr-only">${t('Radnje','Actions')}</span></th></tr></thead>
    <tbody>${rows.length?rows.map(p=>{
      const detail=p.variants?.length>1||p.price==null;
      const label=detail?t('Pregledaj','View'):t('Dodaj','Add');
      return `<tr>${fields.map(c=>cell(p,c,c.id===main)).join('')}<td class="ct-action"><button type="button" data-action="${detail?'product':'add'}" data-id="${esc(p.id)}" aria-label="${esc(label+' '+p.name)}">${detail?'↗':'+'}</button></td></tr>`;
    }).join(''):`<tr><td class="empty" colspan="${fields.length+1}">${t('Nema proizvoda za odabrane filtre.','No products match your filters.')}</td></tr>`}</tbody></table>`;
  }

  function refresh(root,focus,first=true){
    if(first)crmCatalogState.page=1;
    persist();
    updateCrmCatalog(root,false,!first);
    const target=root.querySelector(focus);
    target?.focus({preventScroll:true});
    if(target?.matches('[data-ct-head]'))target.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  function show(button,title,body){
    const dialog=button.closest('.crm-catalog').querySelector('.ct-menu');
    dialog.innerHTML=`<div class="ct-title"><h2 id="ct-menu-title">${esc(title)}</h2>
      <button type="button" aria-label="${t('Zatvori','Close')}" data-ct-close>×</button></div>${body}`;
    dialog.style.left='10px';
    dialog.style.top='10px';
    if(!dialog.open)dialog.showModal();
    const rect=button.getBoundingClientRect();
    const top=rect.bottom+5;
    dialog.style.left=Math.max(10,Math.min(rect.left,document.documentElement.clientWidth-dialog.offsetWidth-12))+'px';
    dialog.style.top=Math.max(10,Math.min(top,window.innerHeight-dialog.offsetHeight-12))+'px';
    dialog.scrollTop=0;
    return dialog;
  }
  function showColumns(button){
    const dialog=show(button,t('Stupci','Columns'),`<form data-ct-config>
      <div class="ct-list">${prefs.order.map(id=>`<label><input type="checkbox" value="${id}" ${prefs.visible.includes(id)?'checked':''}>${column(id).label()}</label>`).join('')}</div>
      <p>${t('Za promjenu redoslijeda povuci zaglavlje ili upotrijebi strelice u izborniku stupca.','Drag a header or use its menu arrows to reorder columns.')}</p>
      <div class="ct-pair"><button type="button" data-ct-default>${t('Vrati zadano','Reset layout')}</button>
      <button class="ct-primary">${t('Primijeni','Apply')}</button></div></form>`);
    limitColumns(dialog.querySelector('form'));
  }
  function limitColumns(form){
    const only=form.querySelectorAll('input:checked').length===1;
    for(const input of form.querySelectorAll('input'))input.disabled=only&&input.checked;
  }
  function showHeader(button){
    const id=button.dataset.ctHead;
    const c=column(id);
    const active=filters.get(id)||{};
    const fields=visible();
    const idx=fields.indexOf(id);
    const modes=c.type?['range','min','max','equals']:['contains','equals','prefix','excludes'];
    const direction=prefs.sort?.id===id?prefs.sort.dir:0;
    const options=['brand','category','subcategory','source','status','unit'].includes(id)
      ?[...new Set(catalogSourceRows().map(c.value).filter(Boolean))].sort(collator.compare):[];
    const dialog=show(button,c.label(),`<div class="ct-pair">
      <button type="button" data-ct-sort="1" aria-pressed="${direction===1}">↑ ${t('Uzlazno','Ascending')}</button>
      <button type="button" data-ct-sort="-1" aria-pressed="${direction===-1}">↓ ${t('Silazno','Descending')}</button></div>
      ${direction?`<button type="button" data-ct-sort="0">${t('Ukloni sortiranje','Clear sort')}</button>`:''}
      <form data-ct-filter="${id}">
        <label>${t('Filtar','Filter')}<select name="op">${[...modes,'empty','filled'].map(op=>`<option value="${op}" ${active.op===op?'selected':''}>${t(...ops[op])}</option>`).join('')}</select></label>
        <div class="ct-pair">
          <input name="a" aria-label="${t('Vrijednost','Value')}" ${c.type?'inputmode="decimal"':''} value="${esc(active.a)}" ${options.length?'list="ct-suggestions"':''}>
          <input name="b" aria-label="${t('Do','To')}" placeholder="${t('Do','To')}" inputmode="decimal" value="${esc(active.b)}">
        </div>
        ${options.length?`<datalist id="ct-suggestions">${options.map(s=>`<option value="${esc(s)}"></option>`).join('')}</datalist>`:''}
        <div class="ct-pair">${filters.has(id)?`<button type="button" data-ct-clear="${id}">${t('Ukloni filtar','Clear filter')}</button>`:''}
          <button class="ct-primary">${t('Primijeni filtar','Apply filter')}</button>
        </div>
      </form>
      <div class="ct-pair">
        <button type="button" data-ct-move="-1" ${idx===0?'disabled':''}>← ${t('Ulijevo','Left')}</button>
        <button type="button" data-ct-move="1" ${idx===fields.length-1?'disabled':''}>${t('Udesno','Right')} →</button>
      </div>
      <div class="ct-pair">
        <button type="button" data-ct-hide ${fields.length===1?'disabled':''}>${t('Sakrij stupac','Hide column')}</button>
        <button type="button" data-ct-columns>${columnsIcon}${t('Stupci','Columns')}</button>
      </div>`);
    changeMode(dialog.querySelector('form'));
  }
  function changeMode(form){
    const {op,a,b}=form.elements;
    a.disabled=a.hidden=['empty','filled'].includes(op.value);
    b.disabled=b.hidden=op.value!=='range';
    a.placeholder=b.hidden?t('Vrijednost','Value'):t('Od','From');
    a.parentElement.hidden=a.hidden;
    for(const input of [a,b]){input.required=!input.disabled;input.setCustomValidity('')}
  }
  function move(id,to){
    const from=prefs.order.indexOf(id),index=prefs.order.indexOf(to);
    if(from<0||index<0||from===index)return;
    prefs.order.splice(from,1);
    prefs.order.splice(index,0,id);
  }
  const headerSelector=id=>'[data-ct-head="'+id+'"]';
  document.addEventListener('submit',event=>{
    const form=event.target;
    if(!form.matches('[data-ct-filter],[data-ct-config]'))return;
    event.preventDefault();
    const root=form.closest('.crm-catalog');
    const id=form.dataset.ctFilter;
    if(id){
      const {op,a,b}=form.elements;
      const f={op:op.value};
      for(const field of [a,b]){
        if(field.disabled)continue;
        const raw=field.value.trim();
        const value=column(id).type?Number(raw.replace(',','.')):raw;
        if(!raw||(column(id).type&&!Number.isFinite(value))||(field===b&&value<f.a)){
          field.setCustomValidity(t('Provjeri vrijednost i raspon.','Check the value and range.'));
          field.reportValidity();
          return;
        }
        f[field.name]=value;
      }
      filters.set(id,f);
    }else{
      const selected=Array.from(form.querySelectorAll('input:checked'),el=>el.value);
      if(!selected.length)return;
      prefs.visible=selected;
    }
    form.closest('dialog').close();
    refresh(root,id?headerSelector(id):'[data-ct-columns]',!!id);
  });
  document.addEventListener('input',event=>{
    if(event.target.matches('[data-ct-filter] input')){
      for(const field of event.target.form.querySelectorAll('input'))field.setCustomValidity('');
    }
  });
  document.addEventListener('change',event=>{
    const el=event.target;
    if(el.matches('[data-ct-filter] select'))changeMode(el.form);
    if(el.matches('[data-ct-config] input'))limitColumns(el.form);
    if(el.matches('[data-ct-size]')){
      prefs.size=Number(el.value);
      refresh(el.closest('.crm-catalog'),'[data-ct-size]');
    }
  });
  document.addEventListener('click',event=>{
    const root=event.target.closest('.crm-catalog');
    if(!root)return;
    if(event.target.matches('dialog.ct-menu')){
      const r=event.target.getBoundingClientRect();
      if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.target.close();
      return;
    }
    const button=event.target.closest('button');
    if(!button)return;
    const d=button.dataset;
    const dialog=button.closest('dialog.ct-menu');
    if(d.ctView){
      prefs.view=d.ctView;
      refresh(root,'[data-ct-view="'+prefs.view+'"]',false);
    }else if(d.ctHead)showHeader(button);
    else if('ctColumns' in d){
      dialog?.close();
      showColumns(root.querySelector('[data-ct-columns]'));
    }else if(d.ctClear){
      if(d.ctClear==='sort')prefs.sort=null;
      else filters.delete(d.ctClear);
      dialog?.close();
      refresh(root,'[data-ct-view="'+prefs.view+'"]');
    }else if(dialog&&button.type==='button'){
      const id=dialog.querySelector('[data-ct-filter]')?.dataset.ctFilter;
      dialog.close();
      if('ctClose' in d)return;
      if('ctDefault' in d){
        const {visible,order}=defaults();
        Object.assign(prefs,{visible,order,sort:null});
      }else if('ctHide' in d)prefs.visible=prefs.visible.filter(key=>key!==id);
      else if(d.ctSort)prefs.sort=+d.ctSort?{id,dir:+d.ctSort}:null;
      else if(d.ctMove)move(id,visible()[visible().indexOf(id)+Number(d.ctMove)]);
      else return;
      refresh(root,prefs.visible.includes(id)?headerSelector(id):'[data-ct-columns]',!!d.ctSort);
    }
  });

  let drag;
  function endDrag(){
    drag=null;
    document.querySelectorAll('.ct-target').forEach(el=>el.classList.remove('ct-target'));
  }
  document.addEventListener('dragstart',e=>{
    const th=e.target.closest('[data-ct-key]');
    if(!th)return;
    drag=th.dataset.ctKey;
    e.dataTransfer.effectAllowed='move';
    e.dataTransfer.setData('text/plain',drag);
  });
  document.addEventListener('dragover',e=>{
    const th=e.target.closest('[data-ct-key]');
    if(!drag||!th)return;
    e.preventDefault();
    e.dataTransfer.dropEffect='move';
    if(!th.classList.contains('ct-target')){
      document.querySelector('.ct-target')?.classList.remove('ct-target');
      th.classList.add('ct-target');
    }
  });
  document.addEventListener('drop',e=>{
    const th=e.target.closest('[data-ct-key]');
    if(!drag||!th)return;
    e.preventDefault();
    const id=drag;
    move(id,th.dataset.ctKey);
    endDrag();
    refresh(th.closest('.crm-catalog'),headerSelector(id),false);
  });
  document.addEventListener('dragend',endDrag);
  window.TractoCatalogTable={apply,table,toolbar,isTable,size:()=>prefs.size,clearFilters:()=>filters.clear()};
})();
