'use client';

/**
 * Additional Site Registration workflow (Wave G).
 * Maps to RegistryService.createSite(principal, site) for an existing customer.
 * Preserves site ownership rules (no unapproved site transfer).
 */

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Info, Plus } from 'lucide-react';
import {
  COMMON_TIMEZONES,
  CONNECTIVITY_PROFILES,
  toCreateAdditionalSiteInput,
  useMutation,
  useOperationsApi,
  useQuery,
  useQueryClient,
  validateAdditionalSite,
  type AdditionalSiteFormValues,
} from '../../data';
import {
  Button,
  FormField,
  Input,
  PageHeader,
  PanelHeader,
  Select,
  useToast,
} from '../../components/ui';

export function SiteRegistration({
  initialCustomerId = '',
}: {
  initialCustomerId?: string;
}) {
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { notify } = useToast();

  const customersQuery = useQuery(['customers', 'site-reg-list'], (signal) =>
    api.listCustomers({ page: 0, pageSize: 100 }, { signal }),
  );

  const [values, setValues] = useState<AdditionalSiteFormValues>({
    customerId: initialCustomerId,
    siteCode: '',
    siteName: '',
    city: '',
    timezone: 'Asia/Kolkata',
    connectivityProfile: 'LAN',
    maintenanceWindow: 'SUN-0200-0400-IST',
  });
  const [touched, setTouched] = useState<
    Partial<Record<keyof AdditionalSiteFormValues, boolean>>
  >({});

  const mutation = useMutation(
    (input: ReturnType<typeof toCreateAdditionalSiteInput>, signal) =>
      api.createSiteForCustomer(input, { signal }),
    {
      onSuccess: (created) => {
        queryClient.invalidateQueries(['sites']);
        queryClient.invalidateQueries(['customers']);
        queryClient.invalidateQueries(['fleet']);
        notify({
          title: 'Additional site registered',
          description: `${created.name} (${created.siteCode})`,
          tone: 'success',
        });
        router.push(`/sites/${created.id}`);
      },
    },
  );

  const errors = validateAdditionalSite(values);

  function fieldError(key: keyof AdditionalSiteFormValues) {
    return mutation.error?.fieldErrors?.[key] ?? (touched[key] ? errors[key] : undefined);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({
      customerId: true,
      siteCode: true,
      siteName: true,
      city: true,
      timezone: true,
      connectivityProfile: true,
      maintenanceWindow: true,
    });
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    try {
      await mutation.mutateAsync(toCreateAdditionalSiteInput(values));
    } catch {
      // Structured error banner displays mutation.error.
    }
  }

  const activeCustomers = (customersQuery.data?.items ?? []).filter(
    (c) => c.canonicalLifecycle !== 'EXITED',
  );

  return (
    <>
      <Link href="/sites" className="back-link">
        <ArrowLeft size={14} />
        Sites
      </Link>

      <PageHeader
        title="Register additional site"
        description="Provision a new on-premises site under an existing customer organisation (RegistryService.createSite)."
      />

      <form className="panel form-panel" noValidate onSubmit={handleSubmit}>
        <PanelHeader
          title="Site configuration"
          note="Site ownership is bound to the selected tenant. Ownership transfer requires a signed transfer ceremony (SIGNED_TRANSFER_CEREMONY_REQUIRED)."
        />

        <div className="form-grid">
          <FormField
            id="customerId"
            label="Customer organisation"
            error={fieldError('customerId')}
            required
          >
            <Select
              id="customerId"
              name="customerId"
              value={values.customerId}
              invalid={Boolean(fieldError('customerId'))}
              placeholderOption="Select customer organisation"
              options={activeCustomers.map((c) => ({
                value: c.id,
                label: `${c.legalName} (${c.id})`,
              }))}
              onChange={(e) =>
                setValues((p) => ({ ...p, customerId: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, customerId: true }))}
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
              placeholder="BLR-NORTH-02"
              value={values.siteCode}
              invalid={Boolean(fieldError('siteCode'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, siteCode: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, siteCode: true }))}
            />
          </FormField>

          <FormField
            id="siteName"
            label="Site display name"
            error={fieldError('siteName')}
            required
          >
            <Input
              id="siteName"
              name="siteName"
              maxLength={120}
              placeholder="North Wing Diagnostics"
              value={values.siteName}
              invalid={Boolean(fieldError('siteName'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, siteName: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, siteName: true }))}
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
              onChange={(e) =>
                setValues((p) => ({ ...p, city: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, city: true }))}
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
              options={COMMON_TIMEZONES.map((tz) => ({ value: tz, label: tz }))}
              onChange={(e) =>
                setValues((p) => ({ ...p, timezone: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, timezone: true }))}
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
              options={CONNECTIVITY_PROFILES.map((c) => ({
                value: c,
                label: c,
              }))}
              onChange={(e) =>
                setValues((p) => ({
                  ...p,
                  connectivityProfile:
                    e.target.value as AdditionalSiteFormValues['connectivityProfile'],
                }))
              }
              onBlur={() =>
                setTouched((p) => ({ ...p, connectivityProfile: true }))
              }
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
              value={values.maintenanceWindow}
              invalid={Boolean(fieldError('maintenanceWindow'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, maintenanceWindow: e.target.value }))
              }
              onBlur={() =>
                setTouched((p) => ({ ...p, maintenanceWindow: true }))
              }
            />
          </FormField>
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
          <Link href="/sites" className="button">
            Cancel
          </Link>
          <Button
            type="submit"
            variant="primary"
            loading={mutation.isPending}
            icon={<Plus size={15} />}
          >
            Register site
          </Button>
        </footer>
      </form>
    </>
  );
}
