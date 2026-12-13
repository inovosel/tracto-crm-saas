(() => {
  const mobile = matchMedia('(max-width: 760px)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const forcedColors = matchMedia('(forced-colors: active)');

  function navPosition(element, nav) {
    const box = element.getBoundingClientRect();
    const anchor = nav.getBoundingClientRect();
    return {x:box.left-anchor.left,y:box.top-anchor.top,width:box.width,height:box.height};
  }

  function rememberNavigation() {
    const scroller = document.querySelector('.crm-refresh .crm-sidebar-scroll');
    const nav = scroller?.querySelector('nav');
    const active = nav?.querySelector('.sidelink.active');
    return scroller && {
      scrollTop:scroller.scrollTop,
      href:active?.getAttribute('href'),
      position:active ? navPosition(nav.querySelector('.crm-nav-indicator') || active,nav) : null,
    };
  }

  function restoreNavigation(previous) {
    if (mobile.matches) return;
    const scroller = document.querySelector('.crm-refresh .crm-sidebar-scroll');
    if (!scroller || !previous) return;
    scroller.scrollTop = previous.scrollTop;
    const nav = scroller.querySelector('nav');
    const active = nav?.querySelector('.sidelink.active');
    if (!active) return;
    const panel = scroller.getBoundingClientRect();
    const selected = active.getBoundingClientRect();
    if (selected.top < panel.top) scroller.scrollTop += selected.top-panel.top;
    else if (selected.bottom > panel.bottom) scroller.scrollTop += selected.bottom-panel.bottom;
    const from = previous.position;
    const to = navPosition(active,nav);
    if (!from?.width || !from.height || !to.width || !to.height ||
        previous.href===active.getAttribute('href') || reducedMotion.matches || forcedColors.matches ||
        typeof Element.prototype.animate!=='function') return;

    const indicator = document.createElement('span');
    indicator.className = 'crm-nav-indicator';
    indicator.setAttribute('aria-hidden','true');
    Object.assign(indicator.style,{left:to.x+'px',top:to.y+'px',width:to.width+'px',height:to.height+'px'});
    nav.append(indicator);
    nav.dataset.crmNavSliding = '';
    const movement = indicator.animate([
      {transform:`translate(${from.x-to.x}px, ${from.y-to.y}px) scale(${from.width/to.width}, ${from.height/to.height})`},
      {transform:'none'},
    ],{duration:220,easing:'cubic-bezier(.2,.8,.2,1)'});
    movement.onfinish = () => {
      indicator.remove();
      delete nav.dataset.crmNavSliding;
    };
  }

  // Keep the summary in view when the previous accordion section closes.
  function revealInSidebar(item) {
    const scroller = item?.closest('.crm-sidebar-scroll');
    if (!scroller?.isConnected) return;
    const panel = scroller.getBoundingClientRect();
    const top = panel.top + (mobile.matches ? scroller.querySelector('.crm-sidebar-header').offsetHeight : 0);
    const box = item.getBoundingClientRect();
    if (box.top < top || box.height > panel.bottom-top) scroller.scrollTop += box.top-top;
    else if (box.bottom > panel.bottom) scroller.scrollTop += box.bottom-panel.bottom;
  }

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

  window.TractoCrmNavigation = { focusPage, rememberNavigation, restoreNavigation };

  document.addEventListener('click',event=>{
    if (event.target.closest('[data-crm-skip]')) {
      event.preventDefault();
      document.getElementById('crm-main').focus();
      return;
    }
    const summary = event.target.closest('.crm-nav-group > summary');
    if (summary) {
      requestAnimationFrame(()=>revealInSidebar(summary.parentElement));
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
      revealInSidebar(sidebar.querySelector('[aria-current="page"]'));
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
