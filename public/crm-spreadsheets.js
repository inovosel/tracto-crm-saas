(() => {
  let loading;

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

  function workbook(excel, rows) {
    const sheet = excel.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [18,48,20,14,24,16,14].map(wch=>({wch}));
    const book = excel.utils.book_new();
    excel.utils.book_append_sheet(book,sheet,'Artikli');
    return excel.write(book,{bookType:'xlsx',type:'array'});
  }

  window.TractoSpreadsheets = {load,catalogRows,csv,workbook,readWorkbook};
})();
