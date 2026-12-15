import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createERacuniInvoices} from '../eracuni.mjs';

const window={};
runInNewContext(readFileSync(new URL('../public/crm-customer-insights.js',import.meta.url),'utf8'),{window});
const {analyze}=window.TractoCustomerInsights;
const env={ERACUNI_API_USERNAME:'test',ERACUNI_API_SECRET_KEY:'test',ERACUNI_API_TOKEN:'test'};
const row={documentID:'123',buyerDocumentID:'my-id',status:'IssuedInvoice',documentCurrency:'EUR',date:'2026-03-01',
  paymentDueDate:'2026-04-01',documentAmount:125,amountLeftToBePaid:10,totalNetAmount:100,buyerName:'private'};
const ok=result=>Response.json({response:{status:'ok',result}});

test('e-računi requests issued invoices for one buyer, minimizing returned fields',async()=>{
  const read=createERacuniInvoices(env,async(url,{body})=>{
    const data=JSON.parse(body);
    assert.equal(data.method,'SalesInvoiceList');
    assert.deepEqual(data.parameters,{buyerDocumentID:'my-id',status:'IssuedInvoice'});
    return ok([row]);
  });
  const result=await read('my-id');
  assert.equal(result.status,200);
  assert.equal(result.invoices[0].paid,115);
  assert.equal(result.invoices[0].buyerName,undefined);
  for (const invalid of [[row,row],[{...row,buyerDocumentID:'other'}],[{...row,documentCurrency:'USD'}],[{...row,amountLeftToBePaid:null}]]){
    assert.equal((await createERacuniInvoices(env,async()=>ok(invalid))('my-id')).status,502);
  }
  const empty=createERacuniInvoices(env,async()=>Response.json({response:{status:'error',description:'#noDocumentsFound'}},{status:500}));
  assert.deepEqual((await empty('my-id')).invoices,[]);
});

test('saturated invoice list is split instead of accepting a truncated total',async()=>{
  const read=createERacuniInvoices(env,async(url,{body})=>{
    const {parameters}=JSON.parse(body);
    return ok(!parameters.dateFrom?Array(500).fill(row):parameters.dateFrom==='1900-01-01'?[]:[row]);
  });
  assert.equal((await read('my-id')).invoices.length,1);
});

test('purchase estimates count distinct dates and missing costs do not imply zero costs',()=>{
  const purchases=['01','11','11','21'].map(day=>({day:Date.parse('2026-01-'+day),amount:12.34,
    order:{items:[{sku:'A',qty:1,price:12.34}]}}));
  const invoice={kind:'invoice',amount:125,net:100,paid:50,date:'2026-01-02',due:'2026-01-12'};
  const data=analyze(purchases,[invoice],'2026-03-01',()=>null);
  assert.equal(data.cycle.average,10);
  assert.equal(data.products[0].next,'2026-01-31');
  assert.equal(data.total,4936);
  assert.equal(data.finance.overdue,7500);
  assert.equal(data.finance.margin,null);
  const {finance}=analyze([],[{...invoice,paid:125,paidOn:'2026-01-20',cost:'60',expense:'15'}],'2026-03-01',()=>null);
  assert.equal(finance.delay,8);
  assert.equal(finance.result,2500);
  assert.equal(finance.margin,0.4);
});

test('reorder signals follow individual cycles, including due day and seasonal exceptions',()=>{
  const {reorderStatus}=window.TractoCustomerInsights;
  const item={average:10,next:'2026-03-02'};
  assert.equal(reorderStatus(item,'2026-02-27'),'covered');
  assert.equal(reorderStatus(item,'2026-02-28'),'soon');
  assert.equal(reorderStatus(item,'2026-03-02'),'soon');
  assert.equal(reorderStatus(item,'2026-03-03'),'late');
  assert.equal(reorderStatus(item,'2026-03-03','seasonal'),'seasonal');
  assert.equal(reorderStatus({next:null,average:null},'2026-03-03'),'unknown');
  assert.equal(reorderStatus({...item,average:90},'2026-02-22'),'covered');
  assert.equal(reorderStatus({...item,average:90},'2026-02-23'),'soon');
});

test('disabled invoice accounts are distinguished without exposing provider messages',async()=>{
  for(const [description,result] of [
    ['private@example.test korisnički pristup trenutno je onemogućen.','account_disabled'],
    ['Account has been disabled','account_disabled'],
    ['Other error for private@example.test','unavailable']
  ]){
    const read=createERacuniInvoices(env,async()=>Response.json({response:{status:'error',description}},{status:500}));
    assert.deepEqual(await read('my-id'),{status:502,result});
  }
});

test('repeat suggestions rank distinct purchase days and resolve only available, unambiguous catalog items',()=>{
  const {repeatProducts}=window.TractoCustomerInsights;
  const catalog=new Map([
    [1,{id:1,sku:'A',previousSkus:['A-old','shared']}],
    [2,{id:2,sku:'B',previousSkus:['shared']}],
    [3,{id:3,sku:'C',erp:[{name:'status',value:'inactive'}]}],
    [4,{id:4,sku:'D'}]
  ]);
  const item=(sku,id)=>({sku,id,qty:1,price:8});
  const entries=[
    {day:1,items:[item(' a-old '),item('shared'),item('C'),item('unknown',2)]},
    {day:2,items:[item('',1),item('A'),item('D')]},
    {day:2,invoice:true,items:[item('A'),item('',2)]},
    {day:3,invoice:true,items:[item('B'),{...item('D'),qty:-1}]},
    {day:4,items:[item('B')]}
  ];
  const rows=repeatProducts(entries,catalog,3);
  assert.deepEqual(Array.from(rows,r=>[r.product.id,r.count,r.last]),[[1,2,2],[2,1,3],[4,1,2]]);
  assert.equal(repeatProducts([{day:1,invoice:true,items:[item('',2),item('shared'),item('C')]}],catalog,3).length,0);
});

test('sales chart groups cents by calendar month and excludes later dates and earlier years',()=>{
  const entry=(date,amount)=>({day:Date.parse(date),amount,order:{items:[]}});
  const data=analyze([entry('2025-12-31',400),entry('2026-01-01',12345.60),entry('2026-01-31',10.07),
    entry('2026-03-15',12.15),entry('2026-03-16',10),entry('2026-04-01',40)],[],'2026-03-15',()=>null);
  assert.deepEqual([...data.months],[1235567,0,1215,0,0,0,0,0,0,0,0,0]);
  assert.equal(data.total,1236782);
});
