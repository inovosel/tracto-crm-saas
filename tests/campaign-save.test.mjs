import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createContext, runInContext } from 'node:vm';

const today = '2026-11-30';
const target = { id: '1', name: 'Ogledni kupac' };
const draft = {
  name: 'Ogledna kampanja', mode: 'sales', start: today, end: today,
  products: '', terms: '', subject: '', body: '', search: '',
};

function editor({ values, formId = 'crm-campaign-editor', saved = [] }) {
  const feedback = { textContent: '' };
  const submit = { disabled: false };
  const form = {
    id: formId,
    dataset: formId === 'crm-campaign-result' ? { id: 'campaign', target: target.id } : { id: '' },
    isConnected: true,
    elements: [submit],
    addEventListener() {},
    querySelector: () => feedback,
  };
  const writes = [];
  const dialogs = [];
  const confirmations = [false, true];
  let sequence = 0;
  let listener;
  const context = createContext({
    categories: [],
    renderCampaigns() {},
    window: { crmIsAdmin: true },
    document: {
      addEventListener(type, handler) { if (type === 'submit') listener = handler; },
      querySelector: () => form,
    },
    location: { hash: '#crm' },
    TractoPurchasePriority: { today: () => today },
    TractoRegions: { entries: [], territory: () => '' },
    FormData: function () { return Object.entries(values); },
    readStore: () => saved,
    crmStore: {
      setItem(_, raw) { saved = JSON.parse(raw); writes.push(saved); },
      async flush() { return confirmations.shift(); },
    },
    leads: [{ ...target, country: 'HR', sellerId: '3' }],
    crmStage: () => 'lead',
    crmSellerName: () => 'Ogledni prodavatelj',
    crmRequestRender() {},
    crmRecordId: () => 'campaign-' + ++sequence,
    openOverlay: title => dialogs.push(title),
    esc: value => String(value ?? ''),
  });
  const entry = readFileSync(new URL('../public/crm-campaigns.js', import.meta.url), 'utf8');
  runInContext(readFileSync(new URL('../public/crm-form-save.js', import.meta.url), 'utf8'), context);
  runInContext(entry, context);

  const submitForm = () => listener({ target: form, preventDefault() {} });
  return { form, submit, feedback, dialogs, writes, submitForm };
}

test('a failed campaign outcome leaves the form open with its amount until confirmed', async () => {
  const campaign = { ...draft, id: 'campaign', active: true, targets: [target] };
  const values = { status: 'order', amount: '120.50' };
  const dialog = editor({ values, saved: [campaign], formId: 'crm-campaign-result' });

  await dialog.submitForm();
  assert.deepEqual(dialog.dialogs, []);
  assert.equal(dialog.submit.disabled, false);
  assert.match(dialog.feedback.textContent, /nije potvrđeno/);
  assert.equal(values.amount, '120.50');

  await dialog.submitForm();
  assert.deepEqual(dialog.dialogs, ['Pregled kampanje']);
  assert.deepEqual(dialog.writes.at(-1)[0].results, { [target.id]: { status: 'order', amount: 120.5 } });
});
