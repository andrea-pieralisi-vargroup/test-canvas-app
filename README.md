# Salesforce Canvas POC

A minimal Node.js web app for Salesforce Canvas using **Signed Request (POST)**. It verifies the HMAC-SHA256 signature on the server, then displays the Salesforce user's name. It has no database, browser session, or runtime dependencies.

## Test locally with Bash

Use Node.js 22 or newer. From the project directory, start the app in one Bash terminal:

```bash
export CANVAS_CONSUMER_SECRET='your-salesforce-consumer-secret'
node src/server.js
```

In a second Bash terminal, check the HTTP endpoint and run the automated tests:

```bash
curl -i http://localhost:10000/healthz
node --test
```

The health endpoint should return HTTP 200 with `ok`. The tests cover a valid signed POST, a rejected signature, HTML escaping, and the health endpoint. Opening `http://localhost:10000/` directly shows a setup message; the user's name appears only after a valid signed POST from Salesforce. Stop the server with Ctrl+C.

Never commit the consumer secret. For local development, set it only in your shell environment. The automated tests use their own test secret, so `node --test` can also run without the export command.

## Deploy to Render

1. Push this project to a GitHub, GitLab, or Bitbucket repository.
2. In Render, choose **New → Web Service** and connect the repository.
3. Choose the **Free** instance and **Node** runtime. Use `npm install` as the build command and `node src/server.js` as the start command. There are no runtime packages to install.
4. Add an environment variable named `CANVAS_CONSUMER_SECRET` with the consumer secret from your Salesforce External Client App.
5. Deploy. Verify `https://YOUR-SERVICE.onrender.com/healthz` returns `ok`.

The app listens on Render's `PORT` environment variable and binds to `0.0.0.0`.

## Configure Salesforce

Salesforce recommends an **External Client App** for new Canvas integrations. In Setup → App Manager, create a local External Client App and enable OAuth and Canvas. Set:

- **Canvas App URL:** `https://YOUR-SERVICE.onrender.com/`
- **Access Method:** Signed Request (POST)
- **Location:** Lightning Component, or another location you intend to use
- **Permitted Users:** Admin-approved users are pre-authorized; assign your test user's profile in the app policies

Salesforce's setup form also asks for an OAuth callback URL and scope. Follow the [External Client App setup guide](https://developer.salesforce.com/docs/platform/canvas-framework/guide/quick-start-create-canvas-app-eca.html) for those fields. This POC does **not** implement the self-authorization OAuth flow, so use admin-approved users. Test in **Canvas App Previewer** first, then add the app to a Lightning page if desired.

The consumer secret is available in the External Client App's consumer details after creation. Store it in Render's environment settings, not in this repository. An incorrect secret produces HTTP 401 on the Canvas POST.

## Lightning page in UnizonD

The `force-app` directory contains a Lightning App Page and tab named **Canvas Integration POC**. Its Aura host uses Salesforce's `<force:canvasApp>` component to display the External Client App with developer name `canvas_test`.

Deploy the page to the `UnizonD` org with:

```bash
sf project deploy start --source-dir force-app --target-org UnizonD
```

Open the page at `https://unizon-d-dev-ed.develop.my.salesforce.com/lightning/n/Canvas_Integration_POC`. If the Canvas app does not load, check that the External Client App allows the **Lightning Component** location, the test user has access to it, and its Canvas App URL points to the Render service.

The `Canvas_Integration_POC_Access` permission set makes the tab visible. Assign it to a test user with `sf org assign permset --name Canvas_Integration_POC_Access --target-org UnizonD --on-behalf-of USERNAME`. In `UnizonD`, it is assigned to the current administrator. If Salesforce still reports that the page does not exist, open **Setup → Lightning App Builder → Canvas Integration POC → Edit → Activation** and activate the App Page for the desired users and Lightning app.

## Canvas event demo

Open the **Canvas Event Demo** tab at `https://unizon-d-dev-ed.develop.my.salesforce.com/lightning/n/Canvas_Event_Demo`. The Visualforce page embeds the same external app and subscribes to the `canvaspoc.buttonClicked` Canvas event. Click **Publish Canvas event** inside the embedded app. The status panel above it should show the event count and payload (message and timestamp).

The button appears only when Salesforce launches the app from Visualforce. The original Lightning page continues to show the signed-request user details. The event goes from the external app's Canvas JavaScript SDK to the Visualforce page's Canvas controller SDK; it does not require an additional HTTP endpoint. The External Client App must allow the **Visualforce** Canvas location, and the user needs the `Canvas_Integration_POC_Access` permission set for the page and tab.

Render Free Web Services sleep after 15 minutes without traffic and can take about a minute to wake. If the Previewer times out on the first attempt, open `/healthz` to wake the service and retry.

## Lightning Out 2.0: Salesforce inside the Render app

This is the reverse direction from Canvas. Open `https://test-canvas-app.onrender.com/lightning-out` in a top-level browser tab. The Node server starts an OAuth 2.0 authorization-code flow with PKCE, exchanges the code on the server, and asks Salesforce's Lightning Out UI Bridge for a one-time frontdoor URL. The page then embeds the `c/canvasPocLightningOut` LWC, which displays the current Salesforce user's name. The OAuth access token and client secret stay on the Node server.

The following metadata has been deployed to **UnizonD**: the `canvasPocLightningOut` LWC, enabled Lightning Out app `CanvasPocLightningOut` (ID `1UsQy0000000OTlKAM`), and dedicated External Client App `CanvasPocLightningOutOAuth` with the `web` scope and callback `https://test-canvas-app.onrender.com/lightning-out/callback`. The Render origin is also listed as a trusted Lightning Out iframe domain.

Set these Render **Web Service → Environment** values, then deploy the updated Git commit:

| Variable | Value |
| --- | --- |
| `SALESFORCE_BASE_URL` | `https://unizon-d-dev-ed.develop.my.salesforce.com` |
| `PUBLIC_BASE_URL` | `https://test-canvas-app.onrender.com` |
| `LIGHTNING_OUT_APP_ID` | `1UsQy0000000OTlKAM` |
| `LIGHTNING_OUT_CLIENT_ID` | Consumer key of `CanvasPocLightningOutOAuth` from Salesforce App Manager |
| `LIGHTNING_OUT_CLIENT_SECRET` | Consumer secret of `CanvasPocLightningOutOAuth` from Salesforce App Manager |

Keep the existing `CANVAS_CONSUMER_SECRET` variable. The two apps have different credentials. Do not put either consumer secret in Git or in browser code. The callback URL in Salesforce must match the value above exactly.

Salesforce also requires **Setup → My Domain → Routing and Policies → Require first-party use of Salesforce cookies** to be deselected for cross-domain Lightning Out sessions. This org-wide change is still pending. If you choose to enable it, check your organization's session policy first. Browsers must also allow Salesforce third-party session cookies. Because this POC stores OAuth state only in server memory and does not create its own user session, reloading the Lightning Out page starts a new OAuth flow; a Render restart during login expires that attempt.

For local development, the OAuth callback still needs a public HTTPS origin registered in the External Client App. Set `PUBLIC_BASE_URL` to that origin and add it as a Lightning Out host and trusted iframe domain. The local `/lightning-out` route shows any missing environment-variable names without disclosing secrets.

See Salesforce's [Lightning Out 2.0 authentication guide](https://help.salesforce.com/s/articleView?id=platform.lightning_out_auth.htm&language=en_US&type=5), [app setup guide](https://help.salesforce.com/s/articleView?id=platform.lightning_out_build.htm&language=en_US&type=5), and [host preparation guide](https://help.salesforce.com/s/articleView?id=platform.lightning_out_prepare.htm&language=en_US&type=5).

## References

- [Salesforce: Use an External Client App](https://developer.salesforce.com/docs/platform/canvas-framework/guide/quick-start-create-canvas-app-eca.html)
- [Salesforce: Verifying and Decoding a Signed Request](https://developer.salesforce.com/docs/platform/canvas-framework/guide/canvas-app-unsigning-code-example.html)
- [Salesforce: Configure External Client App Access](https://developer.salesforce.com/docs/platform/canvas-framework/guide/quick-start-config-who-can-access-canvas-app-eca.html)
- [Render: Free Web Services](https://render.com/docs/free)
