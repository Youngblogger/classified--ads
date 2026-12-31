import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E configuration for iList.
 *
 * Assumes the Next.js dev server is running on http://localhost:3000
 * and the Laravel backend is running on http://127.0.0.1:8000.
 *
 * Start both servers before running tests:
 *   npm run dev          (frontend, port 3000)
 *   php artisan serve    (backend, port 8000)
 *
 * Only Chromium browsers are configured since WebKit is not installed.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: [
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
    ['list'],
  ],
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    actionTimeout: 15000,
    navigationTimeout: 60000,
  },
  timeout: 90000,
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'mobile-chrome',
      use: { ...devices['Pixel 7'] },
    },
  ],
  webServer: {
    command: '',
    port: 3000,
    timeout: 120000,
    reuseExistingServer: !process.env.CI,
  },
});
