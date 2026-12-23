import test from 'node:test';
import assert from 'node:assert/strict';
import {activityDelta,salesDay} from '../seller-activity.mjs';
import {invoicePartner} from '../eracuni.mjs';

test('daily report rolls over at Zagreb midnight throughout the year',()=>{
  for(const [month,hour] of [['01',23],['07',22]]){
    const midnight=Date.parse(`2026-${month}-01T${hour}:00:00Z`);
    assert.equal(salesDay(midnight-1),`2026-${month}-01`);
    assert.equal(salesDay(midnight),`2026-${month}-02`);
  }
});

test('two calls, completed journal entries and auxiliary changes are counted once',()=>{
  const leads=(status)=>JSON.stringify([{id:1,customerJournal:[{id:2,kind:'task',status},{id:3,kind:'meeting',status}]}]);
  const before={tracto_demo_leads:leads('planned')};
  const after={tracto_demo_leads:leads('done'),tracto_demo_activities:JSON.stringify(
    [1,2,2].map(callId=>({callId,recordId:1})))};
  assert.deepEqual(activityDelta(before,after),{calls:2,offers:0,sent:0,orders:0,contacts:0,meetings:1,tasks:1,other:0});
  assert.equal(activityDelta(after,{...after,tracto_requests:'[{"id":1}]'}).other,1);
  assert.equal(activityDelta(after,{...after,tracto_demo_orders:'[{"id":1,"demoScenario":"sample"}]'}).orders,0);
});

test('lead invoices require a unique ERP partner',()=>{
  const lead={id:1,lifecycle:'lead',eracuniPartnerId:'42'};
  assert.equal(invoicePartner(lead,[lead]),'42');
  assert.equal(invoicePartner(lead,[lead,{...lead,id:2}]),null);
});
