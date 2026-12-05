'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, MapPin, Plus } from 'lucide-react';
import {
  atSite,
  forCustomer,
  regions,
  siteHealth,
  validateCustomer,
  type Onboarding,
} from '../lib/fleet';
import { useWorkspace } from './shell';
import {
  DataTable,
  DetailPanel,
  Empty,
  IconTile,
  PageHead,
  PanelHead,
  Skeleton,
  Status,
} from './shared';

export function CustomerDetail({ id }: { id: string }) {
  const { customers, ready } = useWorkspace();
  const c = customers.find((c) => c.id === id);
  if (!c && !ready) return <Skeleton />;
  if (!c)
    return (
      <Empty
        error
        title="Customer not found"
        description="This record is unavailable in this browser workspace."
      >
        <Link href="/customers" className="button">
          Customer directory
        </Link>
      </Empty>
    );
  const locations = forCustomer(id);
  return (
    <>
      <Link className="back-link" href="/customers">
        <ArrowLeft size={14} />
        Customers
      </Link>
      <PageHead
        title={c.name}
        description={c.id + ' · Customer record'}
        action={<Status value={c.lifecycle} />}
      />
      <DetailPanel
        title="Organisation details"
        facts={[
          ['Operating region', c.region],
          ['Support tier', c.tier],
          ['Operations contact', c.email],
          ['Registered sites', String(locations.length)],
        ]}
      />
      <section className="panel spaced">
        <PanelHead title="Registered sites" />
        {locations.length ? (
          <DataTable
            headers={['Site', 'City', 'Installations', 'Health']}
            caption="Customer sites"
          >
            {locations.map((s) => (
              <tr key={s.id}>
                <td>
                  <Link className="table-identity" href={'/sites/' + s.id}>
                    <IconTile icon={MapPin} tone="purple" />
                    <span>
                      <strong>{s.name}</strong>
                      <small>{s.id}</small>
                    </span>
                  </Link>
                </td>
                <td>{s.city}</td>
                <td>{atSite(s.id).length}</td>
                <td>
                  <Status value={siteHealth(s.id)} />
                </td>
              </tr>
            ))}
          </DataTable>
        ) : (
          <Empty
            title="No registered sites"
            description="Site records will appear here once they are associated with this customer."
          />
        )}
      </section>
    </>
  );
}
export function OnboardCustomer() {
  const { customers, addCustomer, ready } = useWorkspace();
  const router = useRouter();
  const [values, setValues] = useState<Onboarding>({
    name: '',
    email: '',
    region: '',
    tier: 'Standard',
  });
  const [reviewed, setReviewed] = useState<
    Partial<Record<keyof Onboarding, boolean>>
  >({});
  const errors = validateCustomer(values, customers);
  function field(key: keyof Onboarding, label: string, options?: string[]) {
    const message = reviewed[key] && errors[key];
    const attrs = {
      id: key,
      name: key,
      value: values[key],
      required: true,
      'aria-invalid': !!message,
      'aria-describedby': message ? key + '-error' : undefined,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setValues({ ...values, [key]: e.target.value }),
      onBlur: () => setReviewed((prev) => ({ ...prev, [key]: true })),
    };
    return (
      <div className="form-field">
        <label htmlFor={key}>{label}</label>
        {options ? (
          <select {...attrs}>
            {key === 'region' && <option value="">Select region</option>}
            {options.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        ) : (
          <input
            {...attrs}
            type={key === 'email' ? 'email' : 'text'}
            maxLength={key === 'email' ? 200 : 90}
            placeholder={
              key === 'email'
                ? 'operations@organisation.example'
                : 'Organisation name'
            }
          />
        )}
        {message && (
          <small className="field-error" id={key + '-error'}>
            {message}
          </small>
        )}
      </div>
    );
  }
  return (
    <>
      <Link href="/customers" className="back-link">
        <ArrowLeft size={14} />
        Customers
      </Link>
      <PageHead
        title="Onboard customer"
        description="Create a synthetic organisation in the customer directory."
      />
      <form
        className="panel form-panel"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setReviewed({ name: true, email: true, region: true, tier: true });
          const invalid = Object.keys(errors)[0];
          if (invalid) {
            document.getElementById(invalid)?.focus();
            return;
          }
          const id =
            'CUS-' +
            (Math.max(...customers.map((c) => Number(c.id.slice(4)))) + 1);
          addCustomer({
            ...values,
            name: values.name.trim(),
            email: values.email.trim(),
            id,
            lifecycle: 'Onboarding',
          });
          router.push('/customers/' + id);
        }}
      >
        <PanelHead
          title="Organisation details"
          note="Use fictional details for this browser-local prototype."
        />
        <div className="form-grid">
          {field('name', 'Legal organisation name')}
          {field('email', 'Operations contact email')}
          {field('region', 'Operating region', regions)}
          {field('tier', 'Support tier', ['Standard', 'Enterprise'])}
        </div>
        <div className="form-note">
          <Status value="Onboarding" />
          <span>New customers start in the onboarding lifecycle.</span>
        </div>
        <footer>
          <Link className="button" href="/customers">
            Cancel
          </Link>
          <button disabled={!ready} className="button primary" type="submit">
            <Plus size={15} />
            Create customer
          </button>
        </footer>
      </form>
    </>
  );
}
