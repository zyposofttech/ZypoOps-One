/**
 * @internal Compatibility re-exports for isolated Playwright test assertions.
 * All synthetic datasets live in data/fixtures/dev-fleet-fixture.ts and are
 * never used as production business logic.
 */

import {
  FIXTURE_REGIONS,
  FIXTURE_SNAPSHOT_DATE,
  SEED_FIXTURE,
  formatFixtureExpiryDate,
} from '../data/fixtures/dev-fleet-fixture';

export const snapshot = FIXTURE_SNAPSHOT_DATE;
export const regions = FIXTURE_REGIONS;
export const initialCustomers = SEED_FIXTURE.customers;
export const sites = SEED_FIXTURE.sites;
export const installations = SEED_FIXTURE.installations;
export const expiryDate = formatFixtureExpiryDate;

export const expiring = installations
  .filter(
    (i) =>
      i.entitlement.daysRemaining !== null && i.entitlement.daysRemaining <= 30,
  )
  .sort(
    (a, b) =>
      (a.entitlement.daysRemaining ?? 999) -
      (b.entitlement.daysRemaining ?? 999),
  );

export const offline = installations.filter((i) => i.connectivity === 'OFFLINE');
export const healthy = installations.filter(
  (i) => i.currentHealth === 'HEALTHY' && i.freshness === 'FRESH',
);
export const online = installations.filter(
  (i) => i.connectivity === 'ONLINE',
).length;

export const alerts = [
  {
    id: 'connectivity',
    title: 'Installations offline',
    count: offline.length,
    detail: 'No recent verified heartbeat (stale evidence)',
    severity: 'Critical',
    filter: 'Offline',
  },
  {
    id: 'licences',
    title: 'Licences expiring soon',
    count: expiring.length,
    detail: 'Due within 30 days',
    severity: 'Warning',
    filter: 'Expiring',
  },
  {
    id: 'health',
    title: 'Degraded installations',
    count: installations.filter((i) => i.currentHealth === 'DEGRADED').length,
    detail: 'Health review required',
    severity: 'Advisory',
    filter: 'Degraded',
  },
];
