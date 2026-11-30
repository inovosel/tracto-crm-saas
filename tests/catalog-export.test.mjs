import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const source = new URL('../public/crm-spreadsheets.js', import.meta.url);
const XLSX = require('../public/crm-xlsx.min.js');
const product = {
  sku:'00042',name:'Žuta "krpa"; test',brand:'  =1+2',cat:'cloth',subcategory:'Mikrofibre',unit:'kom',price:12.5,
  variants:[
    {sku:'00042',name:'Žuta "krpa"; test',price:12.5},
    {sku:'00043',name:'Veća krpa',price:null},
  ],
};

function spreadsheets() {
  const window = {};
  runInNewContext(readFileSync(source,'utf8'),{ window, TextDecoder });
  return window.TractoSpreadsheets;
}

test('catalog rows list variants and preserve missing prices and leading zeros', () => {
  const {catalogRows} = spreadsheets();
  const rows = JSON.parse(JSON.stringify(catalogRows([product,{sku:'00050',name:'Rezervni dio',price:0}])));
  assert.deepEqual(rows.slice(1),[
    ['00042','Žuta "krpa"; test','  =1+2','cloth','Mikrofibre','kom',12.5],
    ['00043','Veća krpa','  =1+2','cloth','Mikrofibre','kom',null],
    ['00050','Rezervni dio','','','','',0],
  ]);
});

test('CSV writes Croatian data and protects quoted formula-like text', () => {
  const {csv,catalogRows} = spreadsheets();
  const exported = csv(catalogRows([product,{sku:'=19+1',name:'＋1'}]));
  assert.ok(exported.startsWith('\uFEFF'));
  assert.match(exported, /"00042";"Žuta ""krpa""; test";"\t  =1\+2";.*;"12,5"\r\n/u);
  assert.match(exported, /"\t=19\+1";"\t＋1"/u);
  assert.match(exported, /"00043";.*;""\r\n/u);
});

test('Excel writes formulas as literal text, SKUs as strings and prices as numbers', () => {
  const {workbook,catalogRows} = spreadsheets();
  const bytes = workbook(XLSX,catalogRows([product,{sku:'=19+1',name:'＋1'}]),{sheetName:'Artikli',widths:[18,48,20,14,24,16,14]});
  const sheet = XLSX.read(new Uint8Array(bytes),{type:'array'}).Sheets.Artikli;
  assert.equal(sheet.A2.v,'00042');
  assert.equal(sheet.A2.t,'s');
  assert.equal(sheet.C2.v,'  =1+2');
  assert.equal(sheet.C2.f,undefined);
  assert.equal(sheet.G2.v,12.5);
  assert.equal(sheet.G2.t,'n');
  assert.equal(sheet.G3,undefined);
  assert.equal(sheet.A4.v,'=19+1');
  assert.equal(sheet.A4.f,undefined);
});

test('UTF-8 CSV import preserves Croatian headers and SKUs as text', () => {
  const {readWorkbook} = spreadsheets();
  const data = Buffer.from('Šifra;Naziv;Cijena (EUR)\n00042;Žuta krpa;12,5\n','utf8');
  const book = readWorkbook(XLSX,data,'artikli.csv');
  const sheet = book.Sheets[book.SheetNames[0]];
  assert.equal(sheet.A1.v,'Šifra');
  assert.equal(sheet.A2.v,'00042');
  assert.equal(sheet.B2.v,'Žuta krpa');
  assert.equal(sheet.C2.v,'12,5');
});

test('sales workbook titles are retained and buyer text is never written as a formula', () => {
  const {workbook} = spreadsheets();
  const rows = [['Dokument','Kupac','Ukupno bez PDV-a (EUR)'],['CRM-NK-1','=Tekst',20.5]];
  const bytes = workbook(XLSX,rows,{sheetName:'Narudžbe',widths:[20,40,28]});
  const sheet = XLSX.read(new Uint8Array(bytes),{type:'array'}).Sheets.Narudžbe;
  assert.equal(sheet.B2.v,'=Tekst');
  assert.equal(sheet.B2.f,undefined);
  assert.equal(sheet.C2.t,'n');
});

test('partner export uses explicit business columns and preserves identifiers as text', () => {
  const {partnerRows,workbook,csv} = spreadsheets();
  const rows = partnerRows([{
    name:'=Ogledni partner', oib:'00012345678', phone:'00020', email:'contact@example.test',
    status:'Kupac', note:'PRIVATE-NOTE', history:['PRIVATE-HISTORY'],
  }, {name:'Partner iz izvora',tabidooId:'88'}], partner=>partner.tabidooId==='88'?'00098765432':'');
  assert.equal(rows[1][1], '00012345678');
  assert.equal(rows[2][1], '00098765432');
  assert.equal(rows[1][4], '00020');
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE-NOTE|PRIVATE-HISTORY/);
  assert.match(csv(rows), /"\t=Ogledni partner";"00012345678"/u);
  const options = {sheetName:'Partneri',widths:[]};
  const sheet = XLSX.read(new Uint8Array(workbook(XLSX,rows,options)),{type:'array'}).Sheets.Partneri;
  assert.equal(sheet.A2.f,undefined);
  assert.equal(sheet.B2.t,'s');
  assert.equal(sheet.B2.v,'00012345678');
});
