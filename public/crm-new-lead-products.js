(() => {
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
  const originalNewLead=newLead;
  newLead=function(){
    originalNewLead();
    const form=document.querySelector('#newlead');
    if(!form)return;
    const submit=form.querySelector('button.btn.full');
    submit.insertAdjacentHTML('beforebegin',ui`<fieldset class="new-lead-addresses"><legend>Adrese</legend>
      <label class="field">Adresa poduzeća<input name="businessAddress" maxlength="250" autocomplete="street-address"></label>
      <label class="field">Adresa poslovnice<input name="branchAddress" maxlength="250"></label>
      <label class="field">Adresa dostave<input name="deliveryAddress" maxlength="250"></label>
    </fieldset>
    <fieldset><legend>Proizvodi koje koristi</legend>
      <label class="field">Dodaj proizvod iz kataloga<input type="search" data-new-lead-search placeholder="Naziv, šifra ili brend…" autocomplete="off"></label>
      <div data-new-lead-results></div><div data-new-lead-products></div>
    </fieldset>`);
  };
  document.addEventListener('input',event=>{
    const input=event.target;
    if(!input.matches('[data-new-lead-search]'))return;
    const form=input.form;
    const query=searchKey(input.value).trim();
    const results=form.querySelector('[data-new-lead-results]');
    if(query.length<2){results.innerHTML='';return}
    const added=new Set([...form.querySelectorAll('[data-new-lead-product]')].map(row=>Number(row.dataset.newLeadProduct)));
    const terms=query.split(/\s+/);
    const matches=[...catalogIndex.values()].filter(product=>!added.has(product.id)&&terms.every(term=>searchKey([product.name,product.sku,product.brand].join(' ')).includes(term))).slice(0,10);
    results.innerHTML=matches.map(product=>ui`<div class="orderline"><span><strong>${esc(product.name)}</strong><br><small>${esc(product.sku)}</small></span>
      <button type="button" class="btn soft small" data-new-lead-add="${product.id}">Dodaj</button></div>`).join('')||ui`<p class="note">Nema novih proizvoda za ovu pretragu.</p>`;
  });
  document.addEventListener('click',event=>{
    const add=event.target.closest('[data-new-lead-add]');
    const remove=event.target.closest('[data-new-lead-remove]');
    if(remove){remove.closest('[data-new-lead-product]').remove();return}
    if(!add)return;
    const form=add.closest('#newlead');
    const id=Number(add.dataset.newLeadAdd);
    const product=findProduct(id);
    if(!product||form.querySelector(`[data-new-lead-product="${id}"]`))return;
    form.querySelector('[data-new-lead-products]').insertAdjacentHTML('beforeend',ui`<section class="card" style="padding:12px;margin:8px 0" data-new-lead-product="${id}">
      <strong>${esc(product.name)}</strong><small class="companysub">${esc(product.sku)}</small>
      <div class="partner-price-fields"><label class="field">Jed. cijena bez PDV-a (€)<input type="number" data-new-base min="0" max="999999" step="0.01" inputmode="decimal"></label>
      <label class="field">Rabat (%)<input type="number" data-new-discount min="0" max="100" step="0.01" inputmode="decimal" value="0"></label></div>
      <button type="button" class="btn soft small" data-new-lead-remove>Ukloni proizvod</button></section>`);
    form.querySelector('[data-new-lead-search]').value='';
    form.querySelector('[data-new-lead-results]').innerHTML='';
    form.querySelector('[data-new-lead-search]').focus();
  });
  const originalRead=crmReadLeadProfile;
  crmReadLeadProfile=function(data){
    const profile=originalRead(data);
    const form=document.querySelector('#newlead');
    if(!form)return profile;
    const usedProductIds=[];
    const productPricing={};
    for(const row of form.querySelectorAll('[data-new-lead-product]')){
      const id=Number(row.dataset.newLeadProduct);
      if(!findProduct(id))throw Error('Odabrani proizvod više nije u katalogu.');
      const terms=crmProductPricing.read(row.querySelector('[data-new-base]').value,row.querySelector('[data-new-discount]').value);
      if(!terms)throw Error('Provjeri cijenu i rabat odabranih proizvoda.');
      usedProductIds.push(id);
      if(terms.basePrice!==null)productPricing[id]={basePrice:terms.basePrice,discountRate:terms.discountRate};
    }
    return {...profile,usedProductIds,productPricing};
  };
})();
