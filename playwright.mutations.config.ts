import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testDir: './tests/visual-mutations',
  retries: 0,
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }],
});
