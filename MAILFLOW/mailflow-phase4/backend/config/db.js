// MongoDB connection management with Mongoose.
import mongoose from 'mongoose';

// Reject query filters on fields that are not in the schema instead of silently ignoring them.
mongoose.set('strictQuery', true);

export async function connectDB(uri) {
  mongoose.connection.on('disconnected', () => console.warn('[db] MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => console.log('[db] MongoDB reconnected'));
  mongoose.connection.on('error', (err) => console.error('[db] MongoDB error:', err.message));

  // serverSelectionTimeoutMS: fail in 5s with a clear error if MongoDB is not running,
  // instead of hanging for the 30s default.
  const conn = await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  console.log(`[db] Connected to MongoDB: ${conn.connection.host}/${conn.connection.name}`);
  return conn;
}

export async function disconnectDB() {
  await mongoose.connection.close();
}

// Human-readable connection state, used by the health check endpoint.
const STATES = ['disconnected', 'connected', 'connecting', 'disconnecting'];
export function getDBStatus() {
  return STATES[mongoose.connection.readyState] || 'unknown';
}
