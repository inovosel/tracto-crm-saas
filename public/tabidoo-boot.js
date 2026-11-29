/* Source snapshot stays immutable; browser edits are stored separately and merged by source ID. */
(()=>{
 const d=window.TRACTO_TABIDOO;if(!d)return;
 window.TRACTO_CONTACTED_PARTNERS=new Set(d.activities.filter(x=>x.partnerId&&x.raw.Status==='završen').map(x=>x.partnerId));
 const group=(rows)=>{const m=new Map();for(const r of rows){const arr=m.get(r.partnerId)||[];arr.push(r);m.set(r.partnerId,arr)}return m};
 const cs=group(d.contacts),bs=group(d.branches),as=group(d.activities);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Zagreb',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const day=s=>/^\d{4}-\d{2}-\d{2}/.test(s||'')?s.slice(0,10):'';
 window.TRACTO_IMPORTED_LEADS=d.partners.map(p=>{const r=p.raw,contacts=cs.get(p.id)||[],branches=bs.get(p.id)||[],acts=as.get(p.id)||[],open=acts.filter(x=>['aktivan','određen'].includes(x.raw.Status)).sort((a,b)=>(a.raw.Start||'9999').localeCompare(b.raw.Start||'9999')),next=open[0],date=day(next?.raw.Start),last=[...acts].sort((a,b)=>(b.raw.Start||'').localeCompare(a.raw.Start||''))[0],c=contacts[0]?.raw||{},segments=[...new Set(branches.map(x=>x.raw.Djelatnosti).filter(Boolean))],statuses=[...new Set(branches.map(x=>x.raw.Stat).filter(Boolean))],buying=statuses.some(s=>['kupuje sve','kupuje dio'].includes(s)),zone=next?.raw['Zona Klijenta']||branches.find(x=>x.raw.ZN)?.raw.ZN||'',region=branches.find(x=>x.raw.Mjesto)?.raw.Mjesto||'Nije uneseno';return {id:1000000+Number(p.id),tabidooId:p.id,name:r['Naziv poduzeća'],person:c['Ime i prezime']||branches.find(x=>x.raw.Kontakt)?.raw.Kontakt||'',segment:segments.some(s=>/horeca/i.test(s))?'HoReCa':segments.some(s=>/praonica/i.test(s))?'Autopraonica':segments.some(s=>/servis/i.test(s))?'Servis':segments[0]||'Nije uneseno',region,zone,priority:open.length?(date&&date<=today?'Visok':date&&date>new Date(new Date(today+'T12:00:00').getTime()+7*86400000).toISOString().slice(0,10)?'Nizak':'Srednji'):'Nije određen',reason:next?`${next.raw['tip kontakta']||'Kontakt'} · ${next.raw.Start||'Termin nije upisan'} · ${next.raw['Opis komunikacije']||'Bez opisa'}${open.length>1?' · '+open.length+' otvorenih aktivnosti':''}`:'Nema otvorene aktivnosti u uvozu. Procijenite sljedeći korak.',status:buying?'Kupac':statuses.length?'Potencijalni':'Nije određeno',sourceStatuses:statuses,sourceSegments:segments,last:last?.raw.Start||'Nema aktivnosti',phone:c['mob/tel_1:']||r['Telefon/Fax']||'',email:c['e-mail']||r['eMail adresa']||'',revenue:0,qualified:0,done:!open.length,nextDate:date||null,sourceTaskId:next?.id||null,openActivityCount:open.length,history:acts.slice().sort((a,b)=>(b.raw.Start||'').localeCompare(a.raw.Start||'')).slice(0,12).map(a=>`${a.raw.Start} · ${a.raw['tip kontakta']} · ${a.raw['Opis komunikacije']}`)}});
 try{
 const key='tracto_demo_leads',old=JSON.parse(crmStore.getItem(key)||'null'),version=crmStore.getItem('tracto_tabidoo_version');
 if(version!==d.version){
  if(old&&!crmStore.getItem('tracto_before_tabidoo_leads'))crmStore.setItem('tracto_before_tabidoo_leads',JSON.stringify(old));
  const byId=new Map((old||[]).filter(x=>x.tabidooId).map(x=>[x.tabidooId,x]));
  const merged=window.TRACTO_IMPORTED_LEADS.map(x=>byId.has(x.tabidooId)?{...x,...byId.get(x.tabidooId)}:x);
  const demoNames=new Set(['Auto Clean Zagreb','Hotel Bellevue','Eco Wash','Restoran Niva','Adriatic Servis','Wash Pro']);
  const local=(old||[]).filter(x=>!x.tabidooId&&!(x.id<=6&&demoNames.has(x.name)));
  crmStore.setItem(key,JSON.stringify([...merged,...local]));crmStore.setItem('tracto_tabidoo_version',d.version);
 }
 }catch(e){window.TRACTO_IMPORT_STORAGE_ERROR=true;}
})();
