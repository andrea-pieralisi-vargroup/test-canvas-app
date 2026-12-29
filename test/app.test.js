import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.js';

const secret = 'test-secret-only';
const app = createApp(secret);
let baseUrl;

before(async () => {
  await new Promise((resolve) => app.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${app.address().port}`;
});

after(() => new Promise((resolve) => app.close(resolve)));

function sign(payload, key = secret) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64');
  const signature = createHmac('sha256', key).update(encoded).digest('base64');
  return `${signature}.${encoded}`;
}

async function postSigned(signedRequest) {
  return fetch(baseUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ signed_request: signedRequest })
  });
}

test('valid Salesforce signed request displays escaped user context', async () => {
  const response = await postSigned(sign({ context: {
    user: { fullName: '<Ada & Grace>' },
    organization: { name: 'Acme <Sales>' }
  } }));
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Hello, &lt;Ada &amp; Grace&gt;!/);
  assert.match(html, /Acme &lt;Sales&gt;/);
  assert.doesNotMatch(html, /<Ada & Grace>/);
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('Visualforce launch includes the Canvas event publisher without exposing refresh token', async () => {
  const response = await postSigned(sign({
    context: {
      user: { fullName: 'Ada' },
      environment: { displayLocation: 'Visualforce' }
    },
    client: {
      oauthToken: 'short-lived-test-token',
      refreshToken: 'never-render-this-token',
      targetOrigin: 'https://example.com/</script>',
      instanceId: 'canvas-instance',
      instanceUrl: 'https://example.my.salesforce.com'
    }
  }));
  const html = await response.text();
  assert.equal(response.status, 200);
  assert.match(html, /Publish Canvas event/);
  assert.match(html, /Sfdc\.canvas\.client\.publish/);
  assert.match(html, /canvaspoc\.buttonClicked/);
  assert.doesNotMatch(html, /never-render-this-token/);
  assert.doesNotMatch(html, /<\/script><script>/);
  assert.match(html, /\\u003c\/script>/);
});

test('wrong signature is rejected without displaying user data', async () => {
  const response = await postSigned(sign({ context: { user: { fullName: 'Mallory' } } }, 'wrong-secret'));
  assert.equal(response.status, 401);
  assert.doesNotMatch(await response.text(), /Mallory/);
});

test('GET explains how to open the app without accepting unsigned context', async () => {
  const response = await fetch(`${baseUrl}/?fullName=Mallory`);
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /Mallory/);
});

test('health endpoint responds without a signed request', async () => {
  const response = await fetch(`${baseUrl}/healthz`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'ok');
});
