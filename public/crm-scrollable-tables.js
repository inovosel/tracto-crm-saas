(() => {
  const selector = '.tablewrap, .team-trend-scroll';
  const marker = 'data-crm-keyboard-scroll';
  const roots = [document.getElementById('app'), document.getElementById('overlay')];
  const observed = new Set();
  let frame = 0;

  function scheduleRefresh() {
    if (!frame) frame = requestAnimationFrame(refresh);
  }

  const resize = new ResizeObserver(scheduleRefresh);

  function refresh() {
    frame = 0;
    const elements = new Set();
    for (const root of roots) {
      for (const wrapper of root.querySelectorAll(selector)) {
        const table = wrapper.querySelector(':scope > table');
        if (table) {
          elements.add(wrapper);
          elements.add(table);
          updateFocus(wrapper, table);
        }
      }
    }
    for (const element of observed) {
      if (!elements.has(element)) {
        resize.unobserve(element);
        observed.delete(element);
      }
    }
    for (const element of elements) {
      if (!observed.has(element)) {
        resize.observe(element);
        observed.add(element);
      }
    }
  }

  function updateFocus(wrapper, table) {
    const managed = wrapper.hasAttribute(marker);
    if (!managed && wrapper.matches('[tabindex], [role], [aria-label], [aria-labelledby]')) return;

    const scrollable = wrapper.clientWidth > 0 && wrapper.scrollWidth > wrapper.clientWidth
      && ['auto', 'scroll'].includes(getComputedStyle(wrapper).overflowX);
    if (scrollable) {
      const label = window.TractoCrmLanguage.text('Vodoravno pomicanje tablice');
      const heading = wrapper.closest('details, section, article')
        ?.querySelector(':scope > summary, :scope > h2, :scope > h3');
      const name = table.getAttribute('aria-label') || table.caption?.textContent.trim()
        || heading?.textContent.trim();
      wrapper.tabIndex = 0;
      wrapper.setAttribute('role', 'region');
      wrapper.setAttribute('aria-label', name ? label + ' — ' + name : label);
      wrapper.setAttribute(marker, '');
    } else if (managed) {
      for (const attribute of [marker, 'tabindex', 'role', 'aria-label']) wrapper.removeAttribute(attribute);
    }
  }

  const mutation = new MutationObserver(scheduleRefresh);
  for (const root of roots) mutation.observe(root, {childList:true, subtree:true});
  scheduleRefresh();
})();
