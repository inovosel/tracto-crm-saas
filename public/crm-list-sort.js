(() => {
  const language = window.TractoCrmLanguage;
  const t = language?.text ?? (label=>label);
  const ui = language?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const choices={priority:'Prioritet',name:'Naziv',category:'Kategorija',region:'Županija / regija',country:'Država',status:'Status'};
  const selections=new Map();
  const collator=new Intl.Collator('hr',{numeric:true,sensitivity:'base'});
  const countryNames=new Intl.DisplayNames(['hr'],{type:'region'});
  function state(id){return selections.get(id)||{field:'name',direction:'asc'}}
  function controls(id){
    const selected=state(id);
    return ui`<form class="buttons crm-list-sort" data-list-sort="${esc(id)}" style="margin:12px 0;flex-wrap:wrap">
      <label>Poredaj po <select name="field" aria-label="Poredaj po">${Object.entries(choices).map(([value,label])=>
        `<option value="${value}" ${value===selected.field?'selected':''}>${esc(t(label))}</option>`).join('')}</select></label>
      <label>Smjer <select name="direction" aria-label="Smjer sortiranja"><option value="asc" ${selected.direction==='asc'?'selected':''}>Uzlazno · A–Ž / visoki prioritet prvi</option>
      <option value="desc" ${selected.direction==='desc'?'selected':''}>Silazno · Ž–A / niski prioritet prvi</option></select></label></form>`;
  }
  function value(record,field){
    if(field==='priority')return ({Visok:1,Srednji:2,Nizak:3})[record.priority]??null;
    if(field==='name')return record.name;
    if(field==='category')return record.customerGroup||record.segment||record.activity||record.programs?.join(', ');
    const territory=['region','country'].includes(field)?TractoRegions.entries.find(entry=>entry.id===TractoRegions.territory(record)):null;
    if(field==='region')return territory&&!['other','review'].includes(territory.id)?territory.name:'';
    if(field==='country'){
      const code=record.country||territory?.country;
      try{return code?countryNames.of(code):''}catch{return code||''}
    }
    if(field==='status'){
      if(record.marketStatus)return record.marketStatus;
      return ({lead:'Potencijalni kupac',customer:'Kupac',contact:'Kontakt'})[crmStage(record)]||record.status;
    }
    return '';
  }
  function sort(records,id){
    const {field,direction}=state(id);
    const sign=direction==='desc'?-1:1;
    return records.map((record,index)=>({record,index,value:value(record,field)})).sort((a,b)=>{
      const missingA=a.value==null||a.value==='';
      const missingB=b.value==null||b.value==='';
      if(missingA!==missingB)return missingA?1:-1;
      const comparison=field==='priority'?(a.value??0)-(b.value??0):collator.compare(String(a.value??''),String(b.value??''));
      return comparison*sign||collator.compare(a.record.name||'',b.record.name||'')||a.index-b.index;
    }).map(entry=>entry.record);
  }
  document.addEventListener('change',event=>{
    const form=event.target.closest('[data-list-sort]');
    if(!form)return;
    const field=form.elements.field.value,direction=form.elements.direction.value;
    if(!Object.hasOwn(choices,field)||!['asc','desc'].includes(direction))return;
    selections.set(form.dataset.listSort,{field,direction});
    document.dispatchEvent(new CustomEvent('crm-list-sort-change',{detail:form.dataset.listSort}));
    crmRequestRender();
    document.querySelector(`[data-list-sort="${form.dataset.listSort}"] [name="${event.target.name}"]`)?.focus({preventScroll:true});
  });
  document.addEventListener('submit',event=>{
    if(event.target.matches('[data-list-sort]'))event.preventDefault();
  });
  window.TractoListSort={controls,sort};
})();
