(() => {
  const info = document.getElementById('toast');
  const progress = document.getElementById('crm-save-progress');
  const issue = document.getElementById('crm-save-issue');
  let dismissInfo;

  function update(region, message) {
    const translated = window.TractoCrmLanguage?.text(message) ?? message;
    if (region.textContent!==translated) region.textContent=translated;
  }

  window.TractoNotifications = {
    show(message, kind = 'info') {
      info.dataset.kind=kind;
      update(info,String(message));
      clearTimeout(dismissInfo);
      dismissInfo=setTimeout(()=>update(info,''),kind==='error'?6000:3200);
    },
    save(message='', failed=false) {
      if (failed || !message) {
        update(progress,'');
        update(issue,message);
      } else if (!issue.textContent) {
        update(progress,message);
      }
    },
  };
})();
