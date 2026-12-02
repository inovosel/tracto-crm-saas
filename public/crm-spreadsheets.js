(() => {
  let loading;
  let exporting;
  let partnerExport;
  const partnerFiles={
    leads:{filename:'tracto-potencijalni-kupci',sheetName:'Potencijalni kupci'},
    clients:{filename:'tracto-kupci',sheetName:'Kupci'},
    directory:{filename:'tracto-partneri',sheetName:'Partneri'},
  };

  function load() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    if (!loading) {
      loading = new Promise((resolve,reject)=>{
        const script = document.createElement('script');
        script.src = '/crm-xlsx.min.js';
        script.onload = () => window.XLSX ? resolve(window.XLSX) : reject(new Error('Excel alat nije dostupan.'));
        script.onerror = () => {
          script.remove();
          reject(new Error('Excel alat se nije mogao učitati.'));
        };
        document.head.append(script);
      }).catch(error=>{
        loading = undefined;
        throw error;
      });
    }
    return loading;
  }

  function catalogRows(products) {
    const headers = ['Šifra','Naziv','Brend','Program','Podkategorija','Jedinica mjere','Cijena (EUR)'];
    const rows = products.flatMap(product=>{
      const variants = product.variants?.length ? product.variants : [product];
      return variants.map(variant=>{
        const price = Object.hasOwn(variant,'price') ? variant.price : product.price;
        return [
          variant.sku ?? product.sku, variant.name ?? product.name, variant.brand ?? product.brand,
          variant.cat ?? product.cat, variant.subcategory ?? product.subcategory, variant.unit ?? product.unit,
        ].map(value=>String(value??'')).concat(Number.isFinite(price)?price:null);
      });
    });
    return [headers,...rows];
  }

  function partnerRows(records, sourceTaxId = () => '') {
    const headers=['Naziv tvrtke','OIB','Kontakt osoba','E-mail','Telefon','Grad','Država',
      'Program','Skupina','Vlasnik zapisa','Status'];
    return [headers,...records.map(record=>[
      record.name, record.oib || sourceTaxId(record), record.person, record.email, record.phone,
      record.region, record.country, record.program, record.customerGroup || record.segment,
      window.crmSellerName?.(record.sellerId), record.status,
    ].map(value=>String(value??'')))];
  }

  function partnerPanel(records, scope, sourceTaxId) {
    partnerExport={records,scope,sourceTaxId};
    return `<div data-crm-partner-export="${scope}">${exportPanel('Izvoz partnera',
      'Datoteka uključuje sve retke koji odgovaraju aktivnim filtrima, uključujući ostale stranice popisa.', true)}</div>`;
  }

  function downloadPartners(button) {
    const scope=button.closest('[data-crm-partner-export]').dataset.crmPartnerExport;
    if (partnerExport?.scope!==scope) return;
    const {records,sourceTaxId}=partnerExport;
    return download(button,partnerRows(records,sourceTaxId),{
      ...partnerFiles[scope],reportKind:'partners',localized:true,widths:[36,18,26,32,20,20,12,16,28,25,18],
    });
  }

  function csvCell(value) {
    let text = typeof value==='number' ? String(value).replace('.',',') : String(value??'');
    if (typeof value==='string' && (/^[\t\r\n]/u.test(text) || /^[=+@\-＝＋－＠]/u.test(text.trimStart()))) {
      text = '\t'+text;
    }
    return '"'+text.replaceAll('"','""')+'"';
  }

  function csv(rows) {
    return '\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';
  }

  function readWorkbook(excel, bytes, filename) {
    const options = {cellFormula:false,cellHTML:false};
    if (/\.(csv|tsv)$/i.test(filename)) {
      let text;
      try {
        text = new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      } catch {
        return excel.read(bytes,{...options,type:'array'});
      }
      return excel.read(text,{...options,type:'string',raw:true});
    }
    return excel.read(bytes,{...options,type:'array'});
  }

  function workbook(excel, rows, {sheetName, widths}) {
    const sheet = excel.utils.aoa_to_sheet(rows);
    sheet['!cols'] = widths.map(wch=>({wch}));
    const book = excel.utils.book_new();
    excel.utils.book_append_sheet(book,sheet,sheetName);
    return excel.write(book,{bookType:'xlsx',type:'array'});
  }

  function importCommit(updateStatus, onSaved) {
    let pending;
    let saving = false;

    return {
      get locked() { return Boolean(pending); },
      get saving() { return saving; },
      async confirm(prepare) {
        if (saving) return;
        if (!pending) {
          try {
            const batch = prepare();
            if (!batch) return;
            batch.write();
            pending = {added:batch.added,updated:batch.updated};
          } catch {
            updateStatus('Uvoz se trenutačno ne može pripremiti za spremanje.');
            return;
          }
        }

        saving = true;
        updateStatus('Spremam uvoz…');
        let confirmed;
        try {
          confirmed = await crmStore.flush();
        } catch {
          confirmed = false;
        } finally {
          saving = false;
        }

        if (!confirmed) {
          updateStatus('Spremanje uvoza nije potvrđeno. Ponovi spremanje ili provjeri obavijest prije ponovnog učitavanja.');
          return;
        }
        const batch = pending;
        pending = undefined;
        onSaved(batch);
      },
    };
  }

  function exportPanel(title, help, localized=false) {
    const text = label => localized ? (window.TractoCrmLanguage?.text(label) ?? label) : label;
    return `<details class="crm-sheet-export">
      <summary>${esc(text(title))}</summary>
      <p>${esc(text(help))}</p>
      <div class="crm-sheet-export-actions">
        <button type="button" class="btn soft small" data-crm-sheet-export="xlsx">${esc(text('Preuzmi Excel'))}</button>
        <button type="button" class="btn soft small" data-crm-sheet-export="csv">${esc(text('Preuzmi CSV'))}</button>
      </div>
      <p role="status" aria-atomic="true" data-crm-sheet-export-status></p>
    </details>`;
  }

  async function download(button, rows, options) {
    if (exporting) return;
    const panel = button.closest('.crm-sheet-export');
    const feedback = panel.querySelector('[data-crm-sheet-export-status]');
    const language = options.localized ? window.TractoCrmLanguage : null;
    const text = label => language?.text(label) ?? label;
    const count = rows.length - 1;
    if (!count) {
      feedback.textContent = text('Nema redaka za izvoz. Promijeni filtre i pokušaj ponovno.');
      return;
    }

    exporting = true;
    const actions = panel.querySelectorAll('[data-crm-sheet-export]');
    for (const action of actions) action.setAttribute('aria-disabled','true');
    feedback.textContent = text('Priprema datoteke…');
    try {
      const format = button.dataset.crmSheetExport;
      const content = format==='xlsx' ? workbook(await load(),rows,options) : csv(rows);
      const type = format==='xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'text/csv;charset=utf-8';
      const recorded = !options.reportKind || await recordExport(options.reportKind,format,count);
      const url = URL.createObjectURL(new Blob([content],{type}));
      const link = Object.assign(document.createElement('a'),{href:url,download:`${options.filename}.${format}`});
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      const ready = count===1 ? text('Datoteka s jednim retkom je pripremljena.')
        : language?.current()==='en' ? `The file with ${count} rows is ready.` : `Datoteka s ${count} redaka je pripremljena.`;
      feedback.textContent = recorded ? ready : ready+' '+text('Evidencija izvoza na poslužitelju nije potvrđena.');
    } catch {
      feedback.textContent = text('Izvoz nije uspio. Pokušaj ponovno.');
    } finally {
      exporting = false;
      for (const action of actions) action.removeAttribute('aria-disabled');
    }
  }

  async function recordExport(kind,format,rowCount) {
    try {
      const response = await fetch('/api/crm/exports/report',{
        method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',
        body:JSON.stringify({kind,format,rowCount}),signal:AbortSignal.timeout(2500),
      });
      return response.status===204;
    } catch {
      return false;
    }
  }

  window.TractoSpreadsheets = {load,catalogRows,partnerRows,partnerPanel,downloadPartners,csv,workbook,readWorkbook,importCommit,exportPanel,download};
})();
