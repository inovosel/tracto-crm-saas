/* One-page PDF output for the Admin weekly sales archive. */
(() => {
  const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const glyphs=[
    ['č','ccaron'],['ć','cacute'],['đ','dcroat'],['š','scaron'],['ž','zcaron'],
    ['Č','Ccaron'],['Ć','Cacute'],['Đ','Dcroat'],['Š','Scaron'],['Ž','Zcaron'],['€','Euro'],['–','endash'],['—','emdash']
  ];
  const hex=(value,length=2)=>value.toString(16).padStart(length,'0');
  const codes=new Map(glyphs.map(([char],index)=>[char,index+128]));
  const encode=value=>[...String(value).replace(/[\u00a0\u202f]/gu,' ')].map(char=>{
    const code=char.charCodeAt(0);
    return hex(codes.get(char)??(code>=32&&code<127?code:63));
  }).join('');
  const euro=new Intl.NumberFormat('hr-HR',{style:'currency',currency:'EUR'});
  const percent=new Intl.NumberFormat('hr-HR',{style:'percent',maximumFractionDigits:1});
  const show=value=>value===null?'—':euro.format(value);

  window.crmWeeklySalesPdf=report=>{
    const ops=[];
    const rect=(x,y,w,h,color)=>ops.push(`${color} rg ${x} ${y} ${w} ${h} re f`);
    const text=(x,y,size,value,bold=false,color='0.09 0.17 0.26')=>
      ops.push(`BT /${bold?'F2':'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm <${encode(value)}> Tj ET`);
    rect(0,675,595,167,'0.07 0.16 0.27');
    rect(42,790,25,4,'0.25 0.81 0.56');
    text(42,763,14,'TRACTO CRM',true,'1 1 1');
    text(42,720,27,t('Tjedni izvještaj o prometu'),true,'1 1 1');
    text(42,694,12,report.period,false,'0.83 0.90 0.97');
    text(42,635,12,t('PROMET I TARGET FIRME'),true);
    text(42,612,10,t('Svi iznosi u eurima bez PDV-a.'));
    const rows=[
      [t('Ukupni promet'),show(report.total)],
      [t('Promet od postojećih kupaca'),show(report.existing)],
      [t('Promet od novih kupaca'),show(report.newSales)],
      [t('Tjedni target firme'),show(report.target)],
      [t('Ostvarenje prema targetu'),report.achievement===null?'—':percent.format(report.achievement/100)]
    ];
    rows.forEach(([label,value],index)=>{
      const y=571-index*47;
      rect(42,y-13,511,37,index%2===0?'0.94 0.96 0.98':'0.98 0.99 1');
      text(56,y,12,label);
      text(380,y,12,value,true);
    });
    text(42,303,10,t('Postojeći kupci = ukupni promet umanjen za promet od novih kupaca.'));
    if (report.newCount<report.sellerCount) text(42,283,10,
      window.TractoCrmLanguage?.current()==='en'
        ? `New-customer revenue: ${report.newCount} of ${report.sellerCount} seller entries recorded.`
        : `Promet novih kupaca: evidentirano ${report.newCount} od ${report.sellerCount} unosa prodavatelja.`);
    if (report.existing===null) text(42,263,10,t('Za izračun prometa postojećih kupaca potrebni su potpuni i usklađeni iznosi.'));
    text(42,240,10,t('Crtica označava nedostupan podatak.'));
    rect(42,75,511,1,'0.82 0.87 0.92');
    text(42,56,9,t('TRACTO d.o.o. | Tjedni izvještaj prodaje'),false,'0.28 0.38 0.49');

    const mapping=`/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (TRACTO) /Ordering (Latin) /Supplement 0 >> def
/CMapName /TractoLatin def
/CMapType 2 def
1 begincodespacerange
<00> <ff>
endcodespacerange
1 beginbfrange
<20> <7e> <0020>
endbfrange
${glyphs.length} beginbfchar
${glyphs.map(([char],index)=>`<${hex(index+128)}> <${hex(char.charCodeAt(0),4)}>`).join('\n')}
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
    const stream=content=>`<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
    const font=name=>`<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding
      << /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [128 ${glyphs.map(([,glyph])=>'/'+glyph).join(' ')}] >>
      /ToUnicode 7 0 R >>`;
    const objects=[
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
      font('Helvetica'),font('Helvetica-Bold'),stream(ops.join('\n')),stream(mapping)
    ];
    let pdf='%PDF-1.4\n';
    const offsets=objects.map((object,index)=>{
      const offset=pdf.length;
      pdf+=`${index+1} 0 obj\n${object}\nendobj\n`;
      return offset;
    });
    const xref=pdf.length;
    pdf+=`xref\n0 ${objects.length+1}\n0000000000 65535 f \n${offsets.map(offset=>String(offset).padStart(10,'0')+' 00000 n \n').join('')}`;
    pdf+=`trailer\n<< /Size ${objects.length+1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new Blob([pdf],{type:'application/pdf'});
  };
})();
