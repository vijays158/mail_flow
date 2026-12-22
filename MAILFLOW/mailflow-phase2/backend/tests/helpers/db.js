// Test database helpers. Tests use a SEPARATE database (mailflow_test by default)
// so running the suite never touches your development data.
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../../config/db.js';

export const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/mailflow_test';

export async function connectTestDB() {
  await connectDB(TEST_DB_URI);
}

export async function clearTestDB() {
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

export async function closeTestDB() {
  await mongoose.connection.dropDatabase();
  await disconnectDB();
}
