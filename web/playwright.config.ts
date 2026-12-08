import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  timeout: 45_000,
  use: {
    baseURL: process.env['WEB_URL'] ?? 'http://127.0.0.1:4200',
    browserName: 'chromium',
    trace: 'retain-on-failure',
  },
});
