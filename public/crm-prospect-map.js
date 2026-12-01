/* Map for the current set of filtered prospect locations. */
(() => {
 const ui = window.TractoCrmLanguage?.html ?? ((strings,...values)=>strings.reduce((html,part,i)=>html+(i?values[i-1]:'')+part,''));
 const t = window.TractoCrmLanguage?.text ?? (label=>label);
  const types = [
    ['Pranje kamiona i autobusa', 'truck'],
    ['Mobilno pranje vozila', 'mobile'],
    ['Samoposlužne autopraonice', 'self'],
    ['Ručne autopraonice', 'manual'],
    ['Automatske autopraonice', 'auto'],
    ['Auto detailing', 'detail'],
    ['Autopraonice', 'wash']
  ];
  const attribution = ui`© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>`;
  const files = 'assets/vendor/';
  let assets;
  let activeMap;

  function loadElement(tag, attribute, url) {
    return new Promise((resolve, reject) => {
      const element = document.createElement(tag);
      if (tag === 'link') element.rel = 'stylesheet';
      element[attribute] = url;
      element.onload = resolve;
      element.onerror = () => {
        element.remove();
        reject(new Error('Datoteka karte nije dostupna.'));
      };
      document.head.append(element);
    });
  }

  function loadAssets() {
    if (!assets) {
      assets = Promise.all([
        window.L ? Promise.resolve() : loadElement('script', 'src', files + 'leaflet/leaflet.js'),
        ...['leaflet/leaflet.css', 'leaflet-markercluster/MarkerCluster.css',
          'leaflet-markercluster/MarkerCluster.Default.css'].map(file => loadElement('link', 'href', files + file)),
        fetch('crm-prospect-map-coordinates.json?v=2').then(response => {
          if (!response.ok) throw new Error('Koordinate nisu dostupne.');
          return response.json();
        })
      ]).then(async ([, , , , data]) => {
        if (!window.L.markerClusterGroup) {
          await loadElement('script', 'src', files + 'leaflet-markercluster/leaflet.markercluster.js');
        }
        return data.coordinates;
      }).catch(error => {
        assets = null;
        throw error;
      });
    }
    return assets;
  }

  function locationLink(row, label) {
    const link = document.createElement('a');
    if (/^https:\/\//i.test(row.url || '')) {
      link.href = row.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    link.textContent = t(label);
    return link;
  }

  function leadButton(row, openLead, label = 'Otvori / dodaj u potencijalne kupce') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'companylink base-map-lead';
    button.textContent = t(label);
    button.addEventListener('click', () => openLead(row.leadTarget));
    return button;
  }

  function popup(row, exact, openLead, contactActions, openCall) {
    const body = document.createElement('div');
    const title = document.createElement('strong');
    const details = document.createElement('p');
    title.textContent = row.company;
    const position = exact ? 'Pozicija iz izvora' : row.types?.includes('Mobilno pranje vozila')
      ? 'Približno · područje usluge' : 'Približno · središte mjesta';
    details.textContent = [row.label, row.country, ...(row.types || []).map(t), t(position)].filter(Boolean).join(' · ');
    body.append(title, details, leadButton(row, openLead), locationLink(row, 'Otvori izvor lokacije ↗'));
    if (contactActions && openCall) {
      body.insertAdjacentHTML('beforeend',contactActions(row.leadTarget));
      body.querySelector('[data-base-call]')?.addEventListener('click',event=>{
        event.stopPropagation();
        openCall(row.leadTarget);
      });
    }
    return body;
  }

  function missingList(container, rows, openLead) {
    const details = container.querySelector('.base-map-missing');
    details.hidden = !rows.length;
    if (!rows.length) return;
    details.querySelector('summary').textContent = `${t('Lokacije bez koordinata')} (${rows.length})`;
    const items = rows.map(row => {
      const item = document.createElement('li');
      item.append(locationLink(row, [row.company, row.label, row.country].filter(Boolean).join(' · ')), leadButton(row, openLead));
      return item;
    });
    details.querySelector('ul').replaceChildren(...items);
  }

  function countryPopup(country, rows, openLead) {
    const body = document.createElement('div');
    const title = document.createElement('strong');
    const list = document.createElement('ul');
    list.className = 'base-country-prospects';
    title.textContent = `${t(country)} · ${rows.length} ${t('bez oznake grada')}`;
    for (const row of rows) {
      const item = document.createElement('li');
      item.append(leadButton(row, openLead, row.company), locationLink(row, 'Izvor ↗'));
      list.append(item);
    }
    body.append(title, list);
    return body;
  }

  function clear() {
    if (activeMap) activeMap.remove();
    activeMap = null;
  }

  async function show(container, rows, selectedType, openLead, contactActions, openCall) {
    const status = container.querySelector('.base-map-status');
    const canvas = container.querySelector('.base-map-canvas');
    if (!rows.length) {
      status.textContent = t('Nema lokacija za odabrane filtre.');
      canvas.hidden = true;
      return;
    }
    try {
      const coordinates = await loadAssets();
      if (!container.isConnected) return;
      const position = row => row.point || coordinates[row.key];
      const points = rows.filter(position);
      const grouped = new Map();
      const missing = [];
      for (const row of rows) {
        if (position(row)) continue;
        if (!row.countryPoint) {
          missing.push(row);
          continue;
        }
        if (!grouped.has(row.country)) grouped.set(row.country, []);
        grouped.get(row.country).push(row);
      }
      const groupedCount = rows.length - points.length - missing.length;
      const exactCount = points.filter(row => position(row)[2]).length;
      status.textContent = `${exactCount} ${t('pozicija iz izvora')} · ${points.length - exactCount} ${t('približnih')}` +
        (groupedCount ? ` · ${groupedCount} ${t('kandidata grupirano po državi')}` : '') +
        ` · ${missing.length} ${t('bez koordinata')}`;
      missingList(container, missing, openLead);
      if (!points.length && !grouped.size) {
        canvas.hidden = true;
        return;
      }
      const L = window.L;
      const map = activeMap = L.map(canvas, {scrollWheelZoom: false});
      map.zoomControl.setPosition('topright');
      map.attributionControl.setPrefix(false);
      const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution, referrerPolicy: 'strict-origin-when-cross-origin'
      });
      tiles.once('tileerror', () => {
        if (container.isConnected) status.textContent += ' · '+t('Podloga karte može biti privremeno nedostupna.');
      });
      tiles.addTo(map);
      const clusters = L.markerClusterGroup({maxClusterRadius: 44, showCoverageOnHover: false});
      const markers = points.map(row => {
        const [lat, lon, exact] = position(row);
        const category = types.find(([label]) => label === selectedType) ||
          types.find(([label]) => row.types?.includes(label));
        const className = 'base-map-dot base-map-' + (category?.[1] || 'wash') + (exact ? '' : ' approximate');
        const icon = L.divIcon({className, iconSize: [16, 16]});
        return L.marker([lat, lon], {icon, title: row.company, alt: row.label}).bindPopup(() => popup(row, exact, openLead, contactActions, openCall));
      });
      clusters.addLayers(markers);
      map.addLayer(clusters);
      const bounds = clusters.getBounds();
      for (const [country, companies] of grouped) {
        const point = companies[0].countryPoint;
        const title = `${t(country)} · ${t('kandidati bez oznake grada')}`;
        const icon = L.divIcon({className: 'base-country-pin', iconSize: [25, 25],
          iconAnchor: [-6, 25], html: String(companies.length)});
        const marker = L.marker(point, {icon, title, alt: title, zIndexOffset: 500})
          .bindPopup(() => countryPopup(country, companies, openLead)).addTo(map);
        marker.getElement()?.setAttribute('aria-label', title);
        bounds.extend(point);
      }
      map.fitBounds(bounds, {padding: [25, 25], maxZoom: 15});
    } catch {
      if (!container.isConnected) return;
      clear();
      status.textContent = t('Karta se trenutno ne može učitati. Izvori lokacija dostupni su ispod.');
      canvas.hidden = true;
      missingList(container, rows, openLead);
    }
  }

  window.TractoProspectMap = {clear, show};
})();
