import { SaxesParser } from 'saxes';

const endpoint = 'https://eurofaktura.com/WebServicesHR/API';
const configuration = ['ERACUNI_API_USERNAME', 'ERACUNI_API_SECRET_KEY', 'ERACUNI_API_TOKEN', 'ERACUNI_PROBE_PRODUCT_CODE'];
const maxResponseBytes = 128 * 1024;
const xmlEntities = { '&': '&amp;', '"': '&quot;', '<': '&lt;', '>': '&gt;' };
const attribute = value => value.replace(/[&"<>]/g, character => xmlEntities[character]);

async function readProduct(response) {
  const parser = new SaxesParser();
  const path = [];
  let status;
  let credentialsRejected = false;
  let productNotFound = false;
  let productCode = '';
  let codes = 0;
  const atCode = () => path.length === 3 && path[1] === 'Product' && path[2] === 'productCode';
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
  const readCode = value => { if (atCode()) productCode += value; };
  parser.on('text', readCode);
  parser.on('cdata', readCode);

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxResponseBytes) throw new Error('XML response too large');
      parser.write(decoder.decode(value, { stream: true }));
    }
    parser.write(decoder.decode()).close();
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  return { status, credentialsRejected, productNotFound, productCode: codes === 1 ? productCode.trim() : null };
}

function readConfiguration(env) {
  const values = configuration.map(name => env[name]?.trim() || '');
  return values.some(value => !value || value.length > 512 || /[\u0000-\u001f\u007f]/.test(value)) ? null : values;
}

export function isERacuniConfigured(env) {
  return readConfiguration(env) !== null;
}

export function createERacuniCheck(env, fetchImpl = globalThis.fetch) {
  const values = readConfiguration(env);
  if (!values) {
    return async () => ({ status: 503, result: 'not_configured' });
  }
  const [username, secretKey, token, productCode] = values;
  const message = `<?xml version="1.0" encoding="utf-8"?>
<request>
  <login username="${attribute(username)}" secretKey="${attribute(secretKey)}" token="${attribute(token)}" />
  <method name="ProductGetByCode">
    <parameter name="productCode" value="${attribute(productCode)}" />
  </method>
</request>`;

  async function checkProvider() {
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
        return { status: 200, result: 'verified' };
      }
    } catch {
      return fallback;
    }
    return fallback;
  }

  let pending;
  let last;
  return async () => {
    if (last && Date.now() - last.checkedAt < 5000) return last.report;
    if (!pending) {
      pending = checkProvider().then(report => {
        last = { checkedAt: Date.now(), report };
        return report;
      }).finally(() => { pending = undefined; });
    }
    return pending;
  };
}
