'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, KeyRound, Plus, ShieldAlert } from 'lucide-react';
import { useDataLayer } from '../../data';
import {
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Select,
  Skeleton,
} from '../../components/ui';

export interface LicenceListRecord {
  id: string;
  recordType: 'PROPOSAL' | 'SIGNED_ENTITLEMENT';
  customerId: string;
  customerName: string;
  siteId: string;
  siteName: string;
  productKey: string;
  productName: string;
  editionLabel: string;
  validFrom: string | null;
  validUntil: string;
  status: string;
  continuityPolicy: string;
  isSignedEffective: boolean;
}

export function LicenceDirectoryView() {
  const { config } = useDataLayer();
  const [items, setItems] = useState<LicenceListRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!config.apiBaseUrl) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(`${config.apiBaseUrl}/api/v1/licences`, {
          credentials: 'include',
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { message?: string };
          if (active) setLoadError(err.message ?? `Failed to load licences (HTTP ${res.status}).`);
          return;
        }
        if (active) setItems((await res.json()) as LicenceListRecord[]);
      } catch {
        if (active) setLoadError('Could not reach the Operations API to load licences.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [config.apiBaseUrl, reloadTick]);

  if (loading) return <Skeleton label="Loading licence directory" />;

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
        {loadError ? (
          <div className="panel-pad">
            <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 12 }}>
              <p>{loadError}</p>
            </div>
            <Button size="sm" onClick={() => setReloadTick((n) => n + 1)}>Retry</Button>
          </div>
        ) : items.length === 0 ? (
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
  const { config } = useDataLayer();
  const [customers, setCustomers] = useState<Array<{ id: string; name?: string; legalName?: string }>>([]);
  const [sites, setSites] = useState<Array<{ id: string; customerId: string; name: string }>>([]);
  const [products, setProducts] = useState<Array<{ id: string; name: string; productKey: string }>>([]);
  const [customerId, setCustomerId] = useState('');
  const [siteId, setSiteId] = useState('');
  const [productId, setProductId] = useState('');
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10));
  const [validUntil, setValidUntil] = useState(
    new Date(Date.now() + 365 * 86400 * 1000).toISOString().slice(0, 10),
  );
  const [status, setStatus] = useState<'DRAFT' | 'PROPOSED'>('PROPOSED');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!config.apiBaseUrl) return;
    void Promise.all([
      fetch(`${config.apiBaseUrl}/api/v1/customers?pageSize=100`, { credentials: 'include' }).then((r) => r.ok ? r.json() : { items: [] }),
      fetch(`${config.apiBaseUrl}/api/v1/sites`, { credentials: 'include' }).then((r) => r.ok ? r.json() : { items: [] }),
      fetch(`${config.apiBaseUrl}/api/v1/products`, { credentials: 'include' }).then((r) => r.ok ? r.json() : []),
    ]).then(([c, s, p]) => {
      setCustomers(c.items ?? []);
      setSites(s.items ?? []);
      setProducts(Array.isArray(p) ? p : []);
    });
  }, [config.apiBaseUrl]);

  const filteredSites = sites.filter((s) => !customerId || s.customerId === customerId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!config.apiBaseUrl) {
      setError('Operations API is not connected.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${config.apiBaseUrl}/api/v1/licences`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId,
          siteId,
          productId,
          validFrom: new Date(validFrom).toISOString(),
          validUntil: new Date(validUntil).toISOString(),
          status,
          notes,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        setError(body.message ?? 'Could not save licence proposal.');
        return;
      }
      router.push('/licences');
    } finally {
      setSubmitting(false);
    }
  }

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
        {error && (
          <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 16 }}>
            <p>{error}</p>
          </div>
        )}
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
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
                <option key={c.id} value={c.id}>{c.legalName ?? c.name ?? c.id}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="lic-site" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Target site
            </label>
            <Select
              id="lic-site"
              required
              value={siteId}
              onChange={(e) => setSiteId(e.target.value)}
                          >
              <option value="">Select site…</option>
              {filteredSites.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label htmlFor="lic-prod" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Product
            </label>
            <Select
              id="lic-prod"
              required
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
                          >
              <option value="">Select product…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name} ({p.productKey})</option>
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
            <Button type="submit" variant="primary" loading={submitting} icon={<KeyRound size={15} />}>
              Save licence proposal
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}

export function LicenceDetailView({ licenceId }: { licenceId: string }) {
  const { config } = useDataLayer();
  const [record, setRecord] = useState<LicenceListRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [gateNote, setGateNote] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  async function loadRecord() {
    if (!config.apiBaseUrl) {
      setLoading(false);
      return;
    }
    try {
      const r = await fetch(`${config.apiBaseUrl}/api/v1/licences/${licenceId}`, { credentials: 'include' });
      const payload = r.ok ? ((await r.json()) as { licence?: LicenceListRecord }) : null;
      setRecord(payload?.licence ?? null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadRecord();
  }, [config.apiBaseUrl, licenceId]);

  async function transitionStatus(nextStatus: 'PROPOSED' | 'APPROVED_PENDING_SIGNING' | 'REJECTED' | 'SUPERSEDED') {
    if (!config.apiBaseUrl) return;
    setStatusError(null);
    setUpdatingStatus(true);
    try {
      const res = await fetch(`${config.apiBaseUrl}/api/v1/licences/${licenceId}/status`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { message?: string };
        setStatusError(err.message ?? 'Could not transition proposal status.');
        return;
      }
      await loadRecord();
    } finally {
      setUpdatingStatus(false);
    }
  }

  if (loading) return <Skeleton label="Loading licence details" />;
  if (!record) {
    return (
      <section className="panel">
        <EmptyState title="Licence record not found" description="No matching entitlement or proposal exists in your authorised scope.">
          <Link href="/licences" className="button primary">Back to licences</Link>
        </EmptyState>
      </section>
    );
  }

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
        {statusError && (
          <div className="auth-alert auth-alert-error" role="alert" style={{ marginTop: 14 }}>
            <p>{statusError}</p>
          </div>
        )}
        <div style={{ marginTop: 18, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {record.recordType === 'PROPOSAL' && record.status === 'DRAFT' && (
            <Button size="sm" variant="primary" loading={updatingStatus} onClick={() => void transitionStatus('PROPOSED')}>
              Submit proposal
            </Button>
          )}
          {record.recordType === 'PROPOSAL' && record.status === 'PROPOSED' && (
            <Button size="sm" variant="primary" loading={updatingStatus} onClick={() => void transitionStatus('APPROVED_PENDING_SIGNING')}>
              Approve pending signing
            </Button>
          )}
          {record.recordType === 'PROPOSAL' && (record.status === 'DRAFT' || record.status === 'PROPOSED' || record.status === 'APPROVED_PENDING_SIGNING') && (
            <Button size="sm" variant="danger" loading={updatingStatus} onClick={() => void transitionStatus('REJECTED')}>
              Reject proposal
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
