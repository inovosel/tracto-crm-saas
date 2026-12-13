/* Program questionnaires and catalog rules share the existing CRM qualification store. */
(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const key='tracto_crm_qualification_v1';
  const maxQuestions=25;
  const maxAnswers=25;
  const programs=TractoCustomerGroups.groups;
  const starters={
    auto:[
      ['Koja sredstva kupac trenutačno koristi?',['Pretpranje','Aktivna pjena','Šampon','Vosak','Još ne koristi sredstvo']],
      ['Kakvo sredstvo treba predložiti?',[['Lužnata aktivna pjena','Lužnata aktivna pjena'],['Neutralna aktivna pjena','Neutralna aktivna pjena'],['Tekuće pretpranje','Tekuća sredstva za pretpranje vozila'],['Vosak za samoposlužnu praonicu','Vosak za samoposlužne autopraonice']]],
      ['Zašto traži baš takvo sredstvo?',['Jače čišćenje','Niža cijena po pranju','Kompatibilnost s opremom','Izgled ili miris pjene','Rezultat sušenja']]
    ],
    horeca:[
      ['Koja sredstva kupac trenutačno koristi?',['Za posuđe','Za pećnice','Za aparate za kavu','Za podove','Za sanitarije']],
      ['Kakvo sredstvo treba predložiti?',[['Za strojno pranje posuđa','Strojno pranje posuđa'],['Za pećnice','Pećnice'],['Za aparate za kavu','Aparati za kavu'],['Za kupaonice i sanitarije','Kupaonica']]],
      ['Zašto treba takvo sredstvo?',['Masnoće','Kamenac','Brže čišćenje','Niža potrošnja','Kompatibilnost s opremom']]
    ],
    parts:[
      ['Koju opremu kupac trenutačno koristi?',['Visokotlačni sustav','Doziranje kemikalija','Priprema vode','Oprema boksa','Još nema opremu']],
      ['Kakav dio ili opremu treba predložiti?',[['Crijeva i pribor','Crijeva i dodatna oprema'],['Pumpe i dodaci','Pumpe i dodaci'],['Filteri i membrane','Filteri i membrane'],['Oprema za visokotlačno pranje','Oprema za visokotlačno pranje']]],
      ['Zašto traži taj dio?',['Zamjena pokvarenog dijela','Preventivni servis','Kompatibilnost','Nadogradnja','Rezerva na zalihi']]
    ],
    cloth:[
      ['Koje krpe ili pomagala kupac trenutačno koristi?',['Mikrofibre','Krpe za staklo','Krpe za sušenje','Ostali pribor','Još ih ne koristi']],
      ['Kakvo pomagalo treba predložiti?',['Za staklo','Za sušenje vozila','Za interijer',['Mikrofibra za svakodnevno čišćenje','Krpe i Pribor']]],
      ['Zašto traži baš takvo pomagalo?',['Upijanje','Bez tragova','Zaštita osjetljivih površina','Trajnost pri pranju','Niža cijena po komadu']]
    ]
  };
  const groupsFor=program=>[...new Set(baseProducts.filter(product=>product.cat===program)
    .map(product=>product.subcategory).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'hr'));
  const skuKey=code=>String(code||'').trim().toUpperCase();
  const answerData=option=>typeof option==='string'?{label:option,group:'',codes:[]}:option;
  const savedConfig=()=>readStore(key,{});
  const activityCatalog=window.TractoPartnerActivities;
  const scopeKey=({segment,customerGroup='',activity=''})=>JSON.stringify([segment,customerGroup,activity]);
  const validGroup=(program,group)=>Object.values(programs[program]?.sections||{}).some(values=>values.includes(group));
  const validScope=({segment,customerGroup,activity})=>Object.hasOwn(programs,segment) &&
    (!customerGroup||validGroup(segment,customerGroup)) && (!activity||(customerGroup&&activityCatalog.has(activity)));

  const questionList=(program,customerGroup='',activity='')=>{
    if (customerGroup) {
      const scope=scopeKey({segment:program,customerGroup,activity});
      return (savedConfig().scopes?.[scope]||[]).map(question=>({...question,options:question.options.map(answerData)}));
    }
    const config=savedConfig();
    const legacy=[...(config.questions||[])];
    if (config.needs?.length>1) legacy.unshift({
      id:'legacy-need',label:'Što kupac želi riješiti?',required:true,options:config.needs
    });
    const list=config.programs?.[program] ?? (legacy.length?legacy:null) ??
      starters[program].map(([label,options],index)=>({
        id:'starter-'+index,label,builtIn:true,required:true,options:options.map(option=>{
          if (typeof option==='string') return answerData(option);
          const [label,group]=option;
          return {label,group:groupsFor(program).includes(group)?group:'',codes:[]};
        })
      }));
    return list.map(question=>({...question,options:question.options.map(answerData)}));
  };
  const option=(value,label,selected,translateLabel=true)=>ui`<option value="${esc(value)}"${selected===value?' selected':''}>${esc(translateLabel?t(label):label)}</option>`;

  function activityOptions(selected='',profile=[]) {
    const own=new Set(profile.filter(activityCatalog.has));
    const catalog=activityCatalog.sections.map(([label,values])=>[label,values.filter(value=>!own.has(value))]);
    return option('','Sve djelatnosti u skupini',selected)+
      [...(own.size?[['Djelatnosti s kartice kupca',[...own]]]:[]),...catalog]
        .filter(([,values])=>values.length)
        .map(([label,values])=>ui`<optgroup label="${esc(t(label))}">${values.map(value=>option(value,value,selected)).join('')}</optgroup>`).join('');
  }

  function scopeFields() {
    return ui`${crmGroupFields(true,'','',false)}
      <label class="field">Djelatnost<select name="activity" disabled>${option('','Sve djelatnosti u skupini')}</select></label>
      <p class="note">Za opći upitnik odaberi samo program. Za poseban upitnik odaberi skupinu i, po potrebi, djelatnost.</p>`;
  }

  function selectedScope(elements) {
    return {segment:elements.segment.value,customerGroup:elements.customerGroup.value,activity:elements.activity.value};
  }

  function updateActivities(elements,selected='',profile=[]) {
    const group=elements.customerGroup;
    group.options[0].textContent=t("Sve skupine · opći upitnik programa");
    elements.activity.disabled=!group.value;
    elements.activity.innerHTML=group.value?activityOptions(selected,profile):option('','Sve djelatnosti u skupini');
  }

  function answerFields(answer,groups) {
    return ui`<div class="crm-qualification-rule" data-qualification-answer>
      <label class="field">Odgovor<input name="answerLabel" maxlength="120" required value="${esc(answer.label)}"></label>
      <label class="field">Skupina artikala<select name="answerGroup">${option('','Bez skupine')}
        ${groups.map(group=>option(group,group,answer.group)).join('')}</select></label>
      <label class="field">Šifre artikala<input name="answerCodes" maxlength="1200" value="${esc(answer.codes.join(', '))}" placeholder="Odvoji zarezom"></label>
      <button type="button" class="btn soft small" data-qualification-remove-answer>Ukloni odgovor</button>
    </div>`;
  }

  function questionFields(question,groups) {
    return ui`<details class="crm-admin-question" data-question-id="${esc(question.id)}"${question.label?'':' open'}>
      <summary>${esc(question.label||t('Novo pitanje'))}</summary>
      <label class="field">Pitanje<input name="questionLabel" maxlength="120" required value="${esc(question.label)}"></label>
      <label class="crm-admin-required"><input type="checkbox" name="questionRequired" ${question.required?'checked':''}> Obvezan odgovor</label>
      <div data-qualification-answer-list>${question.options.map(answer=>answerFields(answer,groups)).join('')}</div>
      <div class="buttons">
        <button type="button" class="btn soft small" data-qualification-add-answer>Dodaj odgovor</button>
        <button type="button" class="btn soft small" data-qualification-remove-question>Ukloni pitanje</button>
      </div>
    </details>`;
  }

  window.renderCrmQualificationAdmin=()=>ui`<section class="card partner-card-section" id="qualification-settings">
    <h2>Upitnici po programu, skupini i djelatnosti</h2>
    <p class="note">Odaberi za koga vrijedi upitnik pa dodaj do 25 pitanja. Odgovore možeš povezati sa skupinama proizvoda i šiframa artikala.</p>
    <form id="qualification-admin-scope">
      ${scopeFields()}
      <button type="submit" class="btn soft small">Otvori upitnik</button>
    </form>
    <div data-qualification-editor></div>
  </section>`;

  function renderEditor(scope) {
    const {segment,customerGroup,activity}=scope;
    const questions=questionList(segment,customerGroup,activity);
    const groups=groupsFor(segment);
    const title=[programs[segment].label,customerGroup||'Opći upitnik programa',activity].filter(Boolean).join(' · ');
    return ui`<section class="crm-qualification-program"><h3>${esc(title)} <small data-qualification-count>${questions.length} / ${maxQuestions}</small></h3>
      <form data-qualification-admin="${segment}" data-customer-group="${esc(customerGroup)}" data-activity="${esc(activity)}">
        <div data-qualification-questions>${questions.map(question=>questionFields(question,groups)).join('')}</div>
        <div class="buttons">
          <button type="button" class="btn soft small" data-qualification-add-question>Dodaj pitanje</button>
          <button type="submit" class="btn blue small">Spremi upitnik</button>
        </div><p role="alert" class="team-error"></p>
      </form></section>`;
  }

  document.addEventListener('change',event=>{
    const form=event.target.closest('#qualification-admin-scope');
    if (form&&['segment','customerGroup'].includes(event.target.name)) updateActivities(form.elements);
  });

  document.addEventListener('submit',event=>{
    const form=event.target;
    if (form.id!=='qualification-admin-scope'||!window.crmIsAdmin) return;
    event.preventDefault();
    const scope=selectedScope(form.elements);
    if (!validScope(scope)) return;
    $('[data-qualification-editor]').innerHTML=renderEditor(scope);
  });

  function adminError(form,message='') {
    form.querySelector('[role=alert]').textContent=message;
  }

  document.addEventListener('click',event=>{
    const form=event.target.closest('[data-qualification-admin]');
    if (!form || !window.crmIsAdmin) return;
    const questions=form.querySelector('[data-qualification-questions]');
    const question=event.target.closest('[data-question-id]');
    const groups=groupsFor(form.dataset.qualificationAdmin);
    const empty=()=>({label:'',group:'',codes:[]});
    if (event.target.closest('[data-qualification-remove-question]')) question.remove();
    if (event.target.closest('[data-qualification-add-question]')) {
      if (questions.children.length>=maxQuestions) return adminError(form,'Najviše 25 pitanja po upitniku.');
      questions.insertAdjacentHTML('beforeend',questionFields({id:crmRecordId(),label:'',required:true,options:[empty(),empty()]},groups));
      questions.lastElementChild.querySelector('[name=questionLabel]').focus();
    }
    if (event.target.closest('[data-qualification-remove-answer]')) event.target.closest('[data-qualification-answer]').remove();
    if (event.target.closest('[data-qualification-add-answer]')) {
      const list=question.querySelector('[data-qualification-answer-list]');
      if (list.children.length>=maxAnswers) return adminError(form,'Najviše 25 odgovora po pitanju.');
      list.insertAdjacentHTML('beforeend',answerFields(empty(),groups));
      list.lastElementChild.querySelector('[name=answerLabel]').focus();
    }
    form.parentElement.querySelector('[data-qualification-count]').textContent=`${questions.children.length} / ${maxQuestions}`;
    adminError(form);
  });

  function readQuestions(form,program) {
    const groups=groupsFor(program);
    const codeGroups=new Map();
    for (const product of catalogIndex.values()) {
      const code=skuKey(product.sku);
      if (product.cat!==program || !code) continue;
      if (!codeGroups.has(code)) codeGroups.set(code,new Set());
      codeGroups.get(code).add(product.subcategory);
    }
    return [...form.querySelectorAll('[data-question-id]')].map(section=>{
      const label=section.querySelector('[name=questionLabel]').value.trim();
      const required=section.querySelector('[name=questionRequired]').checked;
      const options=[...section.querySelectorAll('[data-qualification-answer]')].map(row=>{
        const label=row.querySelector('[name=answerLabel]').value.trim();
        const group=row.querySelector('[name=answerGroup]').value;
        const codes=[...new Set(row.querySelector('[name=answerCodes]').value.split(/[,;\n]+/u).map(skuKey).filter(Boolean))];
        if ((group&&!groups.includes(group)) || codes.some(code=>!codeGroups.has(code))) {
          throw new Error('Provjeri skupinu i šifre artikala za odgovor „'+label+'”. Sve šifre moraju pripadati odabranom programu.');
        }
        if (group&&codes.some(code=>!codeGroups.get(code).has(group))) {
          throw new Error('Šifre uz odgovor „'+label+'” moraju pripadati i odabranoj skupini.');
        }
        return {label,group,codes};
      });
      if (!label || options.length<2 || options.length>maxAnswers || options.some(answer=>!answer.label) ||
          new Set(options.map(answer=>answer.label.toLocaleLowerCase('hr'))).size!==options.length) {
        throw new Error('Svako pitanje mora imati tekst i 2 do 25 različitih odgovora.');
      }
      return {id:section.dataset.questionId,label,required,options};
    });
  }

  document.addEventListener('invalid',event=>{
    const question=event.target.closest('[data-qualification-admin] [data-question-id]');
    if (question) question.open=true;
  },true);

  document.addEventListener('submit',async event=>{
    const form=event.target;
    const {qualificationAdmin:program,customerGroup,activity}=form.dataset;
    const scope={segment:program,customerGroup,activity};
    if (!validScope(scope) || !window.crmIsAdmin) return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    let questions;
    try {
      questions=readQuestions(form,program);
      if (questions.length>maxQuestions) throw new Error('Najviše 25 pitanja po upitniku.');
    } catch(error) {
      adminError(form,error.message);
      return;
    }

    const saved = await crmConfirmFormSave(form, () => {
      const current=savedConfig();
      const update=customerGroup
        ? {scopes:{...current.scopes,[scopeKey(scope)]:questions}}
        : {programs:{...current.programs,[program]:questions}};
      crmStore.setItem(key,JSON.stringify({...current,...update}));
    });
    if (!saved) return;
    for (const section of form.querySelectorAll('[data-question-id]')) {
      section.querySelector('summary').textContent=section.querySelector('[name=questionLabel]').value.trim();
    }
    toast(t("Upitnik je spremljen."));
  });

  let selectedBuyer='';
  window.crmOpenQualification = id => {
    selectedBuyer=String(id);
    if (location.hash==='#crm/qualification') crmRequestRender();
    else location.hash='#crm/qualification';
  };
  function activeRecords() {
    return leads.filter(record=>['lead','customer'].includes(crmStage(record)));
  }

  renderQualification=function () {
    return heading(t("Kvalifikacija kupca"),t("Odaberi program, skupinu i djelatnost kupca pa otvori odgovarajući upitnik."),'newlead',t("Novi potencijalni kupac"))+
      ui`<div class="settingsgrid crm-qualification-layout"><section class="card">
        <h2>Upitnik za kupca</h2>
        ${window.crmIsAdmin?ui`<p><a href="#crm/admin" data-admin-jump="questions">Uredi upitnike u Adminu →</a></p>`:''}
        <form id="qualification">
          <label class="field">Kupac ili potencijalni kupac<select name="lead" required>
            ${option('','Odaberi kupca')}${activeRecords().map(record=>option(String(record.id),record.name,selectedBuyer)).join('')}
          </select></label>
          ${scopeFields()}
          <div data-qualification-fields></div>
          <p role="alert" class="team-error"></p>
          <button class="btn blue full" type="submit" data-qualification-submit disabled>Spremi odgovore i prikaži artikle</button>
        </form></section>
        <section class="card" id="recommendation" aria-live="polite">${emptyRecommendation()}</section></div>`;
  };

  function emptyRecommendation() {
    return ui`<h2>Prijedlog artikala</h2><p class="note">Ispuni upitnik za odabranu skupinu i djelatnost. CRM prikazuje artikle koji odgovaraju postavljenim pravilima.</p>`;
  }

  function showQuestions(form,record) {
    const scope=selectedScope(form.elements);
    const {segment:program,customerGroup,activity}=scope;
    const container=form.querySelector('[data-qualification-fields]');
    const submit=form.querySelector('[data-qualification-submit]');
    submit.disabled=true;
    if (!validScope(scope)) {
      container.innerHTML=ui`<p class="note">Odaberi prodajni program za prikaz pitanja.</p>`;
      return;
    }
    const saved=record?.qualificationsByScope?.[scopeKey(scope)] ??
      (!customerGroup?(record?.qualificationsByProgram?.[program] ??
        (record?.qualification?.segment===program&&!record.qualification.activity?record.qualification:null)):null);
    const questions=questionList(program,customerGroup,activity);
    const title=[t(programs[program].label),t(customerGroup||'Opći upitnik programa'),t(activity)].filter(Boolean).join(' · ');
    if (!questions.length) {
      container.innerHTML=ui`<h3>${esc(title)}</h3><p class="note">Za ovaj odabir još nema pitanja. Pitanja se dodaju u Adminu.</p>`;
      return;
    }
    submit.disabled=!record;
    const answers=new Map(saved?.answers?.map(answer=>[answer.id,answer.answer]));
    if (saved?.need && !answers.has('legacy-need')) answers.set('legacy-need',saved.need);
    container.innerHTML=ui`<h3>${esc(title)} · ${questions.length} pitanja</h3>
      ${questions.map((question,index)=>ui`<label class="field">${index+1}. ${esc(question.builtIn||question.id==='legacy-need'?t(question.label):question.label)}
        <select name="question-${esc(question.id)}" ${question.required?'required':''}>
          ${option('','Odaberi odgovor')}${question.options.map(answer=>option(answer.label,answer.label,answers.get(question.id),question.builtIn===true)).join('')}
        </select></label>`).join('')}
      <label class="field">Planirana količina po artiklu<input name="qty" type="number" min="1" max="999" value="${esc(saved?.qty??1)}" required></label>
      <label class="field">Bilješke o sredstvima, primjeni i razlozima odabira
        <textarea name="note" maxlength="2000" placeholder="Upiši naziv postojećeg proizvoda, zahtjeve ili razlog zamjene…">${esc(saved?.note||'')}</textarea></label>`;
  }

  function buyerForForm(form) {
    return activeRecords().find(record=>String(record.id)===form.elements.lead.value);
  }

  function prefillBuyer(form) {
    const record=buyerForForm(form);
    const program=form.elements.segment;
    program.value=record?.program||record?.qualification?.segment||'';
    const group=form.elements.customerGroup;
    group.innerHTML=TractoCustomerGroups.options(program.value,record?.customerGroup||'');
    group.disabled=!program.value;
    const profile=record?activityCatalog.forRecord(record):[];
    const previous=record?.qualification;
    const activity=previous?.segment===program.value&&previous.customerGroup===group.value?previous.activity:undefined;
    updateActivities(form.elements,activity??(profile.length===1?profile[0]:''),profile);
    showQuestions(form,record);
  }

  const priorRender=render;
  render=function () {
    priorRender();
    const form=$('#qualification');
    if (form) prefillBuyer(form);
  };

  document.addEventListener('change',event=>{
    const form=event.target.closest('#qualification');
    if (!form) return;
    if (event.target.name==='lead') {
      selectedBuyer=event.target.value;
      prefillBuyer(form);
    } else if (['segment','customerGroup','activity'].includes(event.target.name)) {
      const record=buyerForForm(form);
      if (event.target.name!=='activity') updateActivities(form.elements,'',record?activityCatalog.forRecord(record):[]);
      showQuestions(form,record);
    } else return;
    form.querySelector('[role=alert]').textContent='';
    $('#recommendation').innerHTML=emptyRecommendation();
  });

  function rankProducts(program,rules) {
    const mapped=rules.filter(({group,codes})=>group||codes.length);
    const suggestions=[];
    for (const product of catalogIndex.values()) {
      if (product.cat!==program) continue;
      const reasons=mapped.filter(rule=>(!rule.group||rule.group===product.subcategory) &&
        (!rule.codes.length||rule.codes.includes(skuKey(product.sku))));
      if (reasons.length) suggestions.push({product,reasons});
    }
    return suggestions.sort((a,b)=>b.reasons.length-a.reasons.length ||
      a.product.name.localeCompare(b.product.name,'hr'));
  }

  function showResults(record,qualification,rules) {
    const results=rankProducts(qualification.segment,rules);
    const panel=$('#recommendation');
    panel.innerHTML=ui`<h2>Prijedlog artikala</h2><p class="note">Odgovori su spremljeni za ${esc(record.name)}.</p>
      ${results.length?ui`<p class="note">${results.length} artikala odgovara pravilima. Prikazano do 20, prema broju podudaranja.</p>
        <div data-qualification-choices>${results.slice(0,20).map(({product,reasons})=>ui`<label class="crm-qualification-choice">
          <input type="checkbox" value="${esc(product.id)}" aria-label="Odaberi ${esc(product.name)}${product.sku?' · '+esc(product.sku):''}">
          <span><strong>${esc(product.name)}</strong><small>${esc([product.sku,product.subcategory].filter(Boolean).join(' · '))}</small>
          <small>${reasons.length} · ${reasons.map(rule=>esc(rule.label+' '+rule.answer)).join(' / ')}</small></span>
        </label>`).join('')}</div>
        <button type="button" class="btn blue" data-qualification-quote data-buyer="${esc(record.id)}" data-quantity="${qualification.qty}">Izradi nacrt ponude</button>`
        :ui`<p class="note">Nema artikala koji odgovaraju postavljenim pravilima za ove odgovore. U Adminu provjeri poveznice odgovora sa skupinama ili šiframa artikala.</p>`}`;
  }

  document.addEventListener('submit',async event=>{
    const form=event.target;
    if (form.id!=='qualification') return;
    event.preventDefault();
    if (form.dataset.crmSaving) return;
    const data=Object.fromEntries(new FormData(form));
    const scope=selectedScope(form.elements);
    const {segment,customerGroup,activity}=scope;
    const qty=Number(data.qty);
    const record=buyerForForm(form);
    if (!record || !validScope(scope) || !Number.isInteger(qty)||qty<1||qty>999) return;
    const questions=questionList(segment,customerGroup,activity);
    if (!questions.length) return;
    const answers=[];
    const rules=[];
    for (const question of questions) {
      const chosen=question.options.find(option=>option.label===data['question-'+question.id]);
      if (!chosen) {
        if (question.required) {
          form.querySelector('[role=alert]').textContent=t("Odgovori na obvezno pitanje „")+question.label+'”.';
          return;
        }
        continue;
      }
      const answer={id:question.id,label:question.label,answer:chosen.label};
      answers.push(answer);
      rules.push({...answer,group:chosen.group,codes:chosen.codes});
    }
    const qualification={...scope,qty,note:data.note.trim(),answers,date:TractoPurchasePriority.today()};
    const current=readStore('tracto_demo_leads',leads);
    const updated=current.map(entry=>String(entry.id)===String(record.id)?
      {...entry,qualified:100,qualification,
        ...(!entry.salesProgress || entry.salesProgress.phase==='qualification'?{salesProgress:{phase:'presentation',changedAt:qualification.date}}:{}),
        qualificationsByScope:{...entry.qualificationsByScope,[scopeKey(scope)]:qualification},
        ...(!customerGroup?{qualificationsByProgram:{...entry.qualificationsByProgram,[segment]:qualification}}:{}),
        ...(!entry.program||entry.program===segment?{program:segment,...(customerGroup&&!entry.customerGroup?{customerGroup,segment:customerGroup}:{})}:{})}:entry);
    $('#recommendation').innerHTML=emptyRecommendation();
    const saved = await crmConfirmFormSave(form, () => {
      crmStore.setItem('tracto_demo_leads',JSON.stringify(updated));
      leads=updated;
    });
    if (saved) showResults(record,qualification,rules);
  });

  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-qualification-quote]');
    if (!button) return;
    const ids=[...$('#recommendation').querySelectorAll('[data-qualification-choices] input:checked')].map(input=>Number(input.value));
    if (!ids.length) return toast(t("Označi barem jedan artikl za ponudu."));
    crmDocumentFromProducts(button.dataset.buyer,ids,'quote',Number(button.dataset.quantity));
  });

  if (['#crm/admin','#crm/qualification'].includes(location.hash)) crmRequestRender();
})();
