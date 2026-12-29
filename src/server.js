import { createApp } from './app.js';

const port = Number(process.env.PORT || 10000);
const server = createApp(process.env.CANVAS_CONSUMER_SECRET);
server.listen(port, '0.0.0.0', () => {
  console.log(`Canvas POC listening on port ${port}`);
});
