import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

const design = readFileSync(new URL('../public/crm-design.js', import.meta.url), 'utf8');
const tabidoo = readFileSync(new URL('../public/tabidoo-crm.js', import.meta.url), 'utf8');

function calendarPage(records, source) {
  const app = { innerHTML: '' };
  const context = createContext({
    TRACTO_TABIDOO: source,
    crmRegionFilter: 'all',
    leads: records,
    crmContactRecord: record => record,
    crmSearch: '',
    TractoRegions: { matches: () => true },
    esc: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    heading: title => '<h1>' + title + '</h1>',
    location: { hash: '#crm/calendar' },
    document: { addEventListener() {}, querySelectorAll: () => [] },
    $: selector => selector === '#app' ? app : null,
    selectCatalogLanguage() {},
    closeOverlay() {},
    renderLeads() {},
    leadRows() {},
    render() {},
    crmRequestRender() {},
    call() {},
    detail() {},
    scrollTo() {},
  });
  context.window = context;
  runInContext(design, context);
  if (source) runInContext(tabidoo, context);
  context.crmShell = content => content;
  context.render();
  return app.innerHTML;
}

function localAppointments(page) {
  return [...page.matchAll(/class="calendar-contact"[\s\S]+?data-id="(\d+)"/g)].map(([, id]) => id);
}

test('a standalone calendar keeps CRM follow-ups in date order', () => {
  const page = calendarPage([
    { id: 1, name: 'Drugi termin', nextDate: '2099-04-23' },
    { id: 2, name: 'Bez termina' },
    { id: 3, name: 'Prvi termin', nextDate: '2099-04-20' },
  ]);
  assert.deepEqual(localAppointments(page), ['3', '1']);
});

test('the calendar with Tabidoo retains imported activities and shows CRM follow-ups separately', () => {
  const records = [
    { id: 1, name: 'Lokalni & partner', nextDate: '2099-04-23' },
    { id: 1000001, tabidooId: '1', name: 'Uvezeni s CRM pozivom', nextDate: '2099-04-20', lastLoggedCallDay: '2099-04-12' },
    { id: 1000002, tabidooId: '2', name: 'Samo izvorni termin', nextDate: '2099-04-09' },
    { id: 1000003, tabidooId: '3', name: 'Kontakt je odbijen', nextDate: '', lastLoggedCallDay: '2099-04-13' },
  ];
  const page = calendarPage(records, {
    partners: [
      { id: '1', raw: { 'Naziv poduzeća': records[1].name } },
      { id: '2', raw: { 'Naziv poduzeća': records[2].name } },
    ],
    contacts: [],
    branches: [],
    activities: [
      { id: 'activity-1', partnerId: '1', raw: { Status: 'aktivan', Start: '2099-04-08T12:00:00', 'Opis komunikacije': 'Termin iz uvoza za prvi zapis' } },
      { id: 'activity-2', partnerId: '2', raw: { Status: 'određen', Start: '2099-04-09T11:00:00', 'Opis komunikacije': 'Termin iz uvoza za drugi zapis' } },
      { id: 'activity-3', partnerId: '2', raw: { Status: 'završen', Start: '2099-04-01T09:00:00', 'Opis komunikacije': 'Završeni termin iz uvoza' } },
    ],
  });

  assert.deepEqual(localAppointments(page), ['1000001', '1']);
  assert.match(page, /Lokalni &amp; partner/);
  assert.match(page, /Termin iz uvoza za prvi zapis/);
  assert.match(page, /Termin iz uvoza za drugi zapis/);
  assert.doesNotMatch(page, /Završeni termin iz uvoza/);
});
