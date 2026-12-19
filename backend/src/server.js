import { createApp } from './app.js';
import { resolveSecret } from './auth.js';
import { openDatabase } from './db.js';

const PORT = Number(process.env.PORT) || 8080;
const host = process.env.HOST || '127.0.0.1';
const db = openDatabase();
const secret = resolveSecret();
if ((process.env.SESSION_SECRET?.length ?? 0) < 32) {
  console.log(
    'No persistent session secret, using a temporary secret, so sign-ins end when the server restarts.',
  );
}

const server = createApp({ db, secret }).listen(PORT, host, () => {
  console.log(`TaskTrackr API listening on http://${host}:${PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
