// Entry point: connect to MongoDB, then start the HTTP server.
import app from './app.js';
import { env } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { verifyEmailConnection } from './services/email.service.js';
import { resumeInterruptedCampaigns } from './services/campaignSender.service.js';
import { startScheduler, stopScheduler } from './services/scheduler.service.js';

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

  // Check the SMTP login early, so a wrong password shows up now instead of at the first campaign.
  // Not fatal: the rest of the app works without email.
  verifyEmailConnection()
    .then(({ host }) => console.log(`[email] SMTP connection verified (${host})`))
    .catch((err) => console.error(`[email] SMTP connection failed: ${err.message}. Check SMTP_* in backend/.env`));

  // Continue any campaign that was in the middle of sending when the server stopped.
  resumeInterruptedCampaigns().catch((err) => console.error('[sender] Could not resume campaigns:', err.message));

  // Send scheduled campaigns when they are due (state is in MongoDB, cron just checks it).
  startScheduler();

  // Graceful shutdown: stop accepting requests, then close the DB connection.
  const shutdown = (signal) => {
    console.log(`[server] ${signal} received, shutting down...`);
    stopScheduler();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
