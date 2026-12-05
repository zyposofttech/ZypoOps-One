'use client';

/**
 * Operator Invitation / Provisioning workflow (Wave E).
 *
 * Security rules:
 * - No passwords collected or stored (authentication is delegated to the OIDC IdP).
 * - Least-privilege role assignment; future privileged permissions remain unassigned.
 * - Operator administration NEVER grants Agent, Helper, or clinical permissions.
 */

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Info, UserPlus } from 'lucide-react';
import {
  OPERATOR_ROLES,
  toProvisionOperatorInput,
  useMutation,
  useOperationsApi,
  useQuery,
  useQueryClient,
  validateOperatorProvision,
  type OperatorProvisionFormValues,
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

const INITIAL: OperatorProvisionFormValues = {
  displayName: '',
  email: '',
  role: 'operator',
  tenantScope: 'ALL_ASSIGNED',
  siteScope: '',
};

export function OperatorProvisioning() {
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const router = useRouter();
  const { notify } = useToast();

  const customersQuery = useQuery(['customers', 'operator-scope'], (signal) =>
    api.listCustomers({ page: 0, pageSize: 100 }, { signal }),
  );

  const [values, setValues] = useState<OperatorProvisionFormValues>(INITIAL);
  const [touched, setTouched] = useState<
    Partial<Record<keyof OperatorProvisionFormValues, boolean>>
  >({});

  const mutation = useMutation(
    (input: ReturnType<typeof toProvisionOperatorInput>, signal) =>
      api.provisionOperator(input, { signal }),
    {
      onSuccess: (created) => {
        queryClient.invalidateQueries(['operators']);
        notify({
          title: 'Operator invitation recorded',
          description: `${created.displayName} (${created.email}) · Pending OIDC/WebAuthn enrolment`,
          tone: 'success',
        });
        router.push(`/operators/${created.id}`);
      },
    },
  );

  const errors = validateOperatorProvision(values);

  function fieldError(key: keyof OperatorProvisionFormValues) {
    return mutation.error?.fieldErrors?.[key] ?? (touched[key] ? errors[key] : undefined);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched({
      displayName: true,
      email: true,
      role: true,
      tenantScope: true,
      siteScope: true,
    });
    const firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    try {
      await mutation.mutateAsync(toProvisionOperatorInput(values));
    } catch {
      // Structured error banner renders mutation.error.
    }
  }

  const tenantOptions = [
    { value: 'ALL_ASSIGNED', label: 'All assigned tenants (organisation-wide)' },
    ...(customersQuery.data?.items ?? []).map((c) => ({
      value: c.id,
      label: `${c.legalName} (${c.id})`,
    })),
  ];

  return (
    <>
      <Link href="/operators" className="back-link">
        <ArrowLeft size={14} />
        Operators
      </Link>

      <PageHeader
        title="Provision operator"
        description="Invite an individual operator and assign least-privilege roles and tenant scope. Authentication is delegated to Zyposoft SSO."
      />

      <form className="panel form-panel" noValidate onSubmit={handleSubmit}>
        <PanelHeader
          title="Operator identity & role assignment"
          note="Passwords are never collected or stored in ZypoOps One. WebAuthn MFA enrolment is enforced by the OIDC provider."
        />

        <div className="form-grid">
          <FormField
            id="displayName"
            label="Full name"
            error={fieldError('displayName')}
            required
          >
            <Input
              id="displayName"
              name="displayName"
              placeholder="Operator full name"
              value={values.displayName}
              invalid={Boolean(fieldError('displayName'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, displayName: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, displayName: true }))}
            />
          </FormField>

          <FormField
            id="email"
            label="Corporate email"
            error={fieldError('email')}
            required
          >
            <Input
              id="email"
              name="email"
              type="email"
              placeholder="operator@zyposoft.com"
              value={values.email}
              invalid={Boolean(fieldError('email'))}
              onChange={(e) =>
                setValues((p) => ({ ...p, email: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, email: true }))}
            />
          </FormField>

          <FormField
            id="role"
            label="Least-privilege role"
            error={fieldError('role')}
            required
          >
            <Select
              id="role"
              name="role"
              value={values.role}
              options={OPERATOR_ROLES}
              onChange={(e) =>
                setValues((p) => ({
                  ...p,
                  role: e.target.value as OperatorProvisionFormValues['role'],
                }))
              }
              onBlur={() => setTouched((p) => ({ ...p, role: true }))}
            />
          </FormField>

          <FormField
            id="tenantScope"
            label="Tenant assignment"
            error={fieldError('tenantScope')}
            required
          >
            <Select
              id="tenantScope"
              name="tenantScope"
              value={values.tenantScope}
              options={tenantOptions}
              onChange={(e) =>
                setValues((p) => ({ ...p, tenantScope: e.target.value }))
              }
              onBlur={() => setTouched((p) => ({ ...p, tenantScope: true }))}
            />
          </FormField>
        </div>

        <div className="form-note">
          <StatusBadge value="INVITED" tone="blue" />
          <span>
            Operator administration grants zero Agent, Local Helper, or clinical
            privileges. Maker-checker approval applies to privileged role
            escalation once P2 IAM is enabled.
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
          <Link href="/operators" className="button">
            Cancel
          </Link>
          <Button
            type="submit"
            variant="primary"
            loading={mutation.isPending}
            icon={<UserPlus size={15} />}
          >
            Provision operator
          </Button>
        </footer>
      </form>
    </>
  );
}
