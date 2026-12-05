'use client';

/**
 * Customer & Initial Site Onboarding workflow.
 *
 * Backend alignment:
 * - Mirrors RegistryService.createSite(principal, site, customer) in
 *   services/ops-api/modules/registry.ts, which creates the tenant,
 *   customer_legal_entity, and initial site atomically in one transaction.
 * - Does NOT invent a standalone createCustomer API.
 * - Never writes customer business data to browser localStorage.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Info, Plus } from 'lucide-react';
import {
  COMMON_TIMEZONES,
  CONNECTIVITY_PROFILES,
  OPERATING_REGIONS,
  SUPPORT_TIERS,
  toCreateCustomerAndSiteInput,
  useDataLayer,
  useMutation,
  useOperationsApi,
  useQuery,
  useQueryClient,
  validateCustomerOnboarding,
  type OnboardingFormValues,
} from '../../data';
import {
  Button,
  FormField,
  Input,
  PageHeader,
  PanelHeader,
  Select,
  StatusBadge,
  useToast,
} from '../../components/ui';

const INITIAL_VALUES: OnboardingFormValues = {
  legalName: '',
  contactRef: '',
  contractRef: 'CTR-2026-NEW',
  supportTier: 'Standard',
  approverRef: 'site-approver-primary',
  deploymentConstraint: 'STANDARD-ONPREM',
  region: '',
  siteCode: 'SITE-01',
  siteName: '',
  city: '',
  timezone: 'Asia/Kolkata',
  connectivityProfile: 'LAN',
  maintenanceWindow: 'SUN-0200-0400-IST',
};

export function CustomerOnboarding() {
  const api = useOperationsApi();
  const { isFixtureMode } = useDataLayer();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { notify } = useToast();

  const existingQuery = useQuery(
    ['customers', 'validation-list'],
    (signal) => api.listCustomers({ page: 0, pageSize: 100 }, { signal }),
    { enabled: isFixtureMode },
  );

  const [values, setValues] = useState<OnboardingFormValues>(INITIAL_VALUES);
  const [touched, setTouched] = useState<
    Partial<Record<keyof OnboardingFormValues, boolean>>
  >({});

  const mutation = useMutation(
    (input: ReturnType<typeof toCreateCustomerAndSiteInput>, signal) =>
      api.createCustomerWithInitialSite(input, { signal }),
    {
      onSuccess: (result) => {
        queryClient.invalidateQueries(['customers']);
        queryClient.invalidateQueries(['sites']);
        queryClient.invalidateQueries(['fleet']);
        notify({
          title: 'Customer and initial site registered',
          description: `${result.customer.legalName} (${result.customer.id}) · ${result.site.siteCode}`,
          tone: 'success',
        });
        router.push(`/customers/${result.customer.id}`);
      },
    },
  );

  const validationErrors = validateCustomerOnboarding(
    values,
    existingQuery.data?.items ?? [],
  );

  function setField<K extends keyof OnboardingFormValues>(
    key: K,
    value: OnboardingFormValues[K],
  ) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function markTouched(key: keyof OnboardingFormValues) {
    setTouched((prev) => ({ ...prev, [key]: true }));
  }

  function fieldError(key: keyof OnboardingFormValues): string | undefined {
    if (mutation.error?.fieldErrors?.[key]) {
      return mutation.error.fieldErrors[key];
    }
    return touched[key] ? validationErrors[key] : undefined;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const allTouched: Partial<Record<keyof OnboardingFormValues, boolean>> = {
      legalName: true,
      contactRef: true,
      contractRef: true,
      supportTier: true,
      approverRef: true,
      deploymentConstraint: true,
      region: true,
      siteCode: true,
      siteName: true,
      city: true,
      timezone: true,
      connectivityProfile: true,
      maintenanceWindow: true,
    };
    setTouched(allTouched);

    const firstInvalid = Object.keys(validationErrors)[0];
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }

    try {
      await mutation.mutateAsync(toCreateCustomerAndSiteInput(values));
    } catch {
      // Structured error is displayed via mutation.error banner.
    }
  }

  return (
    <>
      <Link href="/customers" className="back-link">
        <ArrowLeft size={14} />
        Customers
      </Link>

      <PageHeader
        title="Onboard customer"
        description="Register a customer organisation together with its initial site, matching atomic RegistryService.createSite semantics."
      />

      <form className="panel form-panel" noValidate onSubmit={handleSubmit}>
        <PanelHeader
          title="1. Organisation details"
          note="Creates the tenant and customer_legal_entity records atomically with the initial site."
        />

        <div className="form-grid">
          <FormField
            id="legalName"
            label="Legal organisation name"
            error={fieldError('legalName')}
            required
          >
            <Input
              id="legalName"
              name="legalName"
              maxLength={160}
              placeholder="Organisation name"
              value={values.legalName}
              invalid={Boolean(fieldError('legalName'))}
              aria-describedby={
                fieldError('legalName') ? 'legalName-error' : undefined
              }
              onChange={(e) => setField('legalName', e.target.value)}
              onBlur={() => markTouched('legalName')}
            />
          </FormField>

          <FormField
            id="contactRef"
            label="Operations contact email"
            error={fieldError('contactRef')}
            required
          >
            <Input
              id="contactRef"
              name="contactRef"
              type="email"
              maxLength={120}
              placeholder="operations@organisation.example"
              value={values.contactRef}
              invalid={Boolean(fieldError('contactRef'))}
              aria-describedby={
                fieldError('contactRef') ? 'contactRef-error' : undefined
              }
              onChange={(e) => setField('contactRef', e.target.value)}
              onBlur={() => markTouched('contactRef')}
            />
          </FormField>

          <FormField
            id="region"
            label="Operating region"
            error={fieldError('region')}
            required
          >
            <Select
              id="region"
              name="region"
              value={values.region}
              invalid={Boolean(fieldError('region'))}
              aria-describedby={fieldError('region') ? 'region-error' : undefined}
              placeholderOption="Select region"
              options={OPERATING_REGIONS.map((r) => ({ value: r, label: r }))}
              onChange={(e) =>
                setField('region', e.target.value as OnboardingFormValues['region'])
              }
              onBlur={() => markTouched('region')}
            />
          </FormField>

          <FormField
            id="supportTier"
            label="Support tier"
            error={fieldError('supportTier')}
            required
          >
            <Select
              id="supportTier"
              name="supportTier"
              value={values.supportTier}
              invalid={Boolean(fieldError('supportTier'))}
              options={SUPPORT_TIERS.map((t) => ({ value: t, label: t }))}
              onChange={(e) =>
                setField(
                  'supportTier',
                  e.target.value as OnboardingFormValues['supportTier'],
                )
              }
              onBlur={() => markTouched('supportTier')}
            />
          </FormField>

          <FormField
            id="contractRef"
            label="Contract reference"
            error={fieldError('contractRef')}
            required
          >
            <Input
              id="contractRef"
              name="contractRef"
              maxLength={120}
              placeholder="CTR-2026-001"
              value={values.contractRef}
              invalid={Boolean(fieldError('contractRef'))}
              onChange={(e) => setField('contractRef', e.target.value)}
              onBlur={() => markTouched('contractRef')}
            />
          </FormField>

          <FormField
            id="approverRef"
            label="Site approver reference"
            error={fieldError('approverRef')}
            required
          >
            <Input
              id="approverRef"
              name="approverRef"
              maxLength={120}
              placeholder="site-approver-primary"
              value={values.approverRef}
              invalid={Boolean(fieldError('approverRef'))}
              onChange={(e) => setField('approverRef', e.target.value)}
              onBlur={() => markTouched('approverRef')}
            />
          </FormField>
        </div>

        <PanelHeader
          title="2. Initial site registration"
          note="Required by RegistryService.createSite so tenant provisioning and first site creation commit together."
        />

        <div className="form-grid">
          <FormField
            id="siteName"
            label="Initial site name"
            error={fieldError('siteName')}
            required
          >
            <Input
              id="siteName"
              name="siteName"
              maxLength={120}
              placeholder="Central Diagnostic Wing"
              value={values.siteName}
              invalid={Boolean(fieldError('siteName'))}
              onChange={(e) => setField('siteName', e.target.value)}
              onBlur={() => markTouched('siteName')}
            />
          </FormField>

          <FormField
            id="siteCode"
            label="Site code"
            error={fieldError('siteCode')}
            required
          >
            <Input
              id="siteCode"
              name="siteCode"
              maxLength={64}
              placeholder="BLR-CENTRAL-01"
              value={values.siteCode}
              invalid={Boolean(fieldError('siteCode'))}
              onChange={(e) => setField('siteCode', e.target.value)}
              onBlur={() => markTouched('siteCode')}
            />
          </FormField>

          <FormField
            id="city"
            label="City"
            error={fieldError('city')}
            required
          >
            <Input
              id="city"
              name="city"
              maxLength={80}
              placeholder="Bengaluru"
              value={values.city}
              invalid={Boolean(fieldError('city'))}
              onChange={(e) => setField('city', e.target.value)}
              onBlur={() => markTouched('city')}
            />
          </FormField>

          <FormField
            id="timezone"
            label="IANA timezone"
            error={fieldError('timezone')}
            required
          >
            <Select
              id="timezone"
              name="timezone"
              value={values.timezone}
              invalid={Boolean(fieldError('timezone'))}
              options={COMMON_TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
              onChange={(e) => setField('timezone', e.target.value)}
              onBlur={() => markTouched('timezone')}
            />
          </FormField>

          <FormField
            id="connectivityProfile"
            label="Connectivity profile"
            error={fieldError('connectivityProfile')}
            required
          >
            <Select
              id="connectivityProfile"
              name="connectivityProfile"
              value={values.connectivityProfile}
              invalid={Boolean(fieldError('connectivityProfile'))}
              options={CONNECTIVITY_PROFILES.map((c) => ({
                value: c,
                label: c,
              }))}
              onChange={(e) =>
                setField(
                  'connectivityProfile',
                  e.target.value as OnboardingFormValues['connectivityProfile'],
                )
              }
              onBlur={() => markTouched('connectivityProfile')}
            />
          </FormField>

          <FormField
            id="maintenanceWindow"
            label="Maintenance window reference"
            error={fieldError('maintenanceWindow')}
            required
          >
            <Input
              id="maintenanceWindow"
              name="maintenanceWindow"
              maxLength={120}
              placeholder="SUN-0200-0400-IST"
              value={values.maintenanceWindow}
              invalid={Boolean(fieldError('maintenanceWindow'))}
              onChange={(e) => setField('maintenanceWindow', e.target.value)}
              onBlur={() => markTouched('maintenanceWindow')}
            />
          </FormField>
        </div>

        <div className="form-note">
          <StatusBadge value="Onboarding" />
          <span>
            {isFixtureMode
              ? 'Dev fixture mode: records are held in memory for this session only (no localStorage persistence). Persistent writes await P3 HTTP provisioning integration.'
              : 'Authorised HTTP provisioning adapter required (P3 / OD05). Submissions fail closed when disconnected.'}
          </span>
        </div>

        {mutation.error && (
          <div className="form-banner-error" role="alert">
            <Info size={16} aria-hidden="true" />
            <div>
              <strong>{mutation.error.message}</strong>
              {mutation.error.dependency && (
                <small>{mutation.error.dependency}</small>
              )}
            </div>
          </div>
        )}

        <footer>
          <Link className="button" href="/customers">
            Cancel
          </Link>
          <Button
            type="submit"
            variant="primary"
            loading={mutation.isPending}
            icon={<Plus size={15} />}
          >
            Create customer and site
          </Button>
        </footer>
      </form>
    </>
  );
}
