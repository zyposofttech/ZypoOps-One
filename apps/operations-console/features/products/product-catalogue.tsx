'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Package, Plus } from 'lucide-react';
import { useDataLayer } from '../../data';
import {
  Button,
  DataTable,
  EmptyState,
  PageHeader,
  Skeleton,
} from '../../components/ui';

export interface ProductCatalogueItem {
  id: string;
  productKey: string;
  productCode: string;
  name: string;
  description: string;
  category: string;
  supportedProfiles: string[];
  lifecycleStatus: string;
  editionCount: number;
  installationCount: number;
  entitlementCount: number;
}

export function ProductDirectoryView() {
  const { config } = useDataLayer();
  const [items, setItems] = useState<ProductCatalogueItem[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!config.apiBaseUrl) {
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(`${config.apiBaseUrl}/api/v1/products`, {
          credentials: 'include',
        });
        if (res.ok && active) {
          setItems((await res.json()) as ProductCatalogueItem[]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [config.apiBaseUrl]);

  const filtered = items.filter((p) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.productKey.toLowerCase().includes(q) ||
      p.productCode.toLowerCase().includes(q)
    );
  });

  if (loading) return <Skeleton label="Loading product catalogue" />;

  return (
    <>
      <PageHeader
        title="Product catalogue"
        description="Product-neutral registry of Zyposoft products, versioned editions, and licensable capabilities."
        action={
          <Link href="/products/new" className="button primary">
            <Plus size={15} />
            New product
          </Link>
        }
      />

      <section className="panel">
        <div className="toolbar" style={{ paddingTop: 16 }}>
          <div className="search-field">
            <input
              type="search"
              aria-label="Search products"
              placeholder="Search by product name or key…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <EmptyState
            title="No products registered yet"
            description="Create a product catalogue entry to configure editions, capability modules, and licence proposals."
          >
            <Link href="/products/new" className="button primary">
              <Plus size={15} />
              Create first product
            </Link>
          </EmptyState>
        ) : (
          <DataTable
            caption="Product catalogue"
            headers={[
              'Product',
              'Canonical key',
              'Lifecycle',
              'Editions',
              'Installations',
              'Effective licences',
            ]}
          >
            {filtered.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/products/${p.id}`} style={{ fontWeight: 600 }}>
                    {p.name}
                  </Link>
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                    {p.category}
                  </div>
                </td>
                <td className="mono">{p.productKey}</td>
                <td>
                  <span className="batch3-pill accent">{p.lifecycleStatus}</span>
                </td>
                <td className="numeric">{p.editionCount}</td>
                <td className="numeric">{p.installationCount}</td>
                <td className="numeric">{p.entitlementCount}</td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>
    </>
  );
}

export function ProductCreateView() {
  const router = useRouter();
  const { config } = useDataLayer();
  const [name, setName] = useState('');
  const [productKey, setProductKey] = useState('');
  const [productCode, setProductCode] = useState('');
  const [category, setCategory] = useState('Operations Managed');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!config.apiBaseUrl) {
      setError('Operations API is not connected.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${config.apiBaseUrl}/api/v1/products`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          productKey,
          productCode: productCode || productKey.toUpperCase(),
          category,
          description,
          supportedProfiles: ['ON_PREMISE'],
        }),
      });
      const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) {
        setError(body.message ?? 'Could not create product.');
        return;
      }
      router.push(`/products/${body.id ?? ''}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Register product"
        description="Add a product-neutral catalogue entry without hardcoding commercial packages or clinical logic."
        action={
          <Link href="/products" className="button">
            <ArrowLeft size={14} /> Back to catalogue
          </Link>
        }
      />

      <section className="panel panel-pad" style={{ maxWidth: 680 }}>
        {error && (
          <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 16 }}>
            <p>{error}</p>
          </div>
        )}
        <form onSubmit={handleSubmit} className="form-grid" style={{ display: 'grid', gap: 16 }}>
          <div>
            <label htmlFor="prod-name" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Product name
            </label>
            <input
              id="prod-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., ZypoSono One"
              className="search-field"
              style={{ width: '100%', padding: '0 12px', height: 40 }}
            />
          </div>
          <div>
            <label htmlFor="prod-key" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Canonical product key (immutable)
            </label>
            <input
              id="prod-key"
              required
              value={productKey}
              onChange={(e) => setProductKey(e.target.value)}
              placeholder="e.g., zyposono-one"
              className="search-field"
              style={{ width: '100%', padding: '0 12px', height: 40 }}
            />
          </div>
          <div>
            <label htmlFor="prod-code" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Product code
            </label>
            <input
              id="prod-code"
              value={productCode}
              onChange={(e) => setProductCode(e.target.value)}
              placeholder="e.g., ZSO"
              className="search-field"
              style={{ width: '100%', padding: '0 12px', height: 40 }}
            />
          </div>
          <div>
            <label htmlFor="prod-cat" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Category
            </label>
            <input
              id="prod-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="search-field"
              style={{ width: '100%', padding: '0 12px', height: 40 }}
            />
          </div>
          <div>
            <label htmlFor="prod-desc" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Description
            </label>
            <input
              id="prod-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short product-neutral description"
              className="search-field"
              style={{ width: '100%', padding: '0 12px', height: 40 }}
            />
          </div>
          <div>
            <Button type="submit" variant="primary" loading={submitting} icon={<Package size={15} />}>
              Create product
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}

export function ProductDetailView({ productId }: { productId: string }) {
  const { config } = useDataLayer();
  const [data, setData] = useState<{
    product: ProductCatalogueItem;
    editions: Array<{
      id: string;
      editionCode: string;
      name: string;
      lifecycleStatus: string;
      versionNo: number;
      modules?: Array<{ id: string; moduleKey: string; name: string }>;
    }>;
    modules: Array<{ id: string; moduleKey: string; name: string; lifecycleStatus: string }>;
  } | null>(null);
  const [edCode, setEdCode] = useState('');
  const [edName, setEdName] = useState('');
  const [selectedModIds, setSelectedModIds] = useState<string[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [modKey, setModKey] = useState('');
  const [modName, setModName] = useState('');
  const [loading, setLoading] = useState(true);

  async function reload() {
    if (!config.apiBaseUrl) return;
    const res = await fetch(`${config.apiBaseUrl}/api/v1/products/${productId}`, {
      credentials: 'include',
    });
    if (res.ok) setData(await res.json());
  }

  useEffect(() => {
    void reload().finally(() => setLoading(false));
  }, [config.apiBaseUrl, productId]);

  async function addEdition(e: React.FormEvent) {
    e.preventDefault();
    if (!config.apiBaseUrl || !edCode || !edName) return;
    setActionError(null);
    const res = await fetch(`${config.apiBaseUrl}/api/v1/products/${productId}/editions`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        editionCode: edCode,
        name: edName,
        moduleIds: selectedModIds,
      }),
    });
    if (res.ok) {
      setEdCode('');
      setEdName('');
      setSelectedModIds([]);
      await reload();
    } else {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      setActionError(err.message ?? 'Could not create edition revision.');
    }
  }

  async function addModule(e: React.FormEvent) {
    e.preventDefault();
    if (!config.apiBaseUrl || !modKey || !modName) return;
    const res = await fetch(`${config.apiBaseUrl}/api/v1/products/${productId}/modules`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ moduleKey: modKey, name: modName }),
    });
    if (res.ok) {
      setModKey('');
      setModName('');
      await reload();
    }
  }

  if (loading) return <Skeleton label="Loading product details" />;
  if (!data) {
    return (
      <section className="panel">
        <EmptyState title="Product not found" description="The requested product catalogue entry could not be found.">
          <Link href="/products" className="button primary">Back to catalogue</Link>
        </EmptyState>
      </section>
    );
  }

  return (
    <>
      <PageHeader
        title={data.product.name}
        description={`Canonical key: ${data.product.productKey} · Code: ${data.product.productCode} · Lifecycle: ${data.product.lifecycleStatus}`}
        action={
          <Link href="/licences/new" className="button primary">
            <Plus size={14} /> Prepare licence proposal
          </Link>
        }
      />

      <div className="batch3-grid-2">
        <section className="panel panel-pad">
          <h2>Versioned editions ({data.editions.length})</h2>
          <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            Modifying or adding editions creates versioned records and never alters existing customer entitlements.
          </p>
          {actionError && (
            <div className="auth-alert auth-alert-error" role="alert" style={{ marginTop: 10 }}>
              <p>{actionError}</p>
            </div>
          )}
          <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
            {data.editions.map((ed) => (
              <div key={ed.id} className="batch3-pill" style={{ justifyContent: 'space-between', padding: '9px 12px', flexWrap: 'wrap' }}>
                <span><strong>{ed.name}</strong> ({ed.editionCode})</span>
                <span>v{ed.versionNo} · {ed.lifecycleStatus} · {(ed.modules ?? []).length} module(s)</span>
              </div>
            ))}
          </div>
          {data.modules.length > 0 && (
            <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {data.modules.map((m) => {
                const checked = selectedModIds.includes(m.id);
                return (
                  <label key={m.id} className="batch3-pill" style={{ cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedModIds((prev) =>
                          checked ? prev.filter((x) => x !== m.id) : [...prev, m.id],
                        )
                      }
                    />
                    <span>{m.name}</span>
                  </label>
                );
              })}
            </div>
          )}
          <form onSubmit={addEdition} style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              value={edCode}
              onChange={(e) => setEdCode(e.target.value)}
              placeholder="Edition code (e.g. STANDARD)"
              className="search-field"
              style={{ flex: 1, minWidth: 140, padding: '0 10px', height: 36 }}
            />
            <input
              value={edName}
              onChange={(e) => setEdName(e.target.value)}
              placeholder="Edition name"
              className="search-field"
              style={{ flex: 1, minWidth: 140, padding: '0 10px', height: 36 }}
            />
            <Button type="submit" size="sm" variant="primary">Add edition</Button>
          </form>
        </section>

        <section className="panel panel-pad">
          <h2>Licensable capability modules ({data.modules.length})</h2>
          <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            Configurable product-neutral capability identifiers with dependency metadata.
          </p>
          <div style={{ marginTop: 14, display: 'grid', gap: 8 }}>
            {data.modules.map((m) => (
              <div key={m.id} className="batch3-pill" style={{ justifyContent: 'space-between', padding: '9px 12px' }}>
                <span><strong>{m.name}</strong> ({m.moduleKey})</span>
                <span>{m.lifecycleStatus}</span>
              </div>
            ))}
          </div>
          <form onSubmit={addModule} style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input
              value={modKey}
              onChange={(e) => setModKey(e.target.value)}
              placeholder="Module key"
              className="search-field"
              style={{ flex: 1, minWidth: 140, padding: '0 10px', height: 36 }}
            />
            <input
              value={modName}
              onChange={(e) => setModName(e.target.value)}
              placeholder="Module name"
              className="search-field"
              style={{ flex: 1, minWidth: 140, padding: '0 10px', height: 36 }}
            />
            <Button type="submit" size="sm" variant="primary">Add module</Button>
          </form>
        </section>
      </div>
    </>
  );
}
