import { createHash, randomBytes } from 'node:crypto';
import * as oidc from 'openid-client';

export const googleCallbackPath = '/auth/google/callback';
const lifetime = 300;
const googleIssuer = 'https://accounts.google.com';

export function createGoogleSso(env, origin) {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  const url = new URL(origin);
  const secure = url.protocol === 'https:';
  if (!clientId || !clientSecret || (!secure && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return null;

  const configuration = new oidc.Configuration({
    issuer: googleIssuer,
    authorization_endpoint: googleIssuer + '/o/oauth2/v2/auth',
    token_endpoint: 'https://oauth2.googleapis.com/token',
    jwks_uri: 'https://www.googleapis.com/oauth2/v3/certs',
    id_token_signing_alg_values_supported: ['RS256'],
  }, clientId, { id_token_signed_response_alg: 'RS256' }, oidc.ClientSecretPost(clientSecret));
  configuration.timeout = 8;
  oidc.enableNonRepudiationChecks(configuration);

  const callback = new URL(googleCallbackPath, origin);
  const pending = new Map();
  const cookie = (value, age) => `tracto_google_flow=${value}; Path=${googleCallbackPath}; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;

  return {
    clearCookie: cookie('', 0),
    async start({ sessionHash, accountId } = {}) {
      const now = Date.now();
      for (const [id, flow] of pending) if (flow.expires <= now) pending.delete(id);
      if (pending.size >= 1000) return null;
      const browserKey = randomBytes(32).toString('hex');
      const flow = {
        expires: now + lifetime * 1000,
        state: oidc.randomState(),
        nonce: oidc.randomNonce(),
        verifier: oidc.randomPKCECodeVerifier(),
        sessionHash, accountId,
      };
      const target = oidc.buildAuthorizationUrl(configuration, {
        redirect_uri: callback.href,
        scope: 'openid email',
        code_challenge_method: 'S256',
        code_challenge: await oidc.calculatePKCECodeChallenge(flow.verifier),
        state: flow.state,
        nonce: flow.nonce,
        prompt: 'select_account',
      });
      if (pending.size >= 1000) return null;
      pending.set(browserKey, flow);
      return { location: target.href, cookie: cookie(browserKey, lifetime) };
    },
    consume(cookieHeader, state) {
      const key = cookieHeader?.match(/(?:^|;\s*)tracto_google_flow=([a-f0-9]{64})(?:;|$)/)?.[1];
      const flow = pending.get(key);
      if (!flow || flow.expires <= Date.now() || state !== flow.state) return null;
      pending.delete(key);
      return flow;
    },
    async verify(search, flow) {
      const response = new URL(callback);
      response.search = search;
      const tokens = await oidc.authorizationCodeGrant(configuration, response, {
        expectedState: flow.state,
        expectedNonce: flow.nonce,
        pkceCodeVerifier: flow.verifier,
      });
      const { sub, email, email_verified: verified } = tokens.claims() ?? {};
      if (verified !== true || typeof email !== 'string' || typeof sub !== 'string' || !sub) return null;
      return { email: email.toLowerCase(), subject: createHash('sha256').update(sub).digest('hex') };
    },
  };
}
