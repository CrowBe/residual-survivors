import { defineConfig } from '@playwright/test';

/** No web server. A missing browser fails in the fixture, before the test callback. */
export default defineConfig({
  testDir: '../e2e',
  timeout: 15_000,
  retries: 0,
  reporter: [['line']],
  use: {
    baseURL: 'http://127.0.0.1:9',
  },
});
