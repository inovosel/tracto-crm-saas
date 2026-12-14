import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,change,valid} from '../scripts/link-tabidoo.mjs';
import {invoicePartner} from '../eracuni.mjs';

const oib='01234567896';
const target={id:1,tabidooId:'t',name:'A',status:'Kontakt'};
const source={id:2,oib,eracuniPartnerId:'00:123'};
const directory={version:'v',partners:[{id:'t',raw:{OIB:'HR '+oib}},{id:'u',raw:{OIB:oib}}]};
const data=rows=>({tracto_demo_leads:JSON.stringify(rows),tracto_tabidoo_version:'v'});
const resolve=(r,rows)=>invoicePartner(r,rows,{version:'v',partners:new Map([['t',oib]])},'v');

test('only unique OIB matches are linked and rollback preserves later edits',()=>{
  const rows=[target,source];
  const {pairs,token}=plan(data(rows),directory);
  assert.equal(pairs.length,1);
  const linked=change(rows,pairs,'batch');
  assert.equal(resolve(linked[0],linked),source.eracuniPartnerId);
  assert.equal(linked[0].status,target.status);
  assert.equal(linked[1],source);
  assert.equal(plan(data(linked),directory).pairs.length,0);
  assert.notEqual(plan(data([target,{...source,name:'edited'}]),directory).token,token);
  assert.throws(()=>change(linked,pairs,'other',true));
  linked[0].name='new';
  assert.deepEqual(change(linked,pairs,'batch',true),[{...target,name:'new'},source]);
  assert.equal(resolve(linked[0],[linked[0]]),null);
  assert.equal(resolve(linked[0],[{...source,oib:'different'}]),null);
  assert.equal(resolve({...linked[0],oib:'different'},linked),null);
});
test('ambiguous and already linked records are untouched',()=>{
  assert.equal(valid(oib),true);
  assert.equal(valid('01234567895'),false);
  assert.equal(valid('00000000000'),false);
  for(const rows of [
    [target,source,{...source,id:3,eracuniPartnerId:'other'}],
    [target,source,{...target,id:3,tabidooId:'u'}],
    [target,source,{...source,id:3,oib:'different'}],
    [{...target,eracuniPartnerId:'other'},source],
    [{...target,oib:'different'},source],
    [target,{...source,oib:''}]
  ])assert.equal(plan(data(rows),directory).pairs.length,0);
  assert.throws(()=>plan(data([target,source]),{...directory,version:'other'}));
  assert.equal(resolve({...target,status:'Kupac',oib:'different',eracuniPartnerId:'old'},[]),null);
});
