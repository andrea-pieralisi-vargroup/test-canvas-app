import { createApp } from './app.js';

const port = Number(process.env.PORT || 10000);
const server = createApp(process.env.CANVAS_CONSUMER_SECRET, {
  lightningOutConfig: {
    salesforceBaseUrl: process.env.SALESFORCE_BASE_URL,
    publicBaseUrl: process.env.PUBLIC_BASE_URL,
    clientId: process.env.LIGHTNING_OUT_CLIENT_ID,
    clientSecret: process.env.LIGHTNING_OUT_CLIENT_SECRET,
    appId: process.env.LIGHTNING_OUT_APP_ID
  }
});
server.listen(port, '0.0.0.0', () => {
  console.log(`Canvas POC listening on port ${port}`);
});
