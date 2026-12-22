import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    env: { NODE_ENV: 'test', JWT_SECRET: 'test-secret' },
    // Test files share one MongoDB server, so run them one at a time.
    fileParallelism: false,
  },
});
