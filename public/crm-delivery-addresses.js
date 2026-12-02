(()=>{
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 function addresses(record){const list=Array.isArray(record?.deliveryAddresses)?record.deliveryAddresses:[];const rows=list.filter(x=>x&&String(x.address||'').trim()).slice(0,10).map((x,i)=>({id:String(x.id||'location-'+i),label:String(x.label||'Lokacija '+(i+1)),address:String(x.address).trim()}));if(!rows.length&&record?.deliveryAddress?.trim())rows.push({id:'legacy',label:'Dostava 1',address:record.deliveryAddress.trim()});return rows}
 function read(form){const rows=[...form.querySelectorAll('[data-delivery-row]')].map(el=>({id:el.dataset.addressId||crmRecordId(),label:el.querySelector('[name=locationLabel]').value.trim(),address:el.querySelector('[name=locationAddress]').value.trim()}));if(rows.length>10)throw Error('Najviše 10 adresa dostave.');if(rows.some(x=>x.label&&!x.address))throw Error('Uz naziv lokacije upiši adresu.');return rows.filter(x=>x.address).map((x,i)=>({...x,label:x.label||'Lokacija '+(i+1)}))}
 function row(x={}){return ui`<div data-delivery-row data-address-id="${esc(x.id||'')}" style="padding:12px;border:1px solid #dce6f1;border-radius:10px;margin:10px 0"><label class="field">Naziv lokacije<input name="locationLabel" maxlength="100" value="${esc(x.label||'')}" placeholder="Praonica Zagreb"></label><label class="field">Puna adresa dostave<input name="locationAddress" maxlength="350" value="${esc(x.address||'')}" placeholder="Ulica i broj, poštanski broj, grad, država"></label><button type="button" class="btn soft small" data-delivery-remove>Ukloni lokaciju</button></div>`}
 function card(record){const list=addresses(record);return ui`<section class="card partner-card-section" data-delivery-card><div class="cardhead"><h2>Adrese dostave · ${list.length}/10</h2><button type="button" class="btn soft small" data-delivery-edit="${esc(record.id)}">Uredi adrese dostave</button></div>${list.map(x=>ui`<p><strong>${esc(x.label)}</strong><br>${esc(x.address)}</p>`).join('')||ui`<p class="note">Nema spremljenih adresa dostave.</p>`}</section>`}
 function fields(customerId,snapshot){const record=leads.find(x=>String(x.id)===String(customerId)),list=addresses(record),chosen=snapshot||list[0]||{label:'',address:''};const selected=list.find(x=>x.address===chosen.address);return ui`<fieldset id="order-delivery-fields"><legend>Adresa dostave</legend><label class="field">Odaberi lokaciju<select data-order-delivery><option value="custom" ${!selected?'selected':''}>Ručni unos / spremljena adresa dokumenta</option>${list.map((x,i)=>ui`<option value="${i}" ${selected===x?'selected':''}>${esc(x.label+' · '+x.address)}</option>`).join('')}</select></label><label class="field">Naziv lokacije<input name="shippingLabel" maxlength="100" value="${esc(chosen.label||'')}"></label><label class="field">Puna adresa dostave<textarea name="shippingAddress" maxlength="350" placeholder="Ulica i broj, poštanski broj, grad, država">${esc(chosen.address||'')}</textarea></label><p class="note">Adresa se sprema na dokument. Izmjena kartice kupca ne mijenja stare dokumente.</p></fieldset>`}
 function snapshot(values){const address=String(values.shippingAddress||'').trim(),label=String(values.shippingLabel||'').trim();return address?{label,address}:null}
 function summary(order){const x=order?.deliverySnapshot;return x?.address?ui`<section class="quote-print-note"><h3>Adresa dostave${x.label?' · '+esc(x.label):''}</h3><p>${esc(x.address)}</p></section>`:''}
 const previous=render;render=function(){previous();const root=document.querySelector('[data-partner-record]');if(!root)return;const record=leads.find(x=>String(x.id)===root.dataset.partnerRecord);if(record&&!root.querySelector('[data-delivery-card]'))root.querySelector('.partner-card-hero')?.insertAdjacentHTML('afterend',card(record))};
 document.addEventListener('click',e=>{const edit=e.target.closest('[data-delivery-edit]'),add=e.target.closest('[data-delivery-add]'),remove=e.target.closest('[data-delivery-remove]');if(edit){const record=leads.find(x=>String(x.id)===edit.dataset.deliveryEdit);if(!record)return;openOverlay(t("Adrese dostave ·")+" "+record.name,ui`<form id="delivery-locations" data-id="${esc(record.id)}"><p>Do 10 lokacija. Upiši punu adresu sa gradom i državom.</p><fieldset data-delivery-fields aria-label="Lokacije dostave" style="border:0;padding:0;margin:0;min-inline-size:0"><div data-delivery-rows>${(addresses(record).length?addresses(record):[{}]).map(row).join('')}</div><button class="btn soft small" type="button" data-delivery-add>Dodaj lokaciju</button></fieldset><p role="alert"></p><button type="submit" class="btn blue full">Spremi adrese</button></form>`,true)}if(add){const form=add.closest('form');if(form.querySelectorAll('[data-delivery-row]').length>=10){form.querySelector('[role=alert]').textContent=t("Najviše 10 lokacija.");return}form.querySelector('[data-delivery-rows]').insertAdjacentHTML('beforeend',row())}if(remove)remove.closest('[data-delivery-row]').remove()});
 document.addEventListener('submit', async event => {
   const form = event.target;
   if (form.id !== 'delivery-locations') return;
   event.preventDefault();

   const record = leads.find(item => String(item.id) === form.dataset.id);
   const submit = form.querySelector('button[type=submit]');
   if (!record || submit.disabled) return;

   const fields = form.querySelector('[data-delivery-fields]');
   const errorMessage = form.querySelector('[role=alert]');
   errorMessage.textContent = '';

   try {
     const list = read(form);
     submit.disabled = true;
     fields.disabled = true;
     record.deliveryAddresses = list;
     record.deliveryAddress = list[0]?.address || '';
     save();

     if (!await crmStore.flush()) {
       errorMessage.textContent = t("Spremanje adresa nije potvrđeno. Provjeri status spremanja.");
       return;
     }
     if (form.isConnected) {
       closeOverlay();
       crmRequestRender();
     }
     toast(t("Adrese dostave spremljene."));
   } catch (error) {
     errorMessage.textContent = t(error.message);
   } finally {
     fields.disabled = false;
     submit.disabled = false;
   }
 });
 document.addEventListener('change',e=>{if(!e.target.matches('[data-order-delivery]'))return;const form=e.target.closest('form'),record=leads.find(x=>String(x.id)===form.elements.customerId.value),location=addresses(record)[Number(e.target.value)];if(e.target.value==='custom'||!location)return;form.elements.shippingAddress.value=location.address;form.elements.shippingLabel.value=location.label});
 window.TractoDelivery={addresses,read,fields,snapshot,summary};
})();
