(() => {
  const mobile = matchMedia('(max-width: 760px)');
  function focusPage() {
    const route = location.hash;
    if (!/^#crm(?:\/|$)/.test(route)) return;
    requestAnimationFrame(()=>{
      if (location.hash!==route || document.querySelector('dialog[open]')) return;
      const target = document.querySelector('#crm-main h1') || document.getElementById('crm-main');
      if (!target) return;
      target.tabIndex = -1;
      target.focus({preventScroll:true});
    });
  }

  window.TractoCrmNavigation = { focusPage };

  document.addEventListener('click',event=>{
    if (event.target.closest('[data-crm-skip]')) {
      event.preventDefault();
      document.getElementById('crm-main').focus();
      return;
    }
    const trigger = event.target.closest('[data-crm-nav-open]');
    if(trigger) {
      const layout = trigger.closest('.crm-refresh');
      const dialog = layout.querySelector('.crm-nav-dialog');
      if(!mobile.matches||dialog.open) return;
      const sidebar = layout.querySelector('.sidebar');
      dialog.append(sidebar);
      trigger.focus({preventScroll:true});
      dialog.showModal();
      trigger.setAttribute('aria-expanded','true');
      dialog.addEventListener('close',()=>{
        if(dialog.open||!layout.isConnected) return;
        layout.prepend(sidebar);
        trigger.setAttribute('aria-expanded','false');
      },{once:true});
      return;
    }

    const dialog = event.target.closest('.crm-nav-dialog[open]');
    if(!dialog) return;
    if(event.target===dialog||event.target.closest('[data-crm-nav-close]')) {
      dialog.close();
      return;
    }

    const link = event.target.closest('a[href^="#crm"]');
    if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey) return;
    dialog.close();
  });

  window.addEventListener('hashchange',()=>{
    document.querySelector('.crm-nav-dialog[open]')?.close();
    focusPage();
  });

  mobile.addEventListener('change',()=>{
    if(!mobile.matches) document.querySelector('.crm-nav-dialog[open]')?.close();
  });
})();
