import { expect, test } from '@playwright/test';
import { SEED_FIXTURE } from '../data/fixtures/dev-fleet-fixture';

const initialCustomers = SEED_FIXTURE.customers;
const sites = SEED_FIXTURE.sites;
const installations = SEED_FIXTURE.installations;
const expiring = installations
  .filter((i) => i.entitlement.daysRemaining !== null && i.entitlement.daysRemaining <= 30)
  .sort((a, b) => (a.entitlement.daysRemaining ?? 999) - (b.entitlement.daysRemaining ?? 999));
const offline = installations.filter((i) => i.connectivity === 'OFFLINE');
const healthy = installations.filter((i) => i.currentHealth === 'HEALTHY' && i.freshness === 'FRESH');
const online = installations.filter((i) => i.connectivity === 'ONLINE').length;
const alerts = [
  { id: 'connectivity', title: 'Installations offline', count: offline.length, detail: 'No recent verified heartbeat (stale evidence)', severity: 'Critical', filter: 'Offline' },
  { id: 'licences', title: 'Licences expiring soon', count: expiring.length, detail: 'Due within 30 days', severity: 'Warning', filter: 'Expiring' },
  { id: 'health', title: 'Degraded installations', count: installations.filter((i) => i.currentHealth === 'DEGRADED').length, detail: 'Health review required', severity: 'Advisory', filter: 'Degraded' },
];
import { captureScreenshot, getLocalStorageKeys } from './test-utils';

test('dashboard totals, connectivity history and alert drill-down agree with inventory', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Operations overview' }),
  ).toBeVisible();
  const stats = page.locator('.metric>strong');
  await expect(stats).toHaveText([
    String(initialCustomers.length),
    String(sites.length),
    String(installations.length),
    ((healthy.length * 100) / installations.length).toFixed(1) + '%',
  ]);
  await expect(
    page.getByRole('img', { name: /Online installation count/ }),
  ).toHaveAccessibleName(new RegExp('ending at ' + online));
  await captureScreenshot(page, 'overview');

  await page.getByRole('button', { name: '7d', exact: true }).click();
  await expect(page.getByRole('button', { name: '7d' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('img', { name: /last 7d/ })).toBeVisible();

  for (const alert of alerts) {
    await page
      .locator('.alert-list')
      .getByRole('link', { name: new RegExp(alert.title) })
      .click();
    await expect(page.getByLabel('Filter installations')).toHaveValue(
      alert.filter,
    );
    await expect(page.locator('.table-footer')).toContainText(
      'of ' + alert.count + ' installations',
    );
    await page.goBack();
  }

  await expect(page.locator('.connection-values strong')).toHaveText([
    String(online),
    String(offline.length),
  ]);

  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await captureScreenshot(page, 'overview-dark');
  expect(errors).toEqual([]);
});

test('directory components filter, sort, paginate and recover from an empty search', async ({
  page,
}) => {
  await page.goto('/customers');
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(11);
  await captureScreenshot(page, 'customers');

  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(
    page.getByRole('main').getByText('11–20 of 24 customers', { exact: true }),
  ).toBeVisible();

  await page.getByLabel('Filter customers').selectOption('Onboarding');
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(3);

  await page.getByLabel('Sort records').selectOption('desc');
  await expect(page.getByRole('table').getByRole('row').nth(1)).toContainText(
    'Willow Arc',
  );

  await page.getByLabel('Search customers').fill('missing-record');
  await expect(
    page.getByRole('heading', { name: 'No matching customers' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.getByRole('link', { name: /Aster Vale Diagnostics/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Organisation details' }),
  ).toBeVisible();

  await page.getByRole('link', { name: /Aster Central/ }).click();
  await expect(
    page.getByRole('heading', { name: 'Installation inventory' }),
  ).toBeVisible();
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(3);
  await captureScreenshot(page, 'site-inventory');
});

test('atomic customer onboarding, additional site and installation registration work without fabricating telemetry', async ({
  page,
}) => {
  await page.goto('/customers/new');
  await page.getByRole('button', { name: 'Create customer and site' }).click();
  await expect(page.getByLabel(/Legal organisation name/)).toBeFocused();

  await page
    .getByLabel(/Legal organisation name/)
    .fill('Stonehaven Review Group');
  await page
    .getByLabel(/Operations contact email/)
    .fill('review@stonehaven.example');
  await page.getByLabel(/Operating region/).selectOption('North');
  await page.getByLabel(/Initial site name/).fill('Stonehaven Central');
  await page.getByLabel(/City/).fill('Jaipur');
  await page.getByRole('button', { name: 'Create customer and site' }).click();

  await expect(
    page.getByRole('heading', { name: 'Stonehaven Review Group' }),
  ).toBeVisible();
  await expect(page.getByText('Stonehaven Central')).toBeVisible();

  await page.getByRole('link', { name: 'Register site' }).click();
  await page.getByLabel(/Site code/).fill('JPR-EAST-02');
  await page.getByLabel(/Site display name/).fill('Stonehaven East Wing');
  await page.getByLabel(/City/).fill('Jaipur');
  await page.getByRole('button', { name: 'Register site' }).click();
  await expect(
    page.getByRole('heading', { name: 'Stonehaven East Wing' }),
  ).toBeVisible();

  await page.getByRole('link', { name: 'Register installation' }).click();
  await page
    .getByLabel(/Host binding SHA-256 digest/)
    .fill('a'.repeat(64));
  await page.getByRole('button', { name: 'Register installation' }).click();
  await expect(
    page.getByRole('heading', { name: 'ZypoSono One' }),
  ).toBeVisible();
  await expect(page.getByText('Unverified (not yet deployed)')).toBeVisible();

  const keys = await getLocalStorageKeys(page);
  expect(keys.some((k) => k.includes('customers'))).toBe(false);
});

test('operator directory and provisioning workflow enforce IdP delegation without passwords', async ({
  page,
}) => {
  await page.goto('/operators');
  await expect(
    page.getByRole('heading', { name: 'Operator directory' }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Provision operator' }).click();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);
  await page.getByLabel(/Full name/).fill('Arjun Rao');
  await page.getByLabel(/Corporate email/).fill('arjun.rao@zyposoft.com');
  await page.getByRole('button', { name: 'Provision operator' }).click();
  await expect(page.getByRole('heading', { name: 'Arjun Rao' })).toBeVisible();
  await expect(page.getByText('PENDING_ENROLMENT')).toBeVisible();
});

test('global search, notifications, honest operator profile and keyboard dismissal work', async ({
  page,
}) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Operations overview' }),
  ).toBeVisible();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Search all records').fill(expiring[0].id);
  await dialog.getByRole('link').click();
  await expect(page).toHaveURL(new RegExp(expiring[0].id + '$'));
  await expect(page.locator(`tr[id="${expiring[0].id}"]`)).toContainText(
    expiring[0].id,
  );

  await page.getByRole('button', { name: /Notifications/ }).click();
  await dialog.getByRole('button', { name: 'Mark all read' }).click();
  await expect(dialog.getByText('All caught up')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  await page.getByRole('button', { name: 'Operator profile' }).click();
  await expect(
    dialog.getByText('Unauthenticated (test fixture)'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
});

test('login entry screen delegates credentials to Keycloak, omits internal jargon, handles reasons and renders state routes', async ({
  page,
}) => {
  await page.goto('/login?reason=expired');
  await expect(
    page.getByRole('heading', { name: 'Welcome back' }),
  ).toBeVisible();
  await expect(page.getByText(/session has expired/i)).toBeVisible();
  await expect(page.getByText(/OD05|Q05/i)).toHaveCount(0);
  await expect(page.getByText(/dev fixture preview/i)).toHaveCount(0);
  await expect(page.locator('input[type="password"]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByText(/Sign-in is currently unavailable/i),
  ).toBeVisible();
  await captureScreenshot(page, 'login');

  await page.goto('/login?reason=logged_out');
  await expect(
    page.getByText(/You have been signed out of ZypoOps One/i),
  ).toBeVisible();

  for (const [route, title] of [
    ['/access-denied', 'Access denied'],
    ['/session-expired', 'Session expired'],
  ]) {
    await page.goto(route);
    await expect(
      page.getByRole('heading', { name: title, exact: true }),
    ).toBeVisible();
  }
});

test('tablet navigation, dashboard links and missing-record recovery', async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Open navigation' }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await captureScreenshot(page, 'overview-tablet');

  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('dialog')
    .getByRole('link', { name: 'Sites', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Site directory' }),
  ).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  for (const [route, title] of [
    ['/activity', 'Activity log'],
    ['/deployments', 'Deployments'],
    ['/alerts', 'Alert centre'],
    ['/customers/unknown', 'Customer not found'],
    ['/sites/unknown', 'Site not found'],
  ]) {
    await page.goto(route);
    await expect(
      page.getByRole('heading', { name: title, exact: true }),
    ).toBeVisible();
  }
});
