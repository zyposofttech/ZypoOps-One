'use client';

/**
 * Installation Registration workflow (Wave H).
 *
 * Maps to RegistryService.register(principal, { id, hostDigest, product, replaces }).
 * Security & honesty rules:
 * - New installations start in REGISTERED status with UNENROLLED agent and
 *   UNKNOWN health.
 * - Never fabricates an Agent heartbeat, deployment outcome, or healthy telemetry.
 * - Does not initiate privileged deployment.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Cpu, Info } from 'lucide-react';
import {
  MANAGED_PRODUCTS,
  toRegisterInstallationInput,
  useMutation,
  useOperationsApi,
  useQuery,
  useQueryClient,
  validateInstallationRegistration,
  type InstallationRegistrationFormValues,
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

function generateClientUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return '00000000-0000-4000-8000-000000000001';
}

export function InstallationRegistration({
  initialSiteId = '',
}: {
  initialSiteId?: string;
}) {
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { notify } = useToast();

  const sitesQuery = useQuery(['sites', 'install-reg-list'], (signal) =>
    api.listSites({ page: 0, pageSize: 100 }, { signal }),
  );

  const [values, setValues] = useState<InstallationRegistrationFormValues>(() => ({
    siteId: initialSiteId,
    installationId: generateClientUuid(),
    productKey: 'zyposono-one',
    hostBindingDigest: '',
    replacesId: '',
  }));
  const [touched, setTouched] = useState<
    Partial<Record<keyof InstallationRegistrationFormValues, boolean>>
  >({});

  const mutation = useMutation(
    (input: ReturnType<typeof toRegisterInstallationInput>, signal) =>
      api.registerInstallation(input, { signal }),
    {
      onSuccess: (created) => {
        queryClient.invalidateQueries(['installations']);
        queryClient.invalidateQueries(['sites']);
        queryClient.invalidateQueries(['fleet']);
        notify({
          title: 'Installation registered',
          description: `${created.productName} registered at ${created.siteName} (health: UNKNOWN until Agent enrolment).`,
          tone: 'success',
        });
        router.push(`/installations/${created.id}`);
      },
    },
  );

  const errors = validateInstallationRegistration(values);

  function fieldError(key: keyof InstallationRegistrationFormValues) {
    return mutation.error?.fieldErrors?.[key] ?? (touched[key] ? errors[key] : undefined);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({
      siteId: true,
      installationId: true,
      productKey: true,
      hostBindingDigest: true,
      replacesId: true,
    });
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    try {
      await mutation.mutateAsync(toRegisterInstallationInput(values));
    } catch {
      // Structured error banner renders mutation.error.
    }
  }

  return (
    <>
      <Link href="/installations" className="back-link">
        <ArrowLeft size={14} />
        Installations
      </Link>

      <PageHeader
        title="Register installation"
        description="Register a product installation at an active site (RegistryService.register). Registration does not deploy software or enrol an Agent."
      />

      <form className="panel form-panel" noValidate onSubmit={handleSubmit}>
        <PanelHeader
          title="Installation identity & host binding"
          note="Newly registered installations report UNKNOWN health and UNVERIFIED connectivity until an Agent is enrolled and submits signed MC-07 telemetry."
        />

        <div className="form-grid">
          <FormField
            id="siteId"
            label="Target site"
            error={fieldError('siteId')}
            required
          >
            <Select
              id="siteId"
              name="siteId"
              value={values.siteId}
              invalid={Boolean(fieldError('siteId'))}
              placeholderOption="Select target site"
              options={(sitesQuery.data?.items ?? []).map((s) => ({
                value: s.id,
                label: `${s.name} (${s.siteCode} · ${s.customerName})`,
              }))}
              onChange={(e) =>
                setValues((p) => ({ ...p, siteId: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, siteId: true }))}
            />
          </FormField>

          <FormField
            id="productKey"
            label="Managed product"
            error={fieldError('productKey')}
            required
          >
            <Select
              id="productKey"
              name="productKey"
              value={values.productKey}
              options={MANAGED_PRODUCTS}
              onChange={(e) =>
                setValues((p) => ({
                  ...p,
                  productKey:
                    e.target.value as InstallationRegistrationFormValues['productKey'],
                }))
              }
              onBlur={() => setTouched((p) => ({ ...p, productKey: true }))}
            />
          </FormField>

          <FormField
            id="installationId"
            label="Installation UUID"
            error={fieldError('installationId')}
            required
          >
            <Input
              id="installationId"
              name="installationId"
              className="mono"
              value={values.installationId}
              invalid={Boolean(fieldError('installationId'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, installationId: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, installationId: true }))}
            />
          </FormField>

          <FormField
            id="hostBindingDigest"
            label="Host binding SHA-256 digest"
            error={fieldError('hostBindingDigest')}
            hint="64 lowercase hex characters binding the installation to its target host."
            required
          >
            <Input
              id="hostBindingDigest"
              name="hostBindingDigest"
              className="mono"
              maxLength={64}
              placeholder="64-char sha256 hex digest"
              value={values.hostBindingDigest}
              invalid={Boolean(fieldError('hostBindingDigest'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, hostBindingDigest: e.target.value }))
              }
              onBlur={() =>
                setTouched((p) => ({ ...p, hostBindingDigest: true }))
              }
            />
          </FormField>

          <FormField
            id="replacesId"
            label="Predecessor installation UUID (optional)"
            error={fieldError('replacesId')}
            hint="Supply only when replacing a REGISTERED installation of the same product."
          >
            <Input
              id="replacesId"
              name="replacesId"
              className="mono"
              placeholder="Optional predecessor UUID"
              value={values.replacesId}
              invalid={Boolean(fieldError('replacesId'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, replacesId: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, replacesId: true }))}
            />
          </FormField>
        </div>

        <div className="form-note">
          <StatusBadge value="UNKNOWN" />
          <span>
            Initial state: REGISTERED · Agent UNENROLLED · Health UNKNOWN.
            Privileged deployment is excluded from this workflow.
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
          <Link href="/installations" className="button">
            Cancel
          </Link>
          <Button
            type="submit"
            variant="primary"
            loading={mutation.isPending}
            icon={<Cpu size={15} />}
          >
            Register installation
          </Button>
        </footer>
      </form>
    </>
  );
}
