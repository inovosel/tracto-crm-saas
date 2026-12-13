import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' };
const json = value => Buffer.from(JSON.stringify(value)).toString('base64url');
let mediaUnavailable = true;

globalThis.fetch = async (input, options) => {
  const url = String(input);
  if (url === 'https://eurofaktura.com/WebServicesHR/API') {
    if (options.body.includes('SalesInvoiceList')) {
      const {parameters}=JSON.parse(options.body);
      assert.deepEqual(parameters,{buyerDocumentID:'fixture',status:'IssuedInvoice'});
      const date=new Date().toISOString().slice(0,10);
      return Response.json({response:{status:'ok',result:[{
        documentID:'inv-1',buyerDocumentID:'fixture',number:'INV-TEST',status:'IssuedInvoice',date,
        documentAmount:125,amountLeftToBePaid:100,totalNetAmount:100,documentCurrency:'EUR',paymentDueDate:date,
        Items:[{productCode:'CLEAN',productName:'Test proizvod',amount:100,quantity:2}]
      }]}});
    }
    if (options.body.includes('<method name="PartnerList"/>')) {
      const additionalPartners = Array.from({length:100},(_,i)=>
        `<Partner><documentID>browser-partner-${i+2}</documentID><companyName>Ogledni ERP partner ${i+2}</companyName></Partner>`).join('');
      return new Response(`<response status="ok"><Partner><documentID>browser-partner</documentID>
        <companyName>Ogledni ERP partner</companyName><eMail>erp-partner@example.test</eMail>
        <BankAccounts><BankAccount><IBAN>PRIVATE</IBAN></BankAccount></BankAccounts>
        </Partner>${additionalPartners}</response>`, {headers:{'Content-Type':'text/xml'}});
    }
    if (options.body.includes('<method name="ProductPriceListGet">')) {
      assert.match(options.body, /name="productCode" value="000099"/);
      if (options.body.includes('value="2026-12-03"')) {
        return new Response('<response status="error"><error description="No price list exists for product 000099."/></response>',
          {status:500,headers:{'Content-Type':'text/xml'}});
      }
      assert.match(options.body, /name="priceListDate" type="Date" value="2026-12-02"/);
      return new Response('<response status="ok"><PriceListItem><grossPrice>16.01001</grossPrice><retailPrice>20.01250</retailPrice><productPriceListCurrency>EUR</productPriceListCurrency><validFrom>2026-01-01</validFrom></PriceListItem></response>',
        {headers:{'Content-Type':'text/xml'}});
    }
    assert.match(options.body, /<method name="ProductImageList">/);
    const sku = options.body.match(/name="productCode" value="(\d+)"/)?.[1];
    assert.ok(['000099','000101','000102','000103','000104'].includes(sku));
    if (sku === '000102') {
      return new Response('<response status="error"><error description="Product does not have attachments."/></response>',
        {status:500,headers:{'Content-Type':'text/xml'}});
    }
    if (sku === '000103' && mediaUnavailable) {
      mediaUnavailable = false;
      return new Response('Temporary outage',{status:503});
    }
    const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAen63NgAAAAASUVORK5CYII=';
    const pdf = Buffer.from('%PDF-1.7\nSynthetic fixture\n%%EOF').toString('base64');
    const attachments = [['photo.png',png],['manual.pdf',pdf]].map(([name,bytes]) =>
      `<Attachment><fileName>${name}</fileName><contents encoding="BASE64">${bytes}</contents></Attachment>`).join('');
    return new Response(`<response status="ok"><Product><Attachments>${attachments}</Attachments></Product></response>`,
      {headers:{'Content-Type':'text/xml'}});
  }
  if (url === 'https://www.googleapis.com/oauth2/v3/certs') return Response.json({ keys: [jwk] });
  assert.equal(url, 'https://oauth2.googleapis.com/token');

  const form = new URLSearchParams(options.body);
  assert.equal(form.get('client_id'), process.env.GOOGLE_OAUTH_CLIENT_ID);
  assert.equal(form.get('client_secret'), process.env.GOOGLE_OAUTH_CLIENT_SECRET);
  assert.match(form.get('redirect_uri'), /\/auth\/google\/callback$/);
  assert.match(form.get('code_verifier'), /^[A-Za-z0-9_-]{43,128}$/);

  const claims = JSON.parse(Buffer.from(form.get('code'), 'base64url'));
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    iss: 'https://accounts.google.com', aud: process.env.GOOGLE_OAUTH_CLIENT_ID, iat: now, exp: now + 60,
    ...claims,
  };
  const token = json({ alg: 'RS256', kid: jwk.kid }) + '.' + json(payload);
  const idToken = token + '.' + sign('sha256', Buffer.from(token), privateKey).toString('base64url');
  return Response.json({ id_token: idToken, access_token: 'synthetic', token_type: 'Bearer' });
};
