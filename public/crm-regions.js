/* CRM territories are derived from city names; original addresses stay untouched. */
(()=>{
 const t=window.TractoCrmLanguage?.text ?? (label=>label);
 const hr=['Zagrebačka','Krapinsko-zagorska','Sisačko-moslavačka','Karlovačka','Varaždinska','Koprivničko-križevačka','Bjelovarsko-bilogorska','Primorsko-goranska','Ličko-senjska','Virovitičko-podravska','Požeško-slavonska','Brodsko-posavska','Zadarska','Osječko-baranjska','Šibensko-kninska','Vukovarsko-srijemska','Splitsko-dalmatinska','Istarska','Dubrovačko-neretvanska','Međimurska','Grad Zagreb'];
 const si=['Pomurska','Podravska','Koroška','Savinjska','Zasavska','Posavska','Jugovzhodna Slovenija','Osrednjeslovenska','Gorenjska','Primorsko-notranjska','Goriška','Obalno-kraška'];
 const hu=[
  ['bu','Budapest','Budapest'],['pe','Pest','Érd|Szentendre|Budaörs|Gödöllő|Vác|Dunakeszi|Cegléd'],
  ['sz','Szabolcs-Szatmár-Bereg','Nyíregyháza'],['hb','Hajdú-Bihar','Debrecen'],['bz','Borsod-Abaúj-Zemplén','Miskolc'],
  ['no','Nógrád','Salgótarján'],['he','Heves','Eger'],['be','Békés','Békéscsaba'],['cs','Csongrád-Csanád','Szeged|Hódmezővásárhely|Csongrád'],
  ['jn','Jász-Nagykun-Szolnok','Szolnok'],['ke','Komárom-Esztergom','Tatabánya|Esztergom'],['gs','Győr-Moson-Sopron','Győr|Sopron'],
  ['va','Vas','Szombathely'],['za','Zala','Zalaegerszeg|Nagykanizsa'],['ve','Veszprém','Veszprém'],
  ['ba','Baranya','Pécs'],['so','Somogy','Kaposvár'],['to','Tolna','Szekszárd'],['bk','Bács-Kiskun','Kecskemét'],['fe','Fejér','Székesfehérvár|Dunaújváros']
 ];
 const entries=[...hr.map((name,i)=>({id:'hr-'+(i+1),country:'HR',name:i===20?name:name+' županija'})),...si.map((name,i)=>({id:'si-'+(i+1),country:'SI',name:name+' regija'})),...hu.map(([code,name])=>({id:'hu-'+code,country:'HU',name})),{id:'other',country:'',name:'Druge države'},{id:'review',country:'',name:'Za provjeru / bez regije'}];
 const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/\s+/g,' ').trim();
 const places=new Map();function add(id,names){for(const name of names.split('|')){const key=norm(name);if(places.has(key)&&places.get(key)!==id)throw Error('Ambiguous place mapping: '+name);places.set(key,id)}}
 add('hr-1','Bistra|Brckovljani|Brdovec|Bregana|Donja Pušća|Dubrava (Vrbovec)|Dugo Selo|Goričica|Gornji Stupnik|Gornji Sutpnik|Ivanić grad|Ivanić-Grad|Jakovlje|Jastrebarsko|Kalinovica|Klinča Sela|Križ|Lijevi Dubrovčak|Pisarovina|Rakov potok|Samobor|Stupnik|Sveta Nedelja|Sveti Ivan Zelina|Sv. Ivan Zelina|Sv- Ivan Zelina|Velika Gorica|Velika Mlaka|Vrbovec|Zaprešić|Zaprešič|Ščitarjevo');
 add('hr-2','Bedekovčina|Donja Stubica|DonjaStubica|Dubrovčan|Gubaševo|Hum na Sutli|Konjščina|Krapina|Krapinske toplice|Kumrovec|Lobor|Marija Bistrica|Matenci|Matenci (Donja Stubica)|Mače (Zlatar)|Oroslavje|Oroslavlje|Pregrada|Radoboj|Sveti Križ Začretje|Tuheljske toplice|Zabok|Zlatar|Zlatar Bistrica|Špičkovina');
 add('hr-3','Glina|Kutina|Lekenik|Lipovljani|Novska|Petrinja|Popovača|Sisak|Topusko');
 add('hr-4','Donji Nikšić|Draganić|Jurovski Brod|Karlovac|Modruš|Munjava|Ogulin|Ozalj|Rakovica|Rastoke|Slunj|Vojnić');
 add('hr-5','Bednja|Donji Kneginec|Gornji Kneginec|Gornji Kućan|Greda (Ivanec)|Hraščica (Varaždin)|Hrženica|Ivanec|Jalžabet|Jurketinec|Lepoglava|Ludbreg|Majerje|Novi Marof|Petrijanec|Trnovec (Varaždin)|Trnovec Bartolovečki|Varaždin|Varaždinske Toplice|turčin');
 add('hr-6','Drnje|Koprivnica|Koprivnicas|Križevci|Molve|Subotica Podravska|Sveti Ivan Žabno|Virje|Đurđevac');
 add('hr-7','Bjelovar|Čazma|Daruvar|Garešnica|Grubišno polje|Ivanska|Končanica|Rovišće|Sirač|Veliki Grđevac|Veliko Trojstvo');
 add('hr-8','Crikvenica|Jurdani|Kastav|Kostrena|Krk|Lovran|Lošinj|Mali Lošinj|Malinska|Matulji|Omišalj|Opatija|Optija|Rab|Rijeka|Selce|Veli Lošinj|Viškovo');
 add('hr-9','Gospić|Jablanac|Korenica|Novalja|Otočac|Senj|Smoljanac');
 add('hr-10','Čačinci|Orahovica|Slatina|Virovitica|Virovitica (Lukač)');
 add('hr-11','Kutjevo|Lipik|Pakrac|Požega');
 add('hr-12','Brodski Stupnik|Donji Andrijevci|Garčin|Godinjak|Gornja Vrba|Nova Gradiška|Okučani|Rešetari|Sibinj|Sikirevci|Slavonski Brod|Trnjani|Velika Kopanica|Zapolje');
 add('hr-13','Benkovac|Bibinje|Biograd na moru|Islam Latinski|Nin|Pakoštani|Poličnik|Zadar|Zadara|Šimuni');
 add('hr-14','Beli Manastir|Belišće|Bijelo Brdo|Bilje|Bizovac|Darda|Donji Miholjac|Ernestinovo|Josipovac|Kneževi vinogradi|Našice|Osijek|Osiejk|Semeljci|Strizivojna|Tenja|Valpovo|Čepin|Đakovo|Đurđenovac');
 add('hr-15','Drniš|Knin|Tisno|Vodice|Šibenik');
 add('hr-16','Babina Greda|Bošnjaci|Cerna|Ivankovo|Nuštar|Rokovci|Vinkovci|Vođinci|Vukovar|Štitar');
 add('hr-17','Dicmo|Dugi Rat|Dugopolje|Hrvace|Hvar|Imotski|Kaštel Lukšić|Kaštel Novi|Kaštel Sučurac|Kaštel Sućurac|Kaštel Štafilić|Kaštela|Makarska|Seget Donji|Sinj|Sinj (Hrvace)|Solin|Split|Stari Grad|Trilj|Trogir|Žrnovnica');
 add('hr-18','Bale|Banjole|Banjole 52100|Bertoši|Buje|Fažana|Funtana|Kaštelir|Labin|Ližnjan|Medulin|Pazin|Poreč|Premantura|Pula|Rabac|Rovinj|Umag|Šušnjevica|Žminj');
 add('hr-19','Dubrovnik|Korčula|Metković|Mlini|Opuzen|Ploče|Čilipi');
 add('hr-20','Čakovec|Čakovecq|Donji Kraljevec|Goričan|Gradiščak|Mala Subotica|Mursko Središće|Prelog|Sveti Martin na Muri|Šenkovec');
 add('hr-21','Zagreb|Lučko|Sesvete|Sesvetski Kraljevec|Soblinec|Popovec|Veliko Polje, Novi Zagreb|Dužice ul. 22, 10000, Zagreb');
 add('si-1','Murska Sobota|Lendava|Ljutomer|Gornja Radgona');add('si-2','Maribor|Ptuj|Ormož|Poljčane|Zgornja Polskava|Slovenska Bistrica|Lenart');add('si-3','Slovenj Gradec|Ravne na Koroškem|Dravograd');add('si-4','Celje|Velenje|Žalec|Laško|Slovenske Konjice');add('si-5','Trbovlje|Litija|Zagorje ob Savi|Hrastnik');add('si-6','Krško|Brežice|Sevnica');add('si-7','Novo mesto|Črnomelj|Kočevje|Ribnica');add('si-8','Ljubljana|Trzin|Domžale|Kamnik|Grosuplje|Vrhnika|Logatec');add('si-9','Kranj|Bled|Jesenice|Škofja Loka|Radovljica');add('si-10','Postojna|Pivka|Ilirska Bistrica');add('si-11','Nova Gorica|Ajdovščina|Tolmin|Idrija');add('si-12','Koper|Izola|Piran|Sežana|Portorož');
 add('other','Banja Luka|Laktaši|Sarajevo|Bački Jarak|Beograd|Niš|Zemun');
 const hungarianPlaces=new Map(hu.flatMap(([code,name,cities])=>[name,...cities.split('|')].map(city=>[norm(city),'hu-'+code])));
 const byId=new Map(entries.map(entry=>[entry.id,entry]));
 const byName=new Map();
 for(const entry of entries){
   const key=norm(entry.name);
   if(!byName.has(key))byName.set(key,entry.id);
 }
 function territory(l){
   if(byId.has(l.territoryId))return l.territoryId;
   const value=norm(l.region);
   return byName.get(value)||(l.country==='HU'?hungarianPlaces.get(value):places.get(value)||hungarianPlaces.get(value))||'review';
 }
 const label=l=>t(byId.get(territory(l))?.name||'Za provjeru / bez regije');
 function options(selected='',automatic=false){const option=(value,name)=>`<option value="${value}"${selected===value?' selected':''}>${esc(t(name))}</option>`;return (automatic?option('','Automatski prema gradu / mjestu'):'')+['HR','SI','HU',''].map(country=>`<optgroup label="${esc(t(country==='HR'?'Hrvatska · županije':country==='SI'?'Slovenija · statističke regije':country==='HU'?'Mađarska · županije':'Ostalo'))}">${entries.filter(x=>x.country===country).map(x=>option(x.id,x.name)).join('')}</optgroup>`).join('')}
 window.crmRegionFilter='all';window.TractoRegions={entries,territory,label,options,matches:l=>window.crmRegionFilter==='all'||territory(l)===window.crmRegionFilter};
 window.crmRegionFields=(id='')=>`<label class="field">${esc(t('Županija / regija'))}<select name="territoryId">${options(id,true)}</select></label>`;
})();
