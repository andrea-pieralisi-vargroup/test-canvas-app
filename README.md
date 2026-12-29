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

Render Free Web Services sleep after 15 minutes without traffic and can take about a minute to wake. If the Previewer times out on the first attempt, open `/healthz` to wake the service and retry.

## References

- [Salesforce: Use an External Client App](https://developer.salesforce.com/docs/platform/canvas-framework/guide/quick-start-create-canvas-app-eca.html)
- [Salesforce: Verifying and Decoding a Signed Request](https://developer.salesforce.com/docs/platform/canvas-framework/guide/canvas-app-unsigning-code-example.html)
- [Salesforce: Configure External Client App Access](https://developer.salesforce.com/docs/platform/canvas-framework/guide/quick-start-config-who-can-access-canvas-app-eca.html)
- [Render: Free Web Services](https://render.com/docs/free)
