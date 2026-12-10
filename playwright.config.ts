import { defineConfig, devices } from '@playwright/test';

// Dedicated ports so E2E never attaches to a dev server from this or another project.
const WEB_PORT = 5199;
const WORKER_PORT = 8799;
const WEB = `http://localhost:${WEB_PORT}`;
const env = { WEB_PORT: String(WEB_PORT), WORKER_PORT: String(WORKER_PORT) };

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          // Expose real host candidates instead of mDNS names so contexts in one browser can connect.
          args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
        },
      },
    },
  ],
  webServer: [
    {
      command: 'npm run dev:worker',
      url: `http://127.0.0.1:${WORKER_PORT}/api/turn`,
      env,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'npm run dev:web',
      url: WEB,
      env,
      reuseExistingServer: false,
    },
  ],
});
