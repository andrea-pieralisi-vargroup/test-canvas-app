import { createServer } from 'node:http';
import { verifySignedRequest } from './canvas.js';
import { createLightningOut } from './lightning-out.js';

const MAX_BODY_BYTES = 1024 * 1024;

/** Escapes text before inserting it into HTML. */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

/** Wraps content in the app's HTML page layout. */
function page(title, content) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <style>
    :root { color-scheme: light; font-family: system-ui, sans-serif; }
    body { margin: 0; padding: 2rem; background: #f3f6fb; color: #17233c; }
    main { max-width: 640px; margin: 2rem auto; padding: 2rem; background: white;
      border: 1px solid #dce5f2; border-radius: 14px; box-shadow: 0 8px 24px #17233c0d; }
    h1 { margin-top: 0; font-size: 1.7rem; }
    p { line-height: 1.5; }
    button { padding: .65rem 1rem; border: 0; border-radius: 6px; background: #1663c7;
      color: white; font: inherit; cursor: pointer; }
    button:hover { background: #104f9f; }
    .label { color: #53647d; font-size: .85rem; text-transform: uppercase; letter-spacing: .06em; }
    .value { font-size: 1.1rem; font-weight: 600; }
  </style>
</head>
<body><main>${content}</main></body>
</html>`;
}

/** Sends an HTTP response with basic security headers. */
function send(res, status, body, contentType = 'text/html; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

/** Reads exactly one signed_request field from a size-limited form POST. */
async function readForm(req) {
  const contentType = req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/x-www-form-urlencoded') {
    return { error: 415 };
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return { error: 413 };
    chunks.push(chunk);
  }

  const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const values = form.getAll('signed_request');
  return values.length === 1 ? { signedRequest: values[0] } : { error: 400 };
}

/** Adds a Canvas event publisher when the app is hosted by Visualforce. */
function eventDemo(canvas) {
  if (canvas.context.environment?.displayLocation !== 'Visualforce' || !canvas.client) return '';

  // The Canvas SDK needs this client context. Never expose the refresh token.
  const client = {
    oauthToken: canvas.client.oauthToken,
    targetOrigin: canvas.client.targetOrigin,
    instanceId: canvas.client.instanceId,
    instanceUrl: canvas.client.instanceUrl
  };
  const clientJson = JSON.stringify(client).replace(/</g, '\\u003c');

  return `<section aria-labelledby="event-heading">
    <h2 id="event-heading">Canvas event demo</h2>
    <p>Click to publish <code>canvaspoc.buttonClicked</code> to the Visualforce page.</p>
    <button id="publish-canvas-event" type="button">Publish Canvas event</button>
    <p id="publish-status" role="status">No event published yet.</p>
  </section>
  <script id="canvas-client" type="application/json">${clientJson}</script>
  <script src="https://unizon-d-dev-ed.develop.my.salesforce.com/canvas/sdk/js/68.0/canvas-all.js"></script>
  <script>
    (function () {
      var button = document.getElementById('publish-canvas-event');
      var status = document.getElementById('publish-status');
      button.addEventListener('click', function () {
        if (!window.Sfdc || !Sfdc.canvas || !Sfdc.canvas.client) {
          status.textContent = 'Canvas SDK is unavailable.';
          return;
        }
        var client = JSON.parse(document.getElementById('canvas-client').textContent);
        Sfdc.canvas.client.publish(client, {
          name: 'canvaspoc.buttonClicked',
          payload: { message: 'Hello from the external app', at: new Date().toISOString() }
        });
        status.textContent = 'Event published. See the Visualforce page above.';
      });
    }());
  </script>`;
}

/** Creates the HTTP server for health checks and Salesforce Canvas requests. */
export function createApp(consumerSecret, options = {}) {
  if (!consumerSecret) throw new Error('CANVAS_CONSUMER_SECRET must be set');

  const lightningOut = createLightningOut(options.lightningOutConfig || {}, options.fetchImpl);

  return createServer(async (req, res) => {
    let requestUrl;
    try {
      requestUrl = new URL(req.url, 'http://localhost');
    } catch {
      send(res, 400, 'Invalid URL', 'text/plain; charset=utf-8');
      return;
    }
    const path = requestUrl.pathname;

    if (path === '/healthz' && req.method === 'GET') {
      send(res, 200, 'ok', 'text/plain; charset=utf-8');
      return;
    }

    if ((path === '/lightning-out' || path === '/lightning-out/callback') && req.method === 'GET') {
      await lightningOut(requestUrl, res, send);
      return;
    }

    if (path !== '/') {
      send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      return;
    }

    if (req.method === 'GET') {
      const message = requestUrl.searchParams.has('_sfdc_canvas_authvalue')
        ? 'This POC uses admin-approved users. Ask your Salesforce administrator to grant access to the Canvas app.'
        : 'This app is ready. Open it from Salesforce Canvas to see your user information.';
      send(res, 200, page('Salesforce Canvas POC', `<h1>Salesforce Canvas POC</h1><p>${message}</p><p><a href="/lightning-out">Open the Lightning Out 2.0 demo</a></p>`));
      return;
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      send(res, 405, 'Method not allowed', 'text/plain; charset=utf-8');
      return;
    }

    try {
      const form = await readForm(req);
      if (form.error) {
        send(res, form.error, 'Invalid request', 'text/plain; charset=utf-8');
        return;
      }

      const canvas = verifySignedRequest(form.signedRequest, consumerSecret);
      const user = canvas.context.user;
      if (!user || typeof user.fullName !== 'string' || !user.fullName) {
        send(res, 400, 'Missing Canvas user context', 'text/plain; charset=utf-8');
        return;
      }

      const fullName = escapeHtml(user.fullName);
      const orgName = canvas.context.organization?.name;
      const orgBlock = typeof orgName === 'string' && orgName
        ? `<p class="label">Organization</p><p class="value">${escapeHtml(orgName)}</p>`
        : '';
      send(res, 200, page('Salesforce Canvas POC',
        `<h1>Hello, ${fullName}!</h1><p>The Salesforce Canvas signed request was verified.</p>${orgBlock}${eventDemo(canvas)}`));
    } catch {
      send(res, 401, 'Invalid Canvas signed request', 'text/plain; charset=utf-8');
    }
  });
}
