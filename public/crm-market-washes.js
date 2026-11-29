/* The market layer merges public locations with CRM records at display time. */
(() => {
  const codes = new Set(['HR','SI','HU']);
  const patterns = [
    ['Samoposlužne autopraonice',/samoposlu|self.?serv|onkiszolgalo/],
    ['Ručne autopraonice',/rucn|hand.?wash|kezi/],
    ['Automatske autopraonice',/automat|roll.?over|gantry/],
    ['Tunelske autopraonice',/tunel|tunnel|conveyor/],
    ['Auto detailing',/detail|autokozmetik/],
    ['Pranje kamiona i autobusa',/pranje kamion|truck.?wash|kamionmos/],
    ['Mobilno pranje vozila',/mobilno pranje|mobile.?wash/]
  ];
  const unknown = 'Vrsta za provjeru';
  const types = [...patterns.map(([name])=>name),unknown];
  const normalize = value => String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase();
  const clean = value => normalize(value).replace(/\b(?:j\.?d\.?o\.?o\.?|d\.?o\.?o\.?|kft\.?)$/u,'').replace(/[^\p{L}\p{N}]+/gu,'');
  const classify = values => {
    const description=normalize(values.filter(Boolean).join(' '));
    const result=patterns.filter(([,pattern])=>pattern.test(description)).map(([name])=>name);
    return result.length ? result : /praonic|car.?wash|automoso|pranje vozila/.test(description)?[unknown]:[];
  };
  const get = async file => {
    const response=await fetch('/'+file);
    if (!response.ok) throw Error(file);
    return response.json();
  };
  const regions = new Map(TractoRegions.entries.map(entry=>[entry.id,entry]));
  let sources;
  let loading;
  let missing = 0;
  let previousRecords;
  let merged;
  let signatures;

  function locate(country, point) {
    if (!point) return '';
    const [lat,lon]=point;
    const x=(lon-13)*65,y=(49-lat)*94;
    for (const shape of [...window.TRACTO_MARKET_SHAPES].reverse()) {
      const [left,top,right,bottom]=shape.bounds;
      if (shape.country!==country||x<left||x>right||y<top||y>bottom) continue;
      if (!shape.rings) shape.rings=shape.path.slice(1).split('ZM').map(ring=>ring.replace(/Z$/,'').split('L').map(vertex=>vertex.split(',').map(Number)));
      let inside=false;
      for (const ring of shape.rings) {
        for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
          const [ax,ay]=ring[i],[bx,by]=ring[j];
          if ((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
        }
      }
      if (inside) return shape.id;
    }
    return '';
  }

  function buildExternal(files,coordinates) {
    return files.flatMap(file=>(file?.companies||[]).flatMap(company=>{
      const {country,name,city}=company;
      if (!codes.has(country)||!name) return [];
      const companyTypes=classify([company.activity,name]);
      if (!companyTypes.length && !company.locations?.length) return [];
      const locations=company.locations?.length ? company.locations : [{label:city,url:company.references?.[0]?.url}];
      return locations.flatMap(location=>{
        const type=classify(location.types?.length?location.types:[...companyTypes,company.activity]);
        if (!type.length&&!companyTypes.length) return [];
        const [place,street] = (location.label||'').split(' · ');
        const locality=location.city || (street?place:city) || '';
        const address=location.address || street || '';
        const point=location.point || coordinates[location.key];
        const exact=point?.[2]&&Number.isFinite(point[0])&&Number.isFinite(point[1])?point:null;
        const area=locate(country,exact) || TractoRegions.territory({country,region:locality});
        return [{country,name,city:locality,address,key:location.key,area,point:exact,
          aliases:company.aliases||[],types:type.length?type:companyTypes,url:location.url||company.references?.[0]?.url}];
      });
    }));
  }

  function load(callback) {
    if (sources || loading) return;
    const files=['crm-prospect-wash-osm-extra.json','crm-prospect-osm.json','crm-prospect-regional-osm.json',
      'crm-prospect-wash-more.json','crm-prospect-wash-web.json','crm-prospect-web.json','crm-prospect-registry.json',
      'crm-prospect-map-coordinates.json'];
    loading=Promise.allSettled(files.map(get)).then(results=>{
      const values=results.map(result=>result.status==='fulfilled'?result.value:null);
      missing=values.filter(value=>!value).length;
      sources=buildExternal(values.slice(0,-1),values.at(-1)?.coordinates||{});
      callback();
    });
  }

  function fromCrm(records) {
    const branches=new Map();
    for (const entry of window.TRACTO_TABIDOO?.branches||[]) {
      if (!entry.partnerId) continue;
      const list=branches.get(String(entry.partnerId))||[];
      list.push(entry.raw);
      branches.set(String(entry.partnerId),list);
    }
    return records.flatMap(record=>{
      const ownTypes=classify([record.customerGroup,record.segment,record.businessActivities,...(record.sourceSegments||[]),record.name]);
      const territory=TractoRegions.territory(record);
      const country=regions.get(territory)?.country||String(record.country||'').toUpperCase();
      const sites=(branches.get(String(record.tabidooId))||[]).filter(branch=>classify([branch.Djelatnosti,branch['Naziv(opis)']]).length);
      if (!sites.length && !ownTypes.length) return [];
      return (sites.length?sites:[null]).flatMap(site=>{
        const city=site?.Mjesto||record.region||'';
        const area=site?TractoRegions.territory({country,region:city}):territory;
        const code=regions.get(area)?.country||country;
        if (!codes.has(code)) return [];
        const address=site?.['Ulica i br.']||record.businessAddress||record.deliveryAddress||'';
        return [{country:code,name:record.name,aliases:[site?.['Naziv(opis)'],record.generalBaseSource?.name].filter(Boolean),
          city,address,area,types:site?classify([site.Djelatnosti,site['Naziv(opis)']]):ownTypes,
          recordId:record.id,status:crmStage(record)}];
      });
    });
  }

  function merge(records) {
    const result=[];
    const indexes={source:new Map(),address:new Map(),name:new Map(),point:new Map()};
    const indexKeys = row => {
      const city=clean(row.city);
      const address=clean(row.address);
      const geographic=city||row.area!=='review'&&row.area;
      const names=geographic?[row.name,...row.aliases].map(clean).filter(name=>name.length>4&&!/^(autopraonica|carwash|samoposluznaautopraonica|automoso)$/.test(name)):[];
      return {
        source:row.key?[row.country+':'+row.key]:[],
        address:city&&address&&/\d/.test(address)?[row.country+':'+city+':'+address]:[],
        name:names.map(name=>row.country+':'+geographic+':'+name),
        point:row.point?[row.country+':'+Math.floor(row.point[0]*2000)+':'+Math.floor(row.point[1]*1500)]:[]
      };
    };
    const lookup = (kind,keys) => keys.flatMap(key=>indexes[kind].get(key)||[]);
    for (const row of records) {
      const keys=indexKeys(row);
      const pointKeys=row.point?Array.from({length:9},(_,i)=>row.country+':'+(Math.floor(row.point[0]*2000)+i%3-1)+':'+(Math.floor(row.point[1]*1500)+Math.floor(i/3)-1)):[];
      const near = lookup('point',pointKeys).filter(entry=>entry.point &&
        Math.hypot((row.point[0]-entry.point[0])*111000,(row.point[1]-entry.point[1])*76000)<=35);
      const names=[...new Set(lookup('name',keys.name))].filter(entry=>{
        if (row.point&&entry.point) return near.includes(entry);
        return !row.address||!entry.address||clean(row.address)===clean(entry.address);
      });
      const match=lookup('source',keys.source)[0]||lookup('address',keys.address)[0]||
        (near.length===1?near[0]:null)||(names.length===1?names[0]:null);
      const entry=match||{...row};
      if (!match) result.push(entry);
      else {
        const labels=[...new Set([...entry.types,...row.types])];
        entry.types=labels.length>1?labels.filter(label=>label!==unknown):labels;
        entry.url ||= row.url;
        entry.address ||= row.address;
        entry.city ||= row.city;
        entry.point ||= row.point;
        if (!regions.get(entry.area)?.country || row.point) entry.area=row.area;
        if (!entry.recordId || row.status==='customer') {
          entry.recordId=row.recordId||entry.recordId;
          entry.status=row.status||entry.status;
        }
      }
      for (const [kind,values] of Object.entries(keys)) {
        for (const key of values) {
          const matches=indexes[kind].get(key)||[];
          if (!matches.includes(entry)) indexes[kind].set(key,[...matches,entry]);
        }
      }
    }
    return result;
  }

  function rows(records) {
    if (!sources) return null;
    const checked=readStore('tracto_general_base_checks_v1',[]).filter(company=>company.active&&!company.blocked);
    const signature=JSON.stringify(checked)+'|'+records.map(record=>[record.id,record.status,record.lifecycle,record.territoryId,record.region,record.country,record.name,record.customerGroup,record.segment,record.businessAddress,record.deliveryAddress,record.businessActivities,record.sourceSegments].join('|')).join('\n');
    if (!merged||records!==previousRecords||signature!==signatures) {
      merged=merge([...fromCrm(records),...sources,...buildExternal([{companies:checked}],{})]);
      previousRecords=records;
      signatures=signature;
    }
    return merged;
  }
  window.TractoMarketWashes={load,rows,types,missing:()=>missing};
})();
