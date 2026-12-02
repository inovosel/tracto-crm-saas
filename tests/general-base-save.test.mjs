import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/crm-prospect-base.js', import.meta.url), 'utf8');
const fixture = 'drzava;id;naziv;mjesto;grupe;aktivan;blokada;provjereno;izvor\n' +
  'HR;00012345678;Ogledni partner;Zagreb;auto;da;ne;2026-11-30;Ogledni izvor\n';

test('registry verification is staged once and stays open until the server confirms it', async () => {
  const listeners = new Map();
  const writes = [];
  const renders = [];
  const results = [false, true];
  let reads = 0;
  const button = { disabled:false };
  const error = { textContent:'' };
  const fields = { disabled:false };
  const form = {
    id:'base-import-form',
    isConnected:true,
    elements:{file:{files:[{size:fixture.length, text:async () => { reads++; return fixture; }}]}},
    querySelector:selector=>selector==='button[type=submit]'?button:selector.includes('error')||selector.includes('alert')?error:fields,
  };

  runInNewContext(source,{
    window:{TractoCustomerGroups:{groups:{auto:{}}}},
    TractoPurchasePriority:{today:()=> '2026-11-30'},
    location:{hash:'#crm/general-base'},
    document:{addEventListener:(event, handler)=>listeners.set(event,handler)},
    crmStore:{setItem:(_,value)=>writes.push(JSON.parse(value)),flush:async()=>results.shift()},
    readStore:()=>[],
    crmRequestRender:()=>renders.push('rendered'),
    render(){},
    detail(){},
  });
  renders.length=0;
  const submit=()=>listeners.get('submit')({target:form,preventDefault(){}});

  await submit();
  assert.equal(renders.length,0);
  assert.equal(reads,1);
  assert.equal(writes[0][0].id,'00012345678');
  assert.match(error.textContent,/nije potvrđeno/);
  assert.equal(fields.disabled,true);
  assert.equal(button.disabled,false);

  await submit();
  assert.equal(reads,1);
  assert.equal(writes.length,1);
  assert.equal(renders.length,1);
});
