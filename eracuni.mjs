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
  const values = readConfiguration(env, credentialNames);
  if (!values) return async () => ({ status: 503, result: 'not_configured' });
  const [username, secretKey, token] = values;
  const message = `<?xml version="1.0" encoding="utf-8"?>
<request><login username="${attribute(username)}" secretKey="${attribute(secretKey)}" token="${attribute(token)}"/>
<method name="ProductList"/></request>`;
  let pending = false;
  let retryAt = 0;
  return async () => {
    if (pending || Date.now() < retryAt) return { status: 429, result: 'busy' };
    pending = true;
    retryAt = Date.now() + 1500;
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(25000),
        headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/xml, text/xml' },
        body: message,
      });
      const type = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
      if (!response.ok || !response.body || !['application/xml','text/xml'].includes(type)) {
        await response.body?.cancel().catch(() => {});
        const result = response.status === 401 ? 'credentials_rejected' : response.status === 403 ? 'provider_rejected'
          : response.ok ? 'invalid_response' : 'unavailable';
        return { status: result === 'unavailable' ? 503 : 502, result };
      }
      const { products, status, credentialsRejected } = await readProductList(response);
      if (status === 'ok') return { status: 200, result: 'ready', products };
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
