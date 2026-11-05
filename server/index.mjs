import { createApp } from './app.mjs';
const app = createApp();
const port = Number(process.env.PORT || 4311);
const host = process.env.HOST || '127.0.0.1';
const server = app.listen(port, host, () => console.log(`KKNT berjalan di http://${host}:${port}`));
function shutdown() {
  server.close(() => { app.locals.close(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
