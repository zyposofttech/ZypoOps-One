export type Lifecycle = 'Active' | 'Onboarding' | 'Suspended' | 'Exited';
export type Health = 'Healthy' | 'Degraded' | 'Offline';
export type Customer = {
  id: string;
  name: string;
  region: string;
  lifecycle: Lifecycle;
  tier: string;
  email: string;
};
export type Site = {
  id: string;
  name: string;
  customerId: string;
  city: string;
  region: string;
};
export type Installation = {
  id: string;
  siteId: string;
  product: string;
  version: string;
  health: Health;
  expiryDays: number;
};
export const snapshot = '5 Dec 2026';
export const regions = ['South', 'West', 'North', 'East'];
const locations = [
  ['Bengaluru', 'Mysuru', 'Chennai'],
  ['Pune', 'Mumbai', 'Nashik'],
  ['Jaipur', 'Delhi', 'Lucknow'],
  ['Kolkata', 'Bhubaneswar', 'Patna'],
];
const names = [
  'Aster Vale Diagnostics',
  'Cobalt Medical Group',
  'Meridian Imaging',
  'Fernwood Health',
  'Indigo Ridge Hospitals',
  'Westmere Diagnostics',
  'Northgate Imaging',
  'Birchline Medical',
  'Amberfield Health',
  'Stoneleaf Diagnostics',
  'Silverfern Imaging',
  'Eastvale Medical',
  'Cedar Arch Clinics',
  'Lakeview Imaging Group',
  'Highland Vale Health',
  'Riverstone Diagnostics',
  'Juniper Cross Health',
  'Orchid Lane Medical',
  'Maple Crest Imaging',
  'Elmbridge Clinics',
  'Saffron Hill Health',
  'Willow Arc Diagnostics',
  'Copperfield Medical',
  'Bluehaven Imaging',
];
const key = (prefix: string, value: number) =>
  prefix + '-' + String(value).padStart(4, '0');
export const initialCustomers: Customer[] = names.map((name, i) => ({
  id: key('CUS', 1001 + i),
  name,
  region: regions[i % 4],
  lifecycle:
    i < 20
      ? 'Active'
      : i < 22
        ? 'Onboarding'
        : i === 22
          ? 'Suspended'
          : 'Exited',
  tier: i % 3 === 0 ? 'Enterprise' : 'Standard',
  email: 'operations@' + name.split(' ')[0].toLowerCase() + '.example',
}));
export const sites: Site[] = initialCustomers.slice(0, 20).flatMap((c, i) =>
  Array.from({ length: i < 8 ? 3 : 2 }, (_, j) => ({
    id: key('SIT', 2001 + i * 3 + j),
    customerId: c.id,
    name:
      c.name.split(' ')[0] + ' ' + ['Central', 'East Wing', 'Park Campus'][j],
    city: locations[i % 4][j],
    region: c.region,
  })),
);
export const installations: Installation[] = sites.flatMap((site, i) =>
  Array.from({ length: i < 32 ? 3 : 2 }, (_, j) => {
    const n = i * 3 + j;
    return {
      id: key('INS', 3001 + n),
      siteId: site.id,
      product: j === 1 ? 'ZypoDiagnostic One' : 'ZypoSono One',
      version: j === 1 ? '2.1.0' : i % 5 === 0 ? '1.7.3' : '1.8.2',
      health: n % 31 === 4 ? 'Offline' : n % 19 === 6 ? 'Degraded' : 'Healthy',
      expiryDays:
        n === 1 ? 6 : n === 14 ? 12 : n === 26 ? 21 : 45 + ((n * 7) % 290),
    };
  }),
);
export const siteById = (id: string) => sites.find((s) => s.id === id)!;
export const atSite = (id: string) =>
  installations.filter((i) => i.siteId === id);
export const forCustomer = (id: string) =>
  sites.filter((s) => s.customerId === id);
export function siteHealth(id: string): Health {
  const units = atSite(id);
  return units.some((u) => u.health === 'Offline')
    ? 'Offline'
    : units.some((u) => u.health === 'Degraded')
      ? 'Degraded'
      : 'Healthy';
}
export function expiryDate(days: number) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(Date.UTC(2026, 11, 5 + days));
}
export const expiring = installations
  .filter((i) => i.expiryDays <= 30)
  .sort((a, b) => a.expiryDays - b.expiryDays);
export const offline = installations.filter((i) => i.health === 'Offline');
export const healthy = installations.filter((i) => i.health === 'Healthy');
export const online = installations.length - offline.length;
export const fleetHealth = (
  (100 * healthy.length) /
  installations.length
).toFixed(1);
export const alerts = [
  {
    id: 'connectivity',
    title: 'Installations offline',
    count: offline.length,
    detail: 'No recent heartbeat',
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
    count: installations.filter((i) => i.health === 'Degraded').length,
    detail: 'Health review required',
    severity: 'Advisory',
    filter: 'Degraded',
  },
];
export const deployments = [8, 21, 42, 61, 80, 93].map((n, i) => {
  const unit = installations[n];
  return {
    unit,
    site: siteById(unit.siteId),
    time: ['16:12', '15:48', '14:35', '13:08', '11:24', '09:57'][i],
    outcome: [
      'Completed',
      'Completed',
      'In progress',
      'Completed',
      'Scheduled',
      'Completed',
    ][i],
  };
});
export const activity = [
  {
    time: '16:18',
    title: 'Heartbeat overdue',
    target: siteById(offline[0].siteId),
    detail: offline[0].id + ' stopped reporting.',
    status: 'Offline',
  },
  ...deployments.map((d) => ({
    time: d.time,
    title: 'Deployment ' + d.outcome.toLowerCase(),
    target: d.site,
    detail: d.unit.product + ' · v' + d.unit.version,
    status: d.outcome,
  })),
];
export type Onboarding = Pick<Customer, 'name' | 'email' | 'region' | 'tier'>;
export function validateCustomer(values: Onboarding, customers: Customer[]) {
  const errors: Partial<Record<keyof Onboarding, string>> = {};
  if (values.name.trim().length < 3)
    errors.name = 'Enter an organisation name with at least 3 characters.';
  else if (
    customers.some(
      (c) => c.name.toLowerCase() === values.name.trim().toLowerCase(),
    )
  )
    errors.name = 'An organisation with this name already exists.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()))
    errors.email = 'Enter a valid contact email address.';
  if (!regions.includes(values.region))
    errors.region = 'Select the operating region.';
  if (!['Standard', 'Enterprise'].includes(values.tier))
    errors.tier = 'Select a support tier.';
  return errors;
}
