import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig', alg: 'RS256' };
const json = value => Buffer.from(JSON.stringify(value)).toString('base64url');

globalThis.fetch = async (input, options) => {
  const url = String(input);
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
