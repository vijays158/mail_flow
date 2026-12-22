import { getDBStatus } from '../config/db.js';
import { sendSuccess } from '../utils/apiResponse.js';

// GET /api/health
// Lets the frontend (and you, in Postman) confirm that the API is up and that
// MongoDB is connected. Returns 503 if the database is not reachable.
export function getHealth(req, res) {
  const database = getDBStatus();
  const healthy = database === 'connected';

  return sendSuccess(res, {
    statusCode: healthy ? 200 : 503,
    message: healthy ? 'MailFlow API is running' : 'MailFlow API is running, but the database is not connected',
    data: {
      status: healthy ? 'ok' : 'degraded',
      database,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
}
