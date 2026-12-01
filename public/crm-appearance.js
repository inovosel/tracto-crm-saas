(() => {
  const storageKey = 'tracto_crm_palette';
  const choices = [
    ['default', 'Zadana paleta instalacije'],
    ['tracto', 'TRACTO'],
    ['forest', 'Šumska'],
    ['indigo', 'Indigo'],
  ];
  const valid = value => choices.some(([name]) => name === value);
  let current = 'default';

  function apply(value) {
    current = valid(value) ? value : 'default';
    if (current === 'default') delete document.documentElement.dataset.crmPalette;
    else document.documentElement.dataset.crmPalette = current;
    for (const control of document.querySelectorAll('input[name="crm-palette"]')) {
      control.checked = control.value === current;
    }
  }

  try { apply(localStorage.getItem(storageKey)); } catch {}

  document.addEventListener('change', event => {
    const control = event.target;
    if (!control.matches('input[type="radio"][name="crm-palette"]') || !control.checked || !valid(control.value)) return;
    apply(control.value);
    try {
      if (current === 'default') localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, current);
    } catch {}
  });

  window.addEventListener('storage', event => {
    if (event.storageArea === localStorage && (event.key === storageKey || event.key === null)) apply(event.newValue);
  });

  function panel() {
    const language = window.TractoCrmLanguage;
    return `<section class="card partner-card-section" ${language.region()}>
      <fieldset class="crm-palette-field" aria-describedby="crm-palette-help">
        <legend>${language.span('Paleta boja')}</legend>
        <p class="note" id="crm-palette-help">${language.span('Paleta se primjenjuje odmah i pamti u ovom pregledniku.')}</p>
        <div class="crm-palette-options">
          ${choices.map(([value, name]) => `<label class="crm-palette-option">
            <span class="crm-palette-preview" data-palette-preview="${value}" aria-hidden="true"></span>
            <span class="crm-palette-option-label">
              <input type="radio" name="crm-palette" value="${value}" ${value === current ? 'checked' : ''}>
              ${language.span(name)}
            </span>
          </label>`).join('')}
        </div>
      </fieldset>
    </section>`;
  }

  window.TractoCrmAppearance = { panel };
})();
