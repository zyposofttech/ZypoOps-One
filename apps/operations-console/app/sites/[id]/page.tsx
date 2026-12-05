import Link from 'next/link';
import { ArrowLeft, Cpu } from 'lucide-react';
import { notFound } from 'next/navigation';
import {
  atSite,
  expiryDate,
  initialCustomers,
  siteById,
  siteHealth,
} from '../../../lib/fleet';
import {
  DataTable,
  DetailPanel,
  PageHead,
  PanelHead,
  Status,
} from '../../../components/shared';
export default async function SitePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const site = siteById(id);
  if (!site) notFound();
  const owner = initialCustomers.find((c) => c.id === site.customerId)!;
  const units = atSite(id);
  return (
    <>
      <Link href="/sites" className="back-link">
        <ArrowLeft size={14} />
        Sites
      </Link>
      <PageHead
        title={site.name}
        description={site.id + ' · ' + site.city + ', India'}
        action={<Status value={siteHealth(id)} />}
      />
      <DetailPanel
        title="Site details"
        facts={[
          ['Region', site.region],
          ['Deployment type', 'On-premises'],
          [
            'Connectivity',
            units.filter((i) => i.health !== 'Offline').length +
              ' of ' +
              units.length +
              ' online',
          ],
          ['Data location', 'Customer site'],
        ]}
      />
      <p className="owner-line">
        Customer organisation{' '}
        <Link href={'/customers/' + owner.id}>{owner.name}</Link>
      </p>
      <section className="panel">
        <PanelHead
          title="Installation inventory"
          note="Product versions and the last recorded state at this site."
        />
        <DataTable
          caption="Site installation inventory"
          headers={[
            'Product / installation',
            'Version',
            'Connectivity',
            'Health',
            'Licence expiry',
          ]}
        >
          {units.map((i) => (
            <tr id={i.id} key={i.id}>
              <td>
                <span className="table-identity">
                  <span className="icon-tile teal">
                    <Cpu size={17} />
                  </span>
                  <span>
                    <strong>{i.product}</strong>
                    <small>{i.id}</small>
                  </span>
                </span>
              </td>
              <td className="mono">v{i.version}</td>
              <td>
                <Status value={i.health === 'Offline' ? 'Offline' : 'Online'} />
              </td>
              <td>
                <Status value={i.health} />
              </td>
              <td>{expiryDate(i.expiryDays)}</td>
            </tr>
          ))}
        </DataTable>
      </section>
    </>
  );
}
