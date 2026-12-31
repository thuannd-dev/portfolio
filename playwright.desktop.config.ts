import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

export default defineConfig({
  ...base,
  testDir: './tests',
  retries: 0,
  projects: [
    {
      name: 'responsive-images',
      testMatch: /e2e[\\/]responsive-images\.setup\.ts$/,
    },
    {
      name: 'desktop-3d',
      dependencies: ['responsive-images'],
      testMatch: /desktop-3d[\\/].*\.spec\.ts$/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1366, height: 840 },
      },
    },
  ],
});
