'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Package, Plus } from 'lucide-react';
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

export function ProductDirectoryView() {
  const api = useOperationsApi();
  const [search, setSearch] = useState('');
  const query = useQuery(['products', 'catalogue'], (signal) =>
    api.listCatalogueProducts({ signal }),
  );

  if (query.isLoading) return <Skeleton label="Loading product catalogue" />;

  if (query.isError) {
    return (
      <>
        <PageHeader
          title="Product catalogue"
          description="Product-neutral registry of Zyposoft products, versioned editions, and licensable capabilities."
        />
        <section className="panel">
          <ErrorState
            title="Could not load product catalogue"
            error={query.error}
            onRetry={query.refetch}
          />
        </section>
      </>
    );
  }

  const items = query.data ?? [];
  const filtered = items.filter((p) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.productKey.toLowerCase().includes(q) ||
      p.productCode.toLowerCase().includes(q)
    );
  });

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
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const [name, setName] = useState('');
  const [productKey, setProductKey] = useState('');
  const [productCode, setProductCode] = useState('');
  const [category, setCategory] = useState('Operations Managed');
  const [description, setDescription] = useState('');

  const createMutation = useMutation(
    (
      input: {
        name: string;
        productKey: string;
        productCode: string;
        category: string;
        description: string;
        supportedProfiles: string[];
      },
      signal,
    ) => api.createProduct(input, { signal }),
    {
      onSuccess: (created) => {
        queryClient.invalidateQueries(['products']);
        notify({ title: 'Product registered', description: created.name, tone: 'success' });
        router.push(`/products/${created.id}`);
      },
    },
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await createMutation.mutateAsync({
      name,
      productKey,
      productCode: productCode || productKey.toUpperCase(),
      category,
      description,
      supportedProfiles: ['ON_PREMISE'],
    });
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
        {createMutation.error && (
          <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 16 }}>
            <p>{createMutation.error.message}</p>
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
            <Button type="submit" variant="primary" loading={createMutation.isPending} icon={<Package size={15} />}>
              Create product
            </Button>
          </div>
        </form>
      </section>
    </>
  );
}

export function ProductDetailView({ productId }: { productId: string }) {
  const api = useOperationsApi();
  const queryClient = useQueryClient();
  const { notify } = useToast();

  const query = useQuery(['products', 'detail', productId], (signal) =>
    api.getProductById(productId, { signal }),
  );

  const [edCode, setEdCode] = useState('');
  const [edName, setEdName] = useState('');
  const [selectedModIds, setSelectedModIds] = useState<string[]>([]);
  const [modKey, setModKey] = useState('');
  const [modName, setModName] = useState('');
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editLifecycle, setEditLifecycle] = useState('ACTIVE');

  useEffect(() => {
    if (query.data?.product) {
      setEditName(query.data.product.name);
      setEditCategory(query.data.product.category);
      setEditDescription(query.data.product.description);
      setEditLifecycle(query.data.product.lifecycleStatus);
    }
  }, [query.data]);

  const updateMutation = useMutation(
    (
      input: { name: string; category: string; description: string; lifecycleStatus: string },
      signal,
    ) => api.updateProduct(productId, input, { signal }),
    {
      onSuccess: () => {
        queryClient.invalidateQueries(['products']);
        notify({ title: 'Product updated', description: 'Metadata and lifecycle saved.', tone: 'success' });
      },
    },
  );

  const editionMutation = useMutation(
    (input: { editionCode: string; name: string; moduleIds: string[] }, signal) =>
      api.createProductEdition(productId, input, { signal }),
    {
      onSuccess: () => {
        setEdCode('');
        setEdName('');
        setSelectedModIds([]);
        queryClient.invalidateQueries(['products']);
        notify({ title: 'Edition created', description: 'Versioned edition saved.', tone: 'success' });
      },
    },
  );

  const moduleMutation = useMutation(
    (input: { moduleKey: string; name: string }, signal) =>
      api.createProductModule(productId, input, { signal }),
    {
      onSuccess: () => {
        setModKey('');
        setModName('');
        queryClient.invalidateQueries(['products']);
        notify({ title: 'Module created', description: 'Capability module added.', tone: 'success' });
      },
    },
  );

  if (query.isLoading) return <Skeleton label="Loading product details" />;
  if (query.isError || !query.data) {
    return (
      <section className="panel">
        <ErrorState
          title="Product not found"
          error={query.error}
          onRetry={query.error?.code === 'NOT_FOUND' ? undefined : query.refetch}
        >
          <Link href="/products" className="button primary">
            Back to catalogue
          </Link>
        </ErrorState>
      </section>
    );
  }

  const data = query.data;
  const actionError =
    updateMutation.error?.message ||
    editionMutation.error?.message ||
    moduleMutation.error?.message ||
    null;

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

      {actionError && (
        <div className="auth-alert auth-alert-error" role="alert" style={{ marginBottom: 16 }}>
          <p>{actionError}</p>
        </div>
      )}

      <section className="panel panel-pad" style={{ marginBottom: 18 }}>
        <h2>Product metadata &amp; lifecycle</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void updateMutation.mutateAsync({
              name: editName,
              category: editCategory,
              description: editDescription,
              lifecycleStatus: editLifecycle,
            });
          }}
          style={{
            marginTop: 14,
            display: 'grid',
            gap: 12,
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          }}
        >
          <div>
            <label htmlFor="edit-prod-name" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Product name
            </label>
            <input
              id="edit-prod-name"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="search-field"
              style={{ width: '100%', padding: '0 10px', height: 38 }}
              required
            />
          </div>
          <div>
            <label htmlFor="edit-prod-cat" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Category
            </label>
            <input
              id="edit-prod-cat"
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              className="search-field"
              style={{ width: '100%', padding: '0 10px', height: 38 }}
            />
          </div>
          <div>
            <label htmlFor="edit-prod-life" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Lifecycle status
            </label>
            <Select id="edit-prod-life" value={editLifecycle} onChange={(e) => setEditLifecycle(e.target.value)}>
              <option value="ACTIVE">ACTIVE</option>
              <option value="DEPRECATED">DEPRECATED</option>
              <option value="RETIRED">RETIRED</option>
            </Select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="edit-prod-desc" style={{ display: 'block', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
              Description
            </label>
            <input
              id="edit-prod-desc"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="search-field"
              style={{ width: '100%', padding: '0 10px', height: 38 }}
            />
          </div>
          <div>
            <Button type="submit" size="sm" variant="primary" loading={updateMutation.isPending}>
              Save changes
            </Button>
          </div>
        </form>
      </section>

      <div className="batch3-grid-2">
        <section className="panel panel-pad">
          <h2>Versioned editions ({data.editions.length})</h2>
          <p style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>
            Modifying or adding editions creates versioned records and never alters existing customer entitlements.
          </p>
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
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!edCode || !edName) return;
              void editionMutation.mutateAsync({
                editionCode: edCode,
                name: edName,
                moduleIds: selectedModIds,
              });
            }}
            style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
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
            <Button type="submit" size="sm" variant="primary" loading={editionMutation.isPending}>
              Add edition
            </Button>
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
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!modKey || !modName) return;
              void moduleMutation.mutateAsync({ moduleKey: modKey, name: modName });
            }}
            style={{ marginTop: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}
          >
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
            <Button type="submit" size="sm" variant="primary" loading={moduleMutation.isPending}>
              Add module
            </Button>
          </form>
        </section>
      </div>
    </>
  );
}
