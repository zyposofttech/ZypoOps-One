import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3410',
    viewport: { width: 1440, height: 1000 },
    browserName: 'chromium',
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://127.0.0.1:3410',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE: 'dev-fixture',
      NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED: 'false',
      NEXT_PUBLIC_ZYPOOPS_API_BASE_URL: '',
    },
  },
});
