'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, KeyRound, Plus, ShieldAlert } from 'lucide-react';
import {
  useMutation,
  useOperationsApi,
  useQuery,
  useQueryClient,
} from '../../data';
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Select,
  Skeleton,
  useToast,
} from '../../components/ui';

export function LicenceDirectoryView() {
  const api = useOperationsApi();
  const query = useQuery(['licences', 'list'], (signal) =>
    api.listLicences({ signal }),
  );

  if (query.isLoading) return <Skeleton label="Loading licence directory" />;

  if (query.isError) {
    return (
      <>
        <PageHeader
          title="Licence management"
          description="Signed entitlements and controlled licence proposals. Unsigned drafts are never counted as active licences."
        />
        <section className="panel">
          <ErrorState
            title="Could not load licences"
            error={query.error}
            onRetry={query.refetch}
          />
        </section>
      </>
    );
  }

  const items = query.data ?? [];

  return (
    <>
      <PageHeader
        title="Licence management"
        description="Signed entitlements and controlled licence proposals. Unsigned drafts are never counted as active licences."
        action={
          <Link href="/licences/new" className="button primary">
            <Plus size={15} />
            Prepare licence proposal
          </Link>
        }
      />

      <div className="auth-alert auth-alert-warn" role="status" style={{ marginBottom: 18 }}>
        <ShieldAlert size={16} />
        <p>
          <strong>Clinical continuity &amp; signing gate:</strong> Licence expiry operates in <code>WARN_ONLY</code> continuity mode (never shutting down local clinical workflows). Cryptographic MC-08 issuance remains gated pending signing authority &amp; OD08 approval.
        </p>
      </div>

      <section className="panel">
        {items.length === 0 ? (
          <EmptyState
            title="No licences or proposals yet"
            description="Prepare a durable licence proposal for a registered customer site and product."
          >
            <Link href="/licences/new" className="button primary">
              <Plus size={15} />
              Prepare first proposal
            </Link>
          </EmptyState>
        ) : (
          <DataTable
            caption="Licence directory"
            headers={[
              'Customer / Site',
              'Product',
              'Edition / Revision',
              'Valid until',
              'Status',
              'Record type',
            ]}
          >
            {items.map((l) => (
              <tr key={l.id}>
                <td>
                  <Link href={`/licences/${l.id}`} style={{ fontWeight: 600 }}>
                    {l.customerName}
                  </Link>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{l.siteName}</div>
                </td>
                <td className="mono">{l.productName}</td>
                <td>{l.editionLabel}</td>
                <td className="numeric">{new Date(l.validUntil).toLocaleDateString()}</td>
                <td>
                  <span className={l.isSignedEffective ? 'batch3-pill ok' : 'batch3-pill warn'}>
                    {l.status}
                  </span>
                </td>
                <td style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {l.recordType === 'SIGNED_ENTITLEMENT' ? 'Signed MC-08' : 'Unsigned proposal'}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>
    </>
  );
}

export function LicenceCreateView() {
  const router = useRouter();
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const customersQuery = useQuery(['customers', 'for-licence'], (signal) =>
    api.listCustomers({ page: 0, pageSize: 100 }, { signal }),
  );
  const sitesQuery = useQuery(['sites', 'for-licence'], (signal) =>
    api.listSites({ page: 0, pageSize: 100 }, { signal }),
  );
  const productsQuery = useQuery(['products', 'for-licence'], (signal) =>
    api.listCatalogueProducts({ signal }),
  );

  const [customerId, setCustomerId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [productId, setProductId] = useState('');
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState(
    new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10),
  );
  const [status, setStatus] = useState<'DRAFT' | 'PROPOSED'>('PROPOSED');
  const [notes, setNotes] = useState('');

  const createMutation = useMutation(
    (
      input: {
        customerId: string;
        siteId: string;
        productId: string;
        validFrom: string;
        validUntil: string;
        status: 'DRAFT' | 'PROPOSED';
        notes: string;
      },
      signal,
    ) => api.createLicenceProposal(input, { signal }),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['licences']);
        notify({ title: 'Licence proposal saved', description: 'Proposal recorded in PostgreSQL.', tone: 'success' });
        router.push('/licences');
      },
    },
  );

  const customers = customersQuery.data?.items ?? [];
  const sites = sitesQuery.data?.items ?? [];
  const products = productsQuery.data ?? [];
  const filteredSites = sites.filter((s) => !customerId || s.customerId === customerId);

  return (
    <>
      <PageHeader
        title="Prepare licence proposal"
        description="Create a durable draft or proposed licence revision. Unsigned proposals do not activate entitlements."
        action={
          <Link href="/licences" className="button">
            <ArrowLeft size={14} /> Back to licences
          </Link>
        }
      />

      <section className="panel panel-pad" style={{ maxWidth: 680 }}>
        {createMutation.error && (
          <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 16 }}>
            <p>{createMutation.error.message}</p>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void createMutation.mutateAsync({
              customerId,
              siteId,
              productId,
              validFrom: new Date(validFrom).toISOString(),
              validUntil: new Date(validUntil).toISOString(),
              status,
              notes,
            });
          }}
          style={{ display: 'grid', gap: 16 }}
        >
          <div>
            <label htmlFor="lic-cust" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Customer organisation
            </label>
            <Select
              id="lic-cust"
              required
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setSiteId('');
              }}
            >
              <option value="">Select customer…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legalName}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="lic-site" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Target site
            </label>
            <Select id="lic-site" required value={siteId} onChange={(e) => setSiteId(e.target.value)}>
              <option value="">Select site…</option>
              {filteredSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="lic-prod" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Product
            </label>
            <Select id="lic-prod" required value={productId} onChange={(e) => setProductId(e.target.value)}>
              <option value="">Select product…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.productKey})
                </option>
              ))}
            </Select>
          </div>
          <div className="batch3-grid-2">
            <div>
              <label htmlFor="lic-from" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Valid from
              </label>
              <input
                id="lic-from"
                type="date"
                required
                value={validFrom}
                onChange={(e) => setValidFrom(e.target.value)}
                className="search-field"
                style={{ width: '100%', height: 40, padding: '0 12px' }}
              />
            </div>
            <div>
              <label htmlFor="lic-until" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                Valid until
              </label>
              <input
                id="lic-until"
                type="date"
                required
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="search-field"
                style={{ width: '100%', height: 40, padding: '0 12px' }}
              />
            </div>
          </div>
          <div>
            <label htmlFor="lic-status" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Proposal state
            </label>
            <Select
              id="lic-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as 'DRAFT' | 'PROPOSED')}
            >
              <option value="DRAFT">Draft</option>
              <option value="PROPOSED">Proposed (ready for review)</option>
            </Select>
          </div>
          <div>
            <label htmlFor="lic-notes" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Renewal / governance notes
            </label>
            <input
              id="lic-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contract or renewal reference"
              className="search-field"
              style={{ width: '100%', height: 40, padding: '0 12px' }}
            />
          </div>
          <div>
            <Button type="submit" variant="primary" loading={createMutation.isPending} icon={<KeyRound size={15} />}>
              Save licence proposal
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}

export function LicenceDetailView({ licenceId }: { licenceId: string }) {
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [gateNote, setGateNote] = useState<string | null>(null);

  const query = useQuery(['licences', 'detail', licenceId], (signal) =>
    api.getLicenceById(licenceId, { signal }),
  );

  const transitionMutation = useMutation(
    (nextStatus: 'PROPOSED' | 'APPROVED_PENDING_SIGNING' | 'REJECTED' | 'SUPERSEDED', signal) =>
      api.transitionLicenceStatus(licenceId, nextStatus, { signal }),
    {
      onSuccess: (updated) => {
        queryClient.invalidateQueries(['licences']);
        notify({
          title: 'Proposal status updated',
          description: `Transitioned to ${updated.licence.status}.`,
          tone: 'success',
        });
      },
    },
  );

  if (query.isLoading) return <Skeleton label="Loading licence details" />;
  if (query.isError || !query.data?.licence) {
    return (
      <section className="panel">
        <ErrorState
          title="Licence record not found"
          error={query.error}
          onRetry={query.error?.code === 'NOT_FOUND' ? undefined : query.refetch}
        >
          <Link href="/licences" className="button primary">
            Back to licences
          </Link>
        </ErrorState>
      </section>
    );
  }

  const record = query.data.licence;

  return (
    <>
      <PageHeader
        title={`${record.customerName} · ${record.productName}`}
        description={`Site: ${record.siteName} · Status: ${record.status} · Continuity policy: ${record.continuityPolicy}`}
        action={
          <Link href="/licences" className="button">
            <ArrowLeft size={14} /> Back to licences
          </Link>
        }
      />
      <section className="panel panel-pad">
        <h2>Entitlement &amp; continuity metadata</h2>
        <div className="batch3-meta-row" style={{ marginTop: 12 }}>
          <span className={record.isSignedEffective ? 'batch3-pill ok' : 'batch3-pill warn'}>
            {record.status}
          </span>
          <span className="batch3-pill">{record.editionLabel}</span>
          <span className="batch3-pill accent">{record.continuityPolicy}</span>
        </div>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginTop: 14 }}>
          Valid until: <strong>{new Date(record.validUntil).toLocaleDateString()}</strong>. Historical clinical access is preserved in <code>WARN_ONLY</code> mode upon expiry or connectivity loss.
        </p>
        {transitionMutation.error && (
          <div className="auth-alert auth-alert-error" role="alert" style={{ marginTop: 14 }}>
            <p>{transitionMutation.error.message}</p>
          </div>
        )}
        <div style={{ marginTop: 18, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {record.recordType === 'PROPOSAL' && record.status === 'DRAFT' && (
            <Button
              size="sm"
              variant="primary"
              loading={transitionMutation.isPending}
              onClick={() => void transitionMutation.mutateAsync('PROPOSED')}
            >
              Submit proposal
            </Button>
          )}
          {record.recordType === 'PROPOSAL' && record.status === 'PROPOSED' && (
            <Button
              size="sm"
              variant="primary"
              loading={transitionMutation.isPending}
              onClick={() => void transitionMutation.mutateAsync('APPROVED_PENDING_SIGNING')}
            >
              Approve proposal
            </Button>
          )}
          {record.recordType === 'PROPOSAL' &&
            (record.status === 'DRAFT' ||
              record.status === 'PROPOSED' ||
              record.status === 'APPROVED') && (
              <Button
                size="sm"
                variant="danger"
                loading={transitionMutation.isPending}
                onClick={() => void transitionMutation.mutateAsync('REJECTED')}
              >
                Revoke proposal
              </Button>
            )}
          <Button
            disabled
            onClick={() =>
              setGateNote('Signed MC-08 issuance is gated pending cryptographic signing authority and OD08 approval.')
            }
          >
            Issue signed MC-08 entitlement (approval-gated)
          </Button>
        </div>
        {gateNote && <p style={{ fontSize: 12, color: 'var(--amber-fg)', marginTop: 8 }}>{gateNote}</p>}
      </section>
    </>
  );
}
