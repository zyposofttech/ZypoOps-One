import { expect, test } from '@playwright/test';

test('live API mode: unauthenticated root redirects to branded login with OIDC enabled', async ({
  page,
}) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: /Sign in/i })).toBeVisible();
  await expect(
    page.getByText(/Sign-in is currently unavailable/i),
  ).toHaveCount(0);
});

test('live API mode: Ops API /healthz is reachable from live test runner', async ({
  request,
}) => {
  const apiBase = (
    process.env.OPS_API_BASE_URL || 'http://127.0.0.1:4100'
  ).replace(/\/+$/, '');
  const res = await request.get(`${apiBase}/healthz`);
  expect(res.status()).toBe(200);
  const body = await res.json();
  expect(body.status).toBe('ok');
});
