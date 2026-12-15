(() => {
  const tr=(hr,en)=>TractoCrmLanguage.current()==='en'?en:hr;
  const key=window.crmCartScope?'tracto_crm_cart_v1_'+window.crmCartScope:null;
  const max=999999;
  const valid=n=>Number.isFinite(n)&&n>=0.001&&n<=max&&Number(n.toFixed(3))===n;
  const qty=n=>Number(n).toLocaleString(tr('hr-HR','en-IE'),{maximumFractionDigits:3});
  const price=p=>Number.isFinite(p?.price)&&p.price>=0?Math.round((p.price+Number.EPSILON)*100)/100:null;
  const amount=(p,n)=>price(p)==null?null:Math.round(price(p)*n*100)/100;
  const rows=new Map();
  function load(){
    const saved=key?readStore(key,[]):[];
    rows.clear();
    if(Array.isArray(saved))for(const item of saved){
      if(Number.isSafeInteger(item?.id)&&valid(item.qty))rows.set(item.id,item.qty);
    }
  }
  load();
  const badgeLabel=()=>tr('Košarica · broj artikala: ','Cart · distinct items: ')+rows.size;
  function button(){
    return `<button type="button" class="crm-cart-trigger" data-basket="open" aria-haspopup="dialog" aria-label="${badgeLabel()}">
      ${icon('cart')}<b aria-hidden="true">${rows.size}</b></button>`;
  }
  const action=(id,cmd,label,content)=>`<button type="button" data-basket="${cmd}" data-id="${id}" aria-label="${esc(label)}">${content}</button>`;
  function stepper(p,n){
    const name=' · '+p.name;
    return `<div class="basket-step">
      ${action(p.id,'less',tr('Smanji količinu','Decrease quantity')+name,'−')}
      <input type="number" inputmode="decimal" min="0.001" max="${max}" step="0.001" required data-basket-qty="${p.id}" value="${n}" aria-label="${esc(tr('Količina','Quantity')+name)}">
      ${action(p.id,'more',tr('Povećaj količinu','Increase quantity')+name,'+')}
    </div>`;
  }
  function card(p){
    if(p.variants?.length>1)return null;
    const n=rows.get(p.id);
    return `<div class="basket-card" data-basket-card="${p.id}">${n?stepper(p,n):
      action(p.id,'add',tr('Dodaj u košaricu','Add to cart')+' · '+p.name,'<span aria-hidden="true">+</span> '+tr('Dodaj','Add'))}</div>`;
  }
  function variant(){
    return `<div class="basket-variant"><label class="field">${tr('Količina','Quantity')}
      <input type="number" id="basket-variant-qty" inputmode="decimal" min="0.001" max="${max}" step="0.001" value="1" required></label>
      <button type="button" class="btn blue" data-basket="variant">${tr('Dodaj u košaricu','Add to cart')}</button></div>`;
  }
  function update(){
    for(const node of document.querySelectorAll('.crm-cart-trigger')){
      node.setAttribute('aria-label',badgeLabel());
      node.querySelector('b').textContent=rows.size;
    }
    for(const node of document.querySelectorAll('[data-basket-card]')){
      const id=Number(node.dataset.basketCard),n=rows.get(id);
      const input=node.querySelector('input');
      if(Boolean(input)!==Boolean(n)){
        const focused=node.contains(document.activeElement);
        node.outerHTML=card(findProduct(id));
        if(focused)document.querySelector(`[data-basket-card="${id}"] [data-basket="${n?'more':'add'}"]`)?.focus({preventScroll:true});
      }else if(input)input.value=n;
    }
    for(const [id,n] of rows){
      const line=document.querySelector(`[data-basket-line="${id}"]`);
      if(!line)continue;
      const p=findProduct(id);
      if(!p)continue;
      line.querySelector('input').value=n;
      line.querySelector('strong').textContent=amount(p,n)==null?tr('Na upit','On request'):money(amount(p,n));
    }
    const total=document.querySelector('[data-basket-total]');
    if(total)total.textContent=sumLabel();
  }
  function persist(){
    try{
      if(key)crmStore.setItem(key,JSON.stringify([...rows].map(([id,qty])=>({id,qty}))));
    }catch{toast(tr('Košarica se čuva samo do osvježavanja stranice.','Cart will only last until reload.'),'error')}
    update();
  }
  function set(id,n){
    if(!findProduct(id)||!valid(n)){
      toast(tr('Upiši količinu od 0,001 do 999999, s najviše tri decimale.','Enter 0.001 to 999999 with up to three decimals.'),'error');
      return false;
    }
    rows.set(id,n);
    persist();
    return true;
  }
  function add(id,delta=1){
    const p=findProduct(id);
    if(!p||!valid(delta)||!set(id,Number(((rows.get(id)||0)+delta).toFixed(3))))return false;
    toast(tr('Dodano u košaricu','Added to cart')+' · '+p.name+' × '+qty(delta));
    if(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches){
      for(const target of document.querySelectorAll(`.crm-cart-trigger, [data-basket-card="${id}"]`)){
        target.animate?.([{transform:'scale(1)'},{transform:'scale(1.09)'},{transform:'scale(1)'}],{duration:320,easing:'ease-out'});
      }
    }
    return true;
  }
  function sumLabel(){
    let cents=0;
    for(const [id,n] of rows){
      const p=findProduct(id);
      if(!p||price(p)==null)return tr('Na upit','On request');
      cents+=Math.round(amount(p,n)*100);
    }
    return money(cents/100);
  }
  function show(){
    const title=tr('Košarica','Cart')+' ('+rows.size+')';
    if(!rows.size)return openOverlay(title,`<div class="basket-empty">${icon('cart')}<h3>${tr('Košarica je prazna','Your cart is empty')}</h3>
      <button class="btn soft" data-action="close">${tr('Nastavi pregled','Continue browsing')}</button></div>`);
    const lines=[...rows].map(([id,n])=>{
      const p=findProduct(id);
      const remove=action(id,'remove',tr('Ukloni','Remove')+' · '+(p?.name||id),'×');
      if(!p)return `<div class="basket-line">${tr('Artikl nije dostupan','Item unavailable')} #${id} ${remove}</div>`;
      const photo=catalogPhoto(p);
      return `<article class="basket-line" data-basket-line="${id}">
        ${photo?`<img alt="" src="${esc(photo)}">`:icon('box')}
        <div><h3>${esc(p.name)}</h3><small>${esc(p.sku||'')}${price(p)!=null?' · '+money(price(p)):''}${p.unit?' / '+esc(p.unit):''}</small></div>
        ${remove}<div class="basket-line-foot">${stepper(p,n)}<strong>${amount(p,n)==null?tr('Na upit','On request'):money(amount(p,n))}</strong></div>
      </article>`;
    }).join('');
    const invalid=rows.size>100||[...rows.keys()].some(id=>!findProduct(id));
    openOverlay(title,`<div class="basket-body"><div class="basket-top">
      <button type="button" data-basket="clear">${tr('Isprazni košaricu','Clear cart')}</button></div>
      ${lines}</div><div class="basket-summary">
      <div><span>${tr('Ukupno bez PDV-a','Total excl. VAT')}</span><strong data-basket-total>${sumLabel()}</strong></div>
      <p class="note">${invalid?tr('Odaberi do 100 dostupnih artikala.','Select up to 100 available items.'):
        tr('Cijene i rabate kupca možeš provjeriti u nacrtu.','Review customer prices and discounts in the draft.')}</p>
      <button type="button" class="btn blue full" data-basket="quote" ${invalid?'disabled':''}>${tr('Izradi novu ponudu','Create new quote')} →</button>
      <button type="button" class="btn soft full" data-action="close">${tr('Nastavi pregled','Continue browsing')}</button></div>`);
  }
  document.addEventListener('change',event=>{
    const input=event.target;
    if(!input.matches('[data-basket-qty]'))return;
    const id=Number(input.dataset.basketQty);
    if(!set(id,input.valueAsNumber))input.value=rows.get(id);
  });
  document.addEventListener('keydown',event=>{
    if(event.key==='Enter'&&event.target.matches('[data-basket-qty]')){event.preventDefault();event.target.blur()}
  });
  document.addEventListener('click',event=>{
    const el=event.target.closest('[data-basket]');
    if(!el)return;
    const cmd=el.dataset.basket,id=Number(el.dataset.id);
    if(cmd==='open')return show();
    if(cmd==='add')return add(id);
    if(cmd==='variant'){
      const input=document.getElementById('basket-variant-qty');
      if(input.reportValidity()&&add(Number(document.getElementById('product-variant').value),input.valueAsNumber))closeOverlay();
      return;
    }
    if(cmd==='quote'){
      const lines=[...rows].map(([id,qty])=>({id,qty,catalogPrice:price(findProduct(id))}));
      return window.crmQuoteFromCart(lines);
    }
    if(cmd==='clear'){
      if(!window.confirm(tr('Ukloniti sve artikle iz košarice?','Remove all items from the cart?')))return;
      rows.clear();persist();show();return;
    }
    const n=rows.get(id);
    if(cmd==='more')return add(id);
    if(cmd==='less'&&n>1)return set(id,Number((n-1).toFixed(3)));
    if(cmd==='less'||cmd==='remove'){
      const inDrawer=Boolean(el.closest('.basket-body'));
      rows.delete(id);persist();
      if(inDrawer){
        const drawer=el.closest('.drawer');
        const top=drawer.scrollTop;
        const sibling=el.closest('.basket-line').nextElementSibling||el.closest('.basket-line').previousElementSibling;
        const focusId=sibling?.querySelector('[data-basket=remove]')?.dataset.id;
        show();
        const next=document.querySelector('#overlay .drawer');
        next.scrollTop=top;
        next.querySelector(focusId?`[data-basket="remove"][data-id="${focusId}"]`:'.basket-empty button')?.focus({preventScroll:true});
      }
      toast(tr('Artikl uklonjen iz košarice','Item removed from cart'));
    }
  });
  window.addEventListener('storage',e=>{
    if(!key||e.key!==key)return;
    load();update();
    if(document.querySelector('.basket-body,.basket-empty'))show();
  });
  window.TractoCart={hasItems:()=>rows.size>0,button,card,variant,add,complete(original,items){
    for(const {id,qty} of original)if(rows.get(id)===qty&&items.some(item=>item.productId===id))rows.delete(id);
    persist();
  }};
})();
