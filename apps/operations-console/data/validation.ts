/**
 * Canonical input validation mirroring backend constraints in
 * services/ops-api/modules/registry.ts and services/ops-api/modules/context.ts.
 */

import type { OperatorRoleCode } from '../auth/types';
import type {
  ConnectivityProfile,
  CreateAdditionalSiteInput,
  CreateCustomerAndSiteInput,
  CustomerRecord,
  OperatingRegion,
  ProvisionOperatorInput,
  RegisterInstallationInput,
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

export const OPERATOR_ROLES: readonly { value: OperatorRoleCode; label: string }[] = [
  { value: 'operator', label: 'Operations Analyst (read & monitor)' },
  { value: 'provisioner', label: 'Provisioner (customers, sites & installations)' },
  { value: 'readonly_auditor', label: 'Read-Only Auditor' },
  { value: 'operations_admin', label: 'Operations Administrator (operator IAM)' },
];

export const MANAGED_PRODUCTS: readonly {
  value: 'zyposono-one' | 'zypodiagnostic-one';
  label: string;
}[] = [
  { value: 'zyposono-one', label: 'ZypoSono One' },
  { value: 'zypodiagnostic-one', label: 'ZypoDiagnostic One' },
];

const LEGAL_NAME_PATTERN = /^[A-Za-z0-9 .&-]{3,160}$/;
const REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_./:-]{0,119}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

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
    errors.legalName = 'Enter an organisation name with at least 3 characters.';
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

  if (!EMAIL_PATTERN.test(values.contactRef.trim())) {
    errors.contactRef = 'Enter a valid contact email address.';
  }

  if (!REF_PATTERN.test(values.contractRef.trim())) {
    errors.contractRef =
      'Enter a contract reference (e.g. CTR-2026-001; letters, numbers, . _ / : -).';
  }

  if (!OPERATING_REGIONS.includes(values.region as OperatingRegion)) {
    errors.region = 'Select the operating region.';
  }

  if (!SUPPORT_TIERS.includes(values.supportTier)) {
    errors.supportTier = 'Select a support tier.';
  }

  if (!REF_PATTERN.test(values.approverRef.trim())) {
    errors.approverRef =
      'Enter a site approver reference (e.g. site-approver-primary).';
  }

  if (!REF_PATTERN.test(values.deploymentConstraint.trim())) {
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

  if (!REF_PATTERN.test(values.maintenanceWindow.trim())) {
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

export interface AdditionalSiteFormValues {
  customerId: string;
  siteCode: string;
  siteName: string;
  city: string;
  timezone: string;
  connectivityProfile: ConnectivityProfile;
  maintenanceWindow: string;
}

export function validateAdditionalSite(
  values: AdditionalSiteFormValues,
): Partial<Record<keyof AdditionalSiteFormValues, string>> {
  const errors: Partial<Record<keyof AdditionalSiteFormValues, string>> = {};
  if (!values.customerId.trim()) {
    errors.customerId = 'Select the customer organisation.';
  }
  const siteCode = values.siteCode.trim();
  if (!REF_PATTERN.test(siteCode) || siteCode.length > 64) {
    errors.siteCode = 'Enter a site code up to 64 characters (e.g. BLR-02).';
  }
  if (values.siteName.trim().length < 3) {
    errors.siteName = 'Enter a site display name with at least 3 characters.';
  }
  if (values.city.trim().length < 2) {
    errors.city = 'Enter the site city or municipality.';
  }
  if (!isValidIanaTimezone(values.timezone)) {
    errors.timezone = 'Select a valid IANA timezone.';
  }
  if (!REF_PATTERN.test(values.maintenanceWindow.trim())) {
    errors.maintenanceWindow = 'Enter a valid maintenance window reference.';
  }
  return errors;
}

export function toCreateAdditionalSiteInput(
  values: AdditionalSiteFormValues,
): CreateAdditionalSiteInput {
  return {
    customerId: values.customerId.trim(),
    siteCode: values.siteCode.trim().toUpperCase(),
    siteName: values.siteName.trim(),
    city: values.city.trim(),
    timezone: values.timezone.trim(),
    deploymentProfile: 'SINGLE_SITE_LAN',
    connectivityProfile: values.connectivityProfile,
    maintenanceWindow: values.maintenanceWindow.trim(),
  };
}

export interface InstallationRegistrationFormValues {
  siteId: string;
  installationId: string;
  productKey: 'zyposono-one' | 'zypodiagnostic-one';
  hostBindingDigest: string;
  replacesId: string;
}

export function validateInstallationRegistration(
  values: InstallationRegistrationFormValues,
): Partial<Record<keyof InstallationRegistrationFormValues, string>> {
  const errors: Partial<Record<keyof InstallationRegistrationFormValues, string>> = {};
  if (!values.siteId.trim()) {
    errors.siteId = 'Select the target site.';
  }
  if (!UUID_PATTERN.test(values.installationId.trim())) {
    errors.installationId = 'Enter a valid installation UUID.';
  }
  if (!SHA256_PATTERN.test(values.hostBindingDigest.trim().toLowerCase())) {
    errors.hostBindingDigest =
      'Enter a 64-character lowercase SHA-256 host binding digest.';
  }
  if (
    values.replacesId.trim() &&
    !UUID_PATTERN.test(values.replacesId.trim())
  ) {
    errors.replacesId = 'Predecessor installation ID must be a valid UUID.';
  }
  return errors;
}

export function toRegisterInstallationInput(
  values: InstallationRegistrationFormValues,
): RegisterInstallationInput {
  return {
    siteId: values.siteId.trim(),
    installationId: values.installationId.trim().toLowerCase(),
    productKey: values.productKey,
    hostBindingDigest: values.hostBindingDigest.trim().toLowerCase(),
    replacesId: values.replacesId.trim()
      ? values.replacesId.trim().toLowerCase()
      : undefined,
  };
}

export interface OperatorProvisionFormValues {
  displayName: string;
  email: string;
  role: OperatorRoleCode;
  tenantScope: string;
  siteScope: string;
}

export function validateOperatorProvision(
  values: OperatorProvisionFormValues,
): Partial<Record<keyof OperatorProvisionFormValues, string>> {
  const errors: Partial<Record<keyof OperatorProvisionFormValues, string>> = {};
  if (values.displayName.trim().length < 2) {
    errors.displayName = 'Enter the operator full name.';
  }
  if (!EMAIL_PATTERN.test(values.email.trim())) {
    errors.email = 'Enter a valid corporate email address.';
  }
  if (!values.tenantScope.trim()) {
    errors.tenantScope = 'Select an authorised tenant scope.';
  }
  return errors;
}

export function toProvisionOperatorInput(
  values: OperatorProvisionFormValues,
): ProvisionOperatorInput {
  return {
    displayName: values.displayName.trim(),
    email: values.email.trim().toLowerCase(),
    role: values.role,
    tenantScope: values.tenantScope.trim(),
    siteScope: values.siteScope.trim() || undefined,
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
