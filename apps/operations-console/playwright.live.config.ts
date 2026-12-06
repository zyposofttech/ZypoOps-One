/**
 * Live API Playwright configuration for ZypoOps One Operations Console.
 *
 * Runs against the real Next.js console connected to the live NestJS Ops API
 * (`http://127.0.0.1:4100`) and Keycloak (`http://127.0.0.1:8080`), separate
 * from the synthetic dev-fixture Playwright suite in `playwright.config.ts`.
 *
 * Usage (with Ops API running on 127.0.0.1:4100):
 *   pnpm --dir apps/operations-console test:live
 */

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests-live',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:3410',
    viewport: { width: 1440, height: 1000 },
    browserName: 'chromium',
  },
  webServer: {
    command: 'pnpm dev',
    url: 'http://127.0.0.1:3410/login',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_ZYPOOPS_DATA_SOURCE: 'api',
      NEXT_PUBLIC_ZYPOOPS_IAM_CONFIGURED: 'true',
      NEXT_PUBLIC_ZYPOOPS_API_BASE_URL:
        process.env.OPS_API_BASE_URL || 'http://127.0.0.1:4100',
      NEXT_PUBLIC_ZYPOOPS_IDP_NAME: 'Zyposoft SSO (OIDC)',
    },
  },
});
