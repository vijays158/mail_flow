// Entry point: connect to MongoDB, then start the HTTP server.
// Later phases also start the node-cron campaign scheduler here.
import app from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';

async function start() {
  try {
    await connectDB(env.MONGODB_URI);
  } catch (err) {
    console.error(`[db] Could not connect to MongoDB: ${err.message}`);
    console.error('[db] Is MongoDB running, and is MONGODB_URI in backend/.env correct?');
    process.exit(1);
  }

  const server = app.listen(env.PORT, () => {
    console.log(`[server] MailFlow API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  // Graceful shutdown: stop accepting requests, then close the DB connection.
  const shutdown = (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
