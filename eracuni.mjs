import { SaxesParser } from 'saxes';

const endpoint = 'https://eurofaktura.com/WebServicesHR/API';
const configuration = ['ERACUNI_API_USERNAME', 'ERACUNI_API_SECRET_KEY', 'ERACUNI_API_TOKEN', 'ERACUNI_PROBE_PRODUCT_CODE'];
const maxResponseBytes = 128 * 1024;
const xmlEntities = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' };
const attribute = value => value.replace(/[&"<>]/g, character => xmlEntities[character]);

async function parseXml(response, parser, limit) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error('XML response too large');
      parser.write(decoder.decode(value, { stream: true }));
    }
    parser.write(decoder.decode()).close();
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
}

async function readProduct(response) {
  const parser = new SaxesParser();
  const path = [];
  let status;
  let credentialsRejected = false;
  let productNotFound = false;
  let productCode = '';
  let productStatus = '';
  let codes = 0;
  const atCode = () => path.length === 3 && path[1] === 'Product' && path[2] === 'productCode';
  const atStatus = () => path.length === 3 && path[1] === 'Product' && path[2] === 'status';
  parser.on('doctype', () => { throw new Error('Unexpected XML document type'); });
  parser.on('opentag', tag => {
    if (!path.length) {
      if (tag.name !== 'response') throw new Error('Unexpected XML response');
      status = tag.attributes.status;
    }
    if (atCode()) throw new Error('Unexpected product code content');
    path.push(tag.name);
    if (atCode()) codes++;
    if (path.length === 2 && tag.name === 'error') {
      const description = tag.attributes.description || '';
      credentialsRejected ||= /korisničko\s+ime\s+ili\s+(?:zaporka|lozinka)|(?:invalid|incorrect|wrong)\s+(?:username|user name|password|credentials)/iu.test(description);
      productNotFound ||= /can\s*not\s+find\s+product\s+for\s+code/iu.test(description);
    }
  });
  parser.on('closetag', () => path.pop());
  const readField = value => {
    if (atCode()) productCode += value;
    if (atStatus()) productStatus += value;
  };
  parser.on('text', readField);
  parser.on('cdata', readField);

  await parseXml(response, parser, maxResponseBytes);
  const inactive = ['inactive', 'false'].includes(productStatus.trim().toLowerCase());
  return { status, credentialsRejected, productNotFound, inactive, productCode: codes === 1 ? productCode.trim() : null };
}

const isApiValue = value => typeof value === 'string' && Boolean(value.trim()) &&
  value.length <= 512 && !/[\u0000-\u001f\u007f]/.test(value);

function readConfiguration(env, names = configuration) {
  const values = names.map(name => env[name]?.trim() || '');
  return values.every(isApiValue) ? values : null;
}

export function isERacuniConfigured(env) {
  return readConfiguration(env) !== null;
}

export function createERacuniCheck(env, fetchImpl = globalThis.fetch) {
  const values = readConfiguration(env);
  if (!values) {
    return async () => ({ status: 503, result: 'not_configured' });
  }
  const [username, secretKey, token, probeCode] = values;

  async function checkProvider(productCode) {
    const message = `<?xml version="1.0" encoding="utf-8"?>
<request>
  <login username="${attribute(username)}" secretKey="${attribute(secretKey)}" token="${attribute(token)}" />
  <method name="ProductGetByCode">
    <parameter name="productCode" value="${attribute(productCode)}" />
  </method>
</request>`;
    let response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(7000),
        headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/xml, text/xml' },
        body: message,
      });
    } catch {
      return { status: 503, result: 'unavailable' };
    }
    if (response.status === 429 || response.status === 503) {
      await response.body?.cancel().catch(() => {});
      return { status: 503, result: 'unavailable' };
    }
    const fallback = response.ok ? { status: 502, result: 'invalid_response' }
      : response.status === 401 ? { status: 502, result: 'credentials_rejected' }
      : response.status === 403 ? { status: 502, result: 'provider_rejected' }
      : { status: 503, result: 'unavailable' };
    try {
      const contentType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (!['application/xml', 'text/xml'].includes(contentType) || !response.body) {
        await response.body?.cancel().catch(() => {});
        return fallback;
      }
      const product = await readProduct(response);
      if (product.status === 'error') {
        if (product.credentialsRejected || response.status === 401) return { status: 502, result: 'credentials_rejected' };
        return { status: 502, result: product.productNotFound ? 'product_not_found' : 'provider_rejected' };
      }
      if (response.ok && product.status === 'ok' && product.productCode === productCode) {
        return { status: 200, result: product.inactive ? 'product_inactive' : 'verified' };
      }
    } catch {
      return fallback;
    }
    return fallback;
  }

  let pending;
  let last;
  let retryAt = 0;
  return async requestedCode => {
    const code = requestedCode === undefined ? probeCode : requestedCode;
    if (!isApiValue(code)) return { status: 422, result: 'invalid_code' };
    const sku = code.trim();
    let report;
    if (last?.sku === sku && Date.now() - last.checkedAt < 5000) {
      report = last.report;
    } else {
      if (pending?.sku !== sku) {
        if (pending || Date.now() < retryAt) return { status: 429, result: 'busy' };
        retryAt = Date.now() + 1100;
        const request = checkProvider(sku).then(outcome => {
          last = { sku, checkedAt: Date.now(), report: outcome };
          return outcome;
        }).finally(() => { pending = undefined; });
        pending = { sku, request };
      }
      report = await pending.request;
    }
    return requestedCode === undefined && report.result === 'product_inactive'
      ? { status: 200, result: 'verified' }
      : report;
  };
}

const catalogLimit = 5 * 1024 * 1024;
const maxProducts = 10000;
const credentialNames = configuration.slice(0, 3);

export function isERacuniCatalogConfigured(env) {
  return readConfiguration(env, credentialNames) !== null;
}

async function readProductList(response) {
  const parser = new SaxesParser();
  let status, product;
  let depth = 0;
  let credentialsRejected = false;
  const products = [];
  const nodes = [];
  parser.on('doctype', () => { throw new Error('Unexpected XML document type'); });
  parser.on('opentag', ({ name, attributes }) => {
    depth++;
    if (depth > 20) throw new Error('XML response exceeds nesting limit');
    if (depth === 1) {
      if (name !== 'response') throw new Error('Unexpected XML response');
      status = attributes.status;
    } else if (depth === 2 && status === 'ok') {
      if (name !== 'Product' || products.length >= maxProducts) throw new Error('Unexpected or oversized product list');
      product = [];
    } else if (depth === 2 && name === 'error') {
      credentialsRejected ||= /(?:zaporka|lozinka|incorrect credentials|invalid credentials|incorrect password)/iu.test(attributes.description || '');
    } else if (product && depth >= 3) {
      const field = { name, value: '' };
      if (Object.keys(attributes).length) field.attributes = { ...attributes };
      const parent = nodes.at(-1);
      const children = parent ? (parent.children ??= []) : product;
      children.push(field);
      nodes.push(field);
    }
  });
  const append = value => {
    const field = nodes.at(-1);
    if (field) field.value += value;
  };
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', () => {
    if (product && depth >= 3) {
      const field = nodes.pop();
      field.value = field.value.trim();
    }
    if (product && depth === 2) {
      const codes = product.filter(field => field.name === 'productCode');
      if (codes.length !== 1 || !isApiValue(codes[0].value)) throw new Error('Missing product code');
      products.push(product);
      product = undefined;
    }
    depth--;
  });
  await parseXml(response, parser, catalogLimit);
  return { products, status, credentialsRejected };
}

export function createERacuniCatalog(env, fetchImpl = globalThis.fetch) {
  return createERacuniList(env, fetchImpl, 'ProductList', readProductList, 'products');
}

export function createERacuniPartners(env, fetchImpl = globalThis.fetch) {
  return createERacuniList(env, fetchImpl, 'PartnerList', readPartnerList, 'partners');
}

function createERacuniList(env, fetchImpl, method, readList, field) {
  const values = readConfiguration(env, credentialNames);
  if (!values) return async () => ({ status: 503, result: 'not_configured' });
  const [username, secretKey, token] = values;
  const message = `<?xml version="1.0" encoding="utf-8"?>
<request><login username="${attribute(username)}" secretKey="${attribute(secretKey)}" token="${attribute(token)}"/>
<method name="${method}"/></request>`;
  let pending = false;
  let retryAt = 0;
  return async () => {
    if (pending || Date.now() < retryAt) return { status: 429, result: 'busy' };
    pending = true;
    retryAt = Date.now() + 1500;
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(method === 'PartnerList' ? 45000 : 25000),
        headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/xml, text/xml' },
        body: message,
      });
      const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      const readProviderError = method === 'PartnerList' && response.status === 500;
      if ((!response.ok && !readProviderError) || !response.body || !['application/xml','text/xml'].includes(type)) {
        await response.body?.cancel().catch(() => {});
        const result = response.status === 401 ? 'credentials_rejected' : response.status === 403 ? 'provider_rejected'
          : response.ok ? 'invalid_response' : 'unavailable';
        return { status: result === 'unavailable' ? 503 : 502, result };
      }
      const { [field]: records, status, credentialsRejected } = await readList(response);
      if (response.ok && status === 'ok') return { status: 200, result: 'ready', [field]: records };
      if (status !== 'error') return { status: 502, result: 'invalid_response' };
      return { status: 502, result: credentialsRejected ? 'credentials_rejected' : 'provider_rejected' };
    } catch (error) {
      return error?.name === 'TimeoutError' || error instanceof TypeError
        ? { status: 503, result: 'unavailable' }
        : { status: 502, result: 'invalid_response' };
    } finally {
      pending = false;
    }
  };
}

const partnerFields = new Set(['documentID', 'companyName', 'firstName', 'lastName', 'personalID', 'vatID', 'taxNumber', 'eMail', 'mobilePhone']);
const partnerAddressFields = new Set(['type', 'street', 'postalCode', 'city', 'country', 'telephone', 'eMail']);
const contactFieldLimit = 512;

function mapPartner({ fields, addresses }) {
  const address = addresses.find(item => item.type === 'Primary')
    ?? addresses.find(item => item.type === 'Invoicing')
    ?? {};
  const fullName = [fields.firstName, fields.lastName].filter(Boolean).join(' ');
  const email = [fields.eMail, address.eMail].filter(Boolean).join(',').split(/[,;]/)
    .map(value => value.trim()).find(value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
  const city = [address.postalCode, address.city].filter(Boolean).join(' ');
  return Object.fromEntries(Object.entries({
    eracuniPartnerId: isApiValue(fields.documentID) ? fields.documentID : undefined,
    name: fields.companyName || fullName,
    oib: fields.personalID || fields.vatID || fields.taxNumber,
    person: fields.companyName ? fullName : undefined,
    email,
    phone: fields.mobilePhone || address.telephone,
    businessAddress: [address.street, city].filter(Boolean).join(', '),
    region: address.city,
    country: /^[a-z]{2}$/i.test(address.country || '') ? address.country.toUpperCase() : undefined,
  }).filter(([, value]) => value));
}

async function readPartnerList(response) {
  const parser = new SaxesParser();
  const path = [];
  const partners = [];
  let status, credentialsRejected = false, partner, address, value = '';
  const atAddress = () => path[2] === 'Addresses' && path[3] === 'Address';
  const acceptsField = () => partner && ((path.length === 3 && partnerFields.has(path[2]))
    || (path.length === 5 && atAddress() && partnerAddressFields.has(path[4])));
  parser.on('doctype', () => { throw new Error('Unexpected XML document type'); });
  parser.on('opentag', ({ name, attributes }) => {
    if (acceptsField()) throw new Error('Unexpected partner field content');
    path.push(name);
    if (path.length > 24) throw new Error('XML response exceeds nesting limit');
    if (path.length === 1) {
      if (name !== 'response') throw new Error('Unexpected XML response');
      status = attributes.status;
    } else if (path.length === 2 && status === 'ok') {
      if (name !== 'Partner' || partners.length >= 10000) throw new Error('Unexpected or oversized partner list');
      partner = { fields: {}, addresses: [] };
    } else if (path.length === 2 && name === 'error') {
      credentialsRejected ||= /(?:zaporka|lozinka|incorrect credentials|invalid credentials|incorrect password)/iu.test(attributes.description || '');
    } else if (partner && path.length === 4 && atAddress()) {
      address = {};
    }
    if (acceptsField()) value = '';
  });
  const readField = text => {
    if (acceptsField()) value = (value + text).slice(0, contactFieldLimit + 1);
  };
  parser.on('text', readField);
  parser.on('cdata', readField);
  parser.on('closetag', () => {
    if (acceptsField() && value.length <= contactFieldLimit) {
      const record = path.length === 3 ? partner.fields : address;
      record[path.at(-1)] = value.trim();
    }
    if (partner && path.length === 4 && atAddress()) partner.addresses.push(address);
    if (partner && path.length === 2) {
      partners.push(mapPartner(partner));
      partner = undefined;
    }
    path.pop();
  });
  await parseXml(response, parser, 24 * 1024 * 1024);
  return { partners, status, credentialsRejected };
}

const mediaLimit = 16 * 1024 * 1024;
const fileLimit = 5 * 1024 * 1024;
const maxAttachments = 50;

function supportedAttachment({ fileName, contents, encoding }) {
  if (encoding !== 'BASE64' || !contents.length || contents.length > Math.ceil(fileLimit / 3) * 4) return;
  const bytes = Buffer.from(contents, 'base64');
  if (!bytes.length || bytes.length > fileLimit || bytes.toString('base64') !== contents) return;
  fileName = fileName.trim();
  if (!fileName || fileName.length > 150 || /[\p{Cc}\p{Cf}\\/]/u.test(fileName)) return;
  const suffix = fileName.toLowerCase().split('.').at(-1);
  let mimeType;
  if (suffix === 'png' && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a') mimeType = 'image/png';
  if ((suffix === 'jpg' || suffix === 'jpeg') && bytes.subarray(0,3).toString('hex') === 'ffd8ff') mimeType = 'image/jpeg';
  if (suffix === 'webp' && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP') mimeType = 'image/webp';
  if (suffix === 'pdf' && bytes.toString('ascii',0,5) === '%PDF-') mimeType = 'application/pdf';
  if (mimeType) return { fileName, mimeType, contents };
}

async function readAttachments(response) {
  const parser = new SaxesParser();
  const path = [];
  const files = [];
  let status, attachment, absent = false, skipped = 0;
  let attachments = 0;
  parser.on('doctype', () => { throw new Error('Unexpected XML document type'); });
  parser.on('opentag', ({ name, attributes }) => {
    path.push(name);
    if (path.length > 20) throw new Error('XML response exceeds nesting limit');
    const node = path.join('/');
    if (path.length === 1) {
      if (name !== 'response') throw new Error('Unexpected XML response');
      status = attributes.status;
    }
    if (node === 'response/error') {
      absent = /\b(?:does not have (?:any )?attach(?:e)?ments|no attachments|nema privitaka)\b/iu.test(attributes.description || '');
    }
    if (node === 'response/Product/Attachments/Attachment') {
      if (++attachments > maxAttachments) throw new Error('Too many attachments');
      attachment = { fileName:'', contents:'', encoding:'' };
    }
    if (attachment && path.length === 5 && name === 'contents') attachment.encoding = attributes.encoding;
  });
  const append = value => {
    if (!attachment || path.length !== 5) return;
    if (path.at(-1) === 'fileName') attachment.fileName += value;
    if (path.at(-1) === 'contents') attachment.contents += value.replace(/\s/gu,'');
  };
  parser.on('text', append);
  parser.on('cdata', append);
  parser.on('closetag', () => {
    if (attachment && path.length === 4) {
      const file = supportedAttachment(attachment);
      if (file) files.push(file);
      else skipped++;
      attachment = undefined;
    }
    path.pop();
  });
  await parseXml(response, parser, mediaLimit);
  return { status, files, absent, skipped };
}

export function createERacuniMedia(env, fetchImpl = globalThis.fetch) {
  const credentials = readConfiguration(env, credentialNames);
  if (!credentials) return async () => ({ status:503, result:'not_configured' });
  const [username, secretKey, token] = credentials.map(attribute);
  let pending = false;
  let retryAt = 0;
  return async code => {
    if (!isApiValue(code)) return { status:422, result:'invalid_code' };
    if (pending || Date.now() < retryAt) return { status:429, result:'busy' };
    pending = true;
    retryAt = Date.now() + 1500;
    try {
      const response = await fetchImpl(endpoint, {
        method:'POST', redirect:'error', signal:AbortSignal.timeout(25000),
        headers:{ 'Content-Type':'application/octet-stream', Accept:'application/xml, text/xml' },
        body:`<?xml version="1.0" encoding="utf-8"?>
<request><login username="${username}" secretKey="${secretKey}" token="${token}"/>
<method name="ProductImageList"><parameter name="productCode" value="${attribute(code.trim())}"/></method></request>`,
      });
      if (response.status === 429 || response.status === 503) {
        await response.body?.cancel().catch(() => {});
        return { status:503, result:'unavailable' };
      }
      const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (!response.body || !['application/xml','text/xml'].includes(type)) {
        await response.body?.cancel().catch(() => {});
        return response.ok ? { status:502, result:'invalid_response' } : { status:503, result:'unavailable' };
      }
      const { status, files, absent, skipped } = await readAttachments(response);
      if (response.ok && status === 'ok') return { status:200, result:'ready', files, skipped };
      if (status === 'error' && absent && (response.ok || response.status === 500)) {
        return { status:200, result:'ready', files:[], skipped:0 };
      }
      return { status:502, result:'provider_rejected' };
    } catch (error) {
      return error?.name === 'TimeoutError' || error instanceof TypeError
        ? { status:503, result:'unavailable' } : { status:502, result:'invalid_response' };
    } finally {
      pending = false;
    }
  };
}

export function isERacuniPriceListDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}

const priceFields = ['grossPrice','retailPrice','purchasePrice'];
const priceListFields = new Set([...priceFields,'productPriceListCurrency','validFrom','validTo']);

async function readPriceList(response) {
  const parser = new SaxesParser();
  const items = [];
  let depth = 0, status, absent = false, item, field;
  parser.on('doctype',()=>{throw new Error('Unexpected XML document type');});
  parser.on('opentag',({name,attributes})=>{
    depth++;
    if (depth > 12) throw new Error('XML response exceeds nesting limit');
    if (depth === 1) {
      if (name !== 'response') throw new Error('Unexpected price-list response');
      status = attributes.status;
    } else if (depth === 2 && status === 'ok') {
      if (name !== 'PriceListItem' || items.length >= 1000) throw new Error('Unexpected price-list item');
      item = {};
    } else if (depth === 2 && status === 'error' && name === 'error') {
      absent ||= /\b(?:no price list exists for product|use of price list for this product is disabled)\b/iu.test(attributes.description||'');
    } else if (depth === 3 && item && priceListFields.has(name)) {
      if (Object.hasOwn(item,name)) throw new Error('Duplicate price-list field');
      field = name;
      item[field] = '';
    } else if (field) {
      throw new Error('Nested price-list field');
    }
  });
  const append = value => { if (field) item[field] += value; };
  parser.on('text',append);
  parser.on('cdata',append);
  parser.on('closetag',()=>{
    if (depth === 3 && field) {
      item[field] = item[field].trim();
      field = undefined;
    }
    if (depth === 2 && item) {
      if (item.productPriceListCurrency !== 'EUR' || !priceFields.some(name=>item[name]) ||
          priceFields.some(name=>item[name] && !/^\d{1,12}(?:\.\d{1,5})?$/.test(item[name])) ||
          ['validFrom','validTo'].some(name=>item[name] && !isERacuniPriceListDate(item[name])) ||
          (item.validFrom && item.validTo && item.validFrom > item.validTo)) throw new Error('Invalid price-list entry');
      items.push(item);
      item = undefined;
    }
    depth--;
  });
  await parseXml(response,parser,1024*1024);
  return {status,items,absent};
}

export function createERacuniPriceList(env,fetchImpl = globalThis.fetch) {
  const credentials = readConfiguration(env,credentialNames);
  if (!credentials) return async () => ({status:503,result:'not_configured'});
  const [username,secretKey,token] = credentials.map(attribute);
  let pending = false;
  let retryAt = 0;
  return async (sku,date) => {
    if (!isApiValue(sku)) return {status:422,result:'invalid_code'};
    if (!isERacuniPriceListDate(date)) return {status:422,result:'invalid_date'};
    if (pending || Date.now() < retryAt) return {status:429,result:'busy'};
    pending = true;
    retryAt = Date.now()+1500;
    try {
      const response = await fetchImpl(endpoint,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
        headers:{'Content-Type':'application/octet-stream',Accept:'application/xml, text/xml'},
        body:`<?xml version="1.0" encoding="utf-8"?>
<request><login username="${username}" secretKey="${secretKey}" token="${token}"/>
<method name="ProductPriceListGet"><parameter name="productCode" value="${attribute(sku.trim())}"/>
<parameter name="priceListCurrency" type="String" value="EUR"/>
<parameter name="priceListDate" type="Date" value="${date}"/></method></request>`,
      });
      const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if ([429,503].includes(response.status) || !response.body || !['application/xml','text/xml'].includes(type)) {
        await response.body?.cancel().catch(()=>{});
        return response.ok ? {status:502,result:'invalid_response'} : {status:503,result:'unavailable'};
      }
      const {status,items,absent} = await readPriceList(response);
      if (response.ok && status === 'ok' && items.length) return {status:200,result:'ready',items};
      if ((response.ok && status === 'ok') || (status === 'error' && absent && (response.ok || response.status === 500))) {
        return {status:200,result:'no_price_list'};
      }
      return {status:502,result:'provider_rejected'};
    } catch (error) {
      return error?.name === 'TimeoutError' || error instanceof TypeError
        ? {status:503,result:'unavailable'} : {status:502,result:'invalid_response'};
    } finally {
      pending = false;
    }
  };
}

function invoiceRows(rows,partnerId) {
  const validDate=s=>isERacuniPriceListDate(s);
  const decimal=value=>{
    if (!/^-?\d+(\.\d+)?$/.test(String(value)) || !Number.isFinite(+value)) throw Error('Invalid invoice amount');
    return +value;
  };
  const ids=new Set();
  return rows.map(x=>{
    if (String(x.buyerDocumentID)!==partnerId || x.status!=='IssuedInvoice' ||
        !x.documentID || ids.has(x.documentID) || !validDate(x.date) || !validDate(x.paymentDueDate)) throw Error('Invalid invoice');
    ids.add(x.documentID);
    if (x.documentCurrency!=='EUR') throw Error('currency');
    const amount=decimal(x.documentAmount);
    const balance=decimal(x.amountLeftToBePaid);
    const payments=(x.PaymentRecords||[]).map(p=>p.paymentDate).filter(validDate).sort();
    const items=(x.Items||[]).flatMap(item=>{
      if (!item.productCode || !(item.quantity>0) || !(item.amount>0)) return [];
      const qty=decimal(item.quantity);
      return [{sku:String(item.productCode),name:String(item.productName||item.productCode),
        qty,price:decimal(item.amount)/qty,unit:String(item.unit||'')}];
    });
    return {kind:'invoice',items,id:String(x.documentID),title:String(x.number||x.documentID),date:x.date,
      due:x.paymentDueDate,amount,paid:Math.round((amount-balance)*100)/100,net:decimal(x.totalNetAmount),
      paidOn:balance===0?payments.at(-1):undefined};
  });
}

export function createERacuniInvoices(env,fetchImpl=globalThis.fetch) {
  const config=readConfiguration(env,credentialNames);
  const pending=new Map();
  async function load(partnerId) {
    const [username,secretKey,token]=config;
    // Each split request must have time to reach the front of the shared queue.
    const deadline=AbortSignal.timeout(90000);
    let requests=0;
    async function read(range={}) {
      if (++requests>24) throw Error('limit');
      const signal=AbortSignal.any([deadline,AbortSignal.timeout(30000)]);
      const response=await fetchImpl(endpoint,{method:'POST',redirect:'error',signal,
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify({username,secretKey,token,method:'SalesInvoiceList',
          parameters:{buyerDocumentID:partnerId,status:'IssuedInvoice',...range}})});
      if (![200,500].includes(response.status)) throw Error('unavailable');
      const chunks=[];
      let size=0;
      for await (const chunk of response.body) {
        size+=chunk.length;
        if(size>24*1024*1024) throw Error('limit');
        chunks.push(chunk);
      }
      const result=JSON.parse(Buffer.concat(chunks).toString()).response;
      if (result?.status==='error' && /(?:pristup|račun|korisnik).{0,55}onemogućen|(?:account|access|user).{0,55}disabled/i.test(result.description)) throw Error('account_disabled');
      if (result?.status==='error' && /#noDocumentsFound\b/.test(result.description)) return [];
      if(!response.ok || result?.status!=='ok' || !Array.isArray(result.result)) throw Error('provider');
      if(result.result.length<500) return result.result;
      // Split saturated periods, never return an incomplete balance.
      const start=Date.parse(range.dateFrom||'1900-01-01'), end=Date.parse(range.dateTo||'2100-12-31');
      if(start>=end) throw Error('limit');
      const mid=Math.floor((start+end)/172800000)*86400000;
      const iso=n=>new Date(n).toISOString().slice(0,10);
      return [...await read({dateFrom:iso(start),dateTo:iso(mid)}),
        ...await read({dateFrom:iso(mid+86400000),dateTo:iso(end)})];
    }
    try {
      return {status:200,invoices:invoiceRows(await read(),partnerId)};
    } catch (error) {
      return {status:502,result:['currency','limit','account_disabled'].includes(error.message)?error.message:'unavailable'};
    }
  }
  return async partnerId=>{
    if (!config) return {status:503,result:'not_configured'};
    if (typeof partnerId!=='string'||!isApiValue(partnerId)) return {status:422,result:'not_linked'};
    if (pending.has(partnerId)) return pending.get(partnerId);
    if (pending.size>=3) return {status:429,result:'busy'};
    const request=load(partnerId).finally(()=>pending.delete(partnerId));
    pending.set(partnerId,request);
    return request;
  };
}

export function createERacuniStock(env,fetchImpl=globalThis.fetch) {
  const config=readConfiguration(env,credentialNames);
  return async ()=>{
    if (!config) return null;
    const [username,secretKey,token]=config;
    try {
      const response=await fetchImpl(endpoint,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'Content-Type':'application/json',Accept:'application/json'},
        body:JSON.stringify({username,secretKey,token,method:'WarehouseGetArticleStockQuantity',
          parameters:{queryType:'cumulativeForAllWarehouses'}})
      });
      if (!response.ok) return null;
      let size=0;
      const chunks=[];
      for await (const chunk of response.body) {
        size+=chunk.length;
        if(size>catalogLimit) return null;
        chunks.push(chunk);
      }
      const payload=JSON.parse(Buffer.concat(chunks).toString()).response;
      if(payload?.status!=='ok'||!Array.isArray(payload.result)||payload.result.length>=maxProducts) return null;
      const quantities=new Map();
      for (const {StockQuantityInfo:item} of payload.result) {
        const sku=item?.productCode?.trim().toUpperCase();
        if (!isApiValue(sku)||quantities.has(sku)||!(/^-?\d+(\.\d+)?$/).test(String(item.quantityOnStock))||
            !Number.isFinite(Number(item.quantityOnStock))) return null;
        quantities.set(sku,Number(item.quantityOnStock));
      }
      return {at:new Date().toISOString(),quantities:[...quantities]};
    } catch { return null; }
  };
}

// A linked directory entry must still refer to the same ERP record after subsequent imports.
export function invoicePartner(record,records,directory,version) {
  if(!record?.eracuniPartnerId)return null;
  const customer=record.status==='Kupac'||record.lifecycle==='customer';
  if(!record.tabidooId){
    const uniqueLead=record.lifecycle==='lead'&&!records.some(other=>other!==record&&String(other.eracuniPartnerId)===String(record.eracuniPartnerId));
    return (customer||uniqueLead)&&!record.tabidooErpLink?record.eracuniPartnerId:null;
  }
  const clean=value=>String(value??'').trim().toUpperCase().replace(/^HR/,'').replace(/[\s.-]/g,'');
  const oib=clean(directory?.partners.get(String(record.tabidooId)));
  if(oib&&clean(record.oib)&&oib!==clean(record.oib))return null;
  if(record.tabidooErpLink){
    const source=records.find(r=>r.id===record.tabidooErpLink.source);
    if(!oib||directory.version!==version||source?.tabidooId||source?.eracuniPartnerId!==record.eracuniPartnerId||
       clean(source.oib)!==oib)return null;
  }else if(!customer&&(!oib||oib!==clean(record.oib)||directory.version!==version))return null;
  return record.eracuniPartnerId;
}
