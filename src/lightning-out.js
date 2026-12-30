import { createHash, randomBytes } from 'node:crypto';

const COMPONENT = 'c-canvas-poc-lightning-out';
const STATE_TTL_MS = 10 * 60 * 1000;

/** Escapes values inserted into the Lightning Out demo page. */
function html(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

/** Converts the configured origins to fixed, HTTPS endpoints. */
function endpoints(config) {
  const salesforce = new URL(config.salesforceBaseUrl);
  const publicBase = new URL(config.publicBaseUrl);
  if (salesforce.protocol !== 'https:' || publicBase.protocol !== 'https:' ||
      salesforce.pathname !== '/' || publicBase.pathname !== '/' ||
      salesforce.search || publicBase.search || salesforce.hash || publicBase.hash) {
    throw new Error('Salesforce and public base URLs must be HTTPS origins');
  }
  return {
    salesforce: salesforce.origin,
    callback: `${publicBase.origin}/lightning-out/callback`
  };
}

/** Returns the public OAuth settings that must be supplied in Render. */
export function missingLightningOutSettings(config) {
  return [
    ['SALESFORCE_BASE_URL', config.salesforceBaseUrl],
    ['PUBLIC_BASE_URL', config.publicBaseUrl],
    ['LIGHTNING_OUT_CLIENT_ID', config.clientId],
    ['LIGHTNING_OUT_CLIENT_SECRET', config.clientSecret],
    ['LIGHTNING_OUT_APP_ID', config.appId]
  ].filter(([, value]) => !value).map(([name]) => name);
}

/** Implements the OAuth web-server + PKCE flow without browser-visible access tokens. */
export function createLightningOut(config, fetchImpl = fetch) {
  const pending = new Map();

  return async function handleLightningOut(requestUrl, res, send) {
    const missing = missingLightningOutSettings(config);
    if (missing.length) {
      send(res, 503, `<!doctype html><meta charset="utf-8"><title>Lightning Out setup</title>
        <h1>Lightning Out 2.0 setup</h1><p>Set these Render environment variables:</p>
        <pre>${html(missing.join('\n'))}</pre>`);
      return;
    }

    let urls;
    try {
      urls = endpoints(config);
      if (!/^1Us[A-Za-z0-9]{12}(?:[A-Za-z0-9]{3})?$/.test(config.appId)) {
        throw new Error('Invalid Lightning Out app ID');
      }
    } catch {
      send(res, 503, 'Invalid Lightning Out configuration', 'text/plain; charset=utf-8');
      return;
    }

    if (requestUrl.pathname === '/lightning-out') {
      for (const [key, value] of pending) {
        if (Date.now() - value.created > STATE_TTL_MS) pending.delete(key);
      }
      const state = randomBytes(32).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      pending.set(state, { verifier, created: Date.now() });
      const auth = new URL(`${urls.salesforce}/services/oauth2/authorize`);
      auth.search = new URLSearchParams({
        response_type: 'code', client_id: config.clientId, redirect_uri: urls.callback,
        scope: 'web', state, code_challenge: challenge, code_challenge_method: 'S256'
      }).toString();
      res.writeHead(302, { Location: auth.href, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      res.end();
      return;
    }

    const state = requestUrl.searchParams.get('state');
    const flow = state && pending.get(state);
    if (state) pending.delete(state);
    if (!flow || Date.now() - flow.created > STATE_TTL_MS) {
      send(res, 400, 'Invalid or expired OAuth state', 'text/plain; charset=utf-8');
      return;
    }
    if (requestUrl.searchParams.has('error')) {
      send(res, 400, 'Salesforce authorization was not completed', 'text/plain; charset=utf-8');
      return;
    }
    const code = requestUrl.searchParams.get('code');
    if (!code) {
      send(res, 400, 'Missing authorization code', 'text/plain; charset=utf-8');
      return;
    }

    try {
      const tokenResponse = await fetchImpl(`${urls.salesforce}/services/oauth2/token`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code', client_id: config.clientId,
          client_secret: config.clientSecret, redirect_uri: urls.callback,
          code, code_verifier: flow.verifier
        })
      });
      if (!tokenResponse.ok) throw new Error('OAuth token exchange failed');
      const token = await tokenResponse.json();
      if (typeof token.access_token !== 'string' || !token.access_token) {
        throw new Error('OAuth response has no access token');
      }

      const bridgeResponse = await fetchImpl(`${urls.salesforce}/services/oauth2/lightningoutsingleaccess`, {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ access_token: token.access_token, lightning_out_app_id: config.appId })
      });
      if (!bridgeResponse.ok) throw new Error('Lightning Out UI Bridge failed');
      const bridge = await bridgeResponse.json();
      const frontdoor = new URL(bridge.frontdoor_uri);
      if (frontdoor.protocol !== 'https:' || frontdoor.origin !== urls.salesforce ||
          frontdoor.pathname !== '/secur/frontdoor.jsp') {
        throw new Error('Invalid frontdoor URL');
      }

      send(res, 200, `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lightning Out 2.0 POC</title></head><body>
<h1>Salesforce in the external app</h1>
<p>The component below runs in Salesforce, embedded through Lightning Out 2.0.</p>
<p id="lightning-out-status" role="status">Connecting to Salesforce…</p>
<script async src="${html(`${urls.salesforce}/lightning/lightning.out.latest/index.iife.prod.js`)}"></script>
<lightning-out-application app-id="${html(config.appId)}" components="${COMPONENT}" frontdoor-url="${html(frontdoor.href)}"></lightning-out-application>
<${COMPONENT}></${COMPONENT}>
<script>
  const status = document.getElementById('lightning-out-status');
  const app = document.querySelector('lightning-out-application');
  app.addEventListener('lo.application.ready', () => { status.textContent = 'Salesforce session ready.'; });
  app.addEventListener('lo.component.ready', () => { status.textContent = 'Salesforce component ready.'; });
  app.addEventListener('lo.application.error', () => { status.textContent = 'Salesforce session failed. Check the browser console and org setup.'; });
  app.addEventListener('lo.component.error', () => { status.textContent = 'Salesforce component failed. Check the browser console and org setup.'; });
</script></body></html>`);
    } catch {
      send(res, 502, 'Salesforce authentication failed. Check the OAuth app, scopes, and Lightning Out setup.', 'text/plain; charset=utf-8');
    }
  };
}
