/**
 * Canonical input validation mirroring backend constraints in
 * services/ops-api/modules/registry.ts and services/ops-api/modules/context.ts.
 */

import type {
  ConnectivityProfile,
  CreateCustomerAndSiteInput,
  CustomerRecord,
  OperatingRegion,
  SupportTier,
} from '../contracts';

export const OPERATING_REGIONS: readonly OperatingRegion[] = [
  'South',
  'West',
  'North',
  'East',
];

export const SUPPORT_TIERS: readonly SupportTier[] = ['Standard', 'Enterprise'];

export const CONNECTIVITY_PROFILES: readonly ConnectivityProfile[] = [
  'LAN',
  'INTERMITTENT',
];

export const COMMON_TIMEZONES: readonly string[] = [
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'UTC',
];

const LEGAL_NAME_PATTERN = /^[A-Za-z0-9 .&-]{3,160}$/;
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_./:-]{0,119}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidIanaTimezone(timezone: string): boolean {
  if (!timezone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: timezone.trim() });
    return true;
  } catch {
    return false;
  }
}

export interface OnboardingFormValues {
  legalName: string;
  contactRef: string;
  contractRef: string;
  supportTier: SupportTier;
  approverRef: string;
  deploymentConstraint: string;
  region: OperatingRegion | '';
  siteCode: string;
  siteName: string;
  city: string;
  timezone: string;
  connectivityProfile: ConnectivityProfile;
  maintenanceWindow: string;
}

export type OnboardingFieldErrors = Partial<
  Record<keyof OnboardingFormValues, string>
>;

export function validateCustomerOnboarding(
  values: OnboardingFormValues,
  existingCustomers: readonly Pick<CustomerRecord, 'legalName'>[] = [],
): OnboardingFieldErrors {
  const errors: OnboardingFieldErrors = {};

  const legalName = values.legalName.trim();
  if (legalName.length < 3) {
    errors.legalName =
      'Enter an organisation name with at least 3 characters.';
  } else if (!LEGAL_NAME_PATTERN.test(legalName)) {
    errors.legalName =
      'Use letters, numbers, spaces, periods, ampersands or hyphens only (max 160 characters).';
  } else if (
    existingCustomers.some(
      (c) => c.legalName.toLowerCase() === legalName.toLowerCase(),
    )
  ) {
    errors.legalName = 'An organisation with this name already exists.';
  }

  const contact = values.contactRef.trim();
  if (!EMAIL_PATTERN.test(contact)) {
    errors.contactRef = 'Enter a valid contact email address.';
  }

  const contract = values.contractRef.trim();
  if (!REF_PATTERN.test(contract)) {
    errors.contractRef =
      'Enter a contract reference (e.g. CTR-2026-001; letters, numbers, . _ / : -).';
  }

  if (!OPERATING_REGIONS.includes(values.region as OperatingRegion)) {
    errors.region = 'Select the operating region.';
  }

  if (!SUPPORT_TIERS.includes(values.supportTier)) {
    errors.supportTier = 'Select a support tier.';
  }

  const approver = values.approverRef.trim();
  if (!REF_PATTERN.test(approver)) {
    errors.approverRef =
      'Enter a site approver reference (e.g. site-approver-primary).';
  }

  const constraint = values.deploymentConstraint.trim();
  if (!REF_PATTERN.test(constraint)) {
    errors.deploymentConstraint =
      'Enter a deployment constraint reference (e.g. STANDARD-ONPREM).';
  }

  const siteCode = values.siteCode.trim();
  if (!REF_PATTERN.test(siteCode) || siteCode.length > 64) {
    errors.siteCode =
      'Enter a site code up to 64 characters (e.g. BLR-CENTRAL-01).';
  }

  if (values.siteName.trim().length < 3) {
    errors.siteName = 'Enter a site display name with at least 3 characters.';
  }

  if (values.city.trim().length < 2) {
    errors.city = 'Enter the site city or municipality.';
  }

  if (!isValidIanaTimezone(values.timezone)) {
    errors.timezone = 'Select or enter a valid IANA timezone (e.g. Asia/Kolkata).';
  }

  if (!CONNECTIVITY_PROFILES.includes(values.connectivityProfile)) {
    errors.connectivityProfile = 'Select a connectivity profile.';
  }

  const maintenance = values.maintenanceWindow.trim();
  if (!REF_PATTERN.test(maintenance)) {
    errors.maintenanceWindow =
      'Enter a maintenance window reference (e.g. SUN-0200-0400-IST).';
  }

  return errors;
}

export function toCreateCustomerAndSiteInput(
  values: OnboardingFormValues,
): CreateCustomerAndSiteInput {
  return {
    customer: {
      legalName: values.legalName.trim(),
      contactRef: values.contactRef.trim(),
      contractRef: values.contractRef.trim(),
      supportTier: values.supportTier,
      approverRef: values.approverRef.trim(),
      deploymentConstraint: values.deploymentConstraint.trim(),
      region: values.region as OperatingRegion,
    },
    initialSite: {
      siteCode: values.siteCode.trim().toUpperCase(),
      siteName: values.siteName.trim(),
      city: values.city.trim(),
      timezone: values.timezone.trim(),
      deploymentProfile: 'SINGLE_SITE_LAN',
      connectivityProfile: values.connectivityProfile,
      maintenanceWindow: values.maintenanceWindow.trim(),
    },
  };
}

export interface LoginFormValues {
  email: string;
}

export function validateLoginForm(
  values: LoginFormValues,
): Partial<Record<keyof LoginFormValues, string>> {
  const errors: Partial<Record<keyof LoginFormValues, string>> = {};
  const email = values.email.trim();
  if (!email) {
    errors.email = 'Required';
  } else if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid work email';
  }
  return errors;
}
