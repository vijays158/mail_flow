import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    env: { NODE_ENV: 'test', JWT_SECRET: 'test-secret', EMAIL_BATCH_SIZE: '3', EMAIL_BATCH_DELAY_MS: '0', EMAIL_MAX_RETRIES: '2', EMAIL_DOMAIN_CHECK: 'false' },
    // Test files share one MongoDB server, so run them one at a time.
    fileParallelism: false,
  },
});
