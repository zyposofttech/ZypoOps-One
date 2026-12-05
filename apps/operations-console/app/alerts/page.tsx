import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { alerts } from '../../lib/fleet';
import { PageHead, Status, DataTable } from '../../components/shared';
export default function Alerts() {
  return (
    <>
      <PageHead
        title="Alert centre"
        description="Review open fleet conditions and their affected installations."
      />
      <section className="panel">
        <DataTable
          caption="Open alert groups"
          headers={[
            'Condition',
            'Priority',
            'Affected installations',
            'Review',
          ]}
        >
          {alerts.map((a) => (
            <tr key={a.id}>
              <td>
                <strong>{a.title}</strong>
                <small>{a.detail}</small>
              </td>
              <td>
                <Status value={a.severity} />
              </td>
              <td>{a.count}</td>
              <td>
                <Link
                  className="text-link"
                  href={'/installations?filter=' + a.filter}
                >
                  View records <ArrowRight size={14} />
                </Link>
              </td>
            </tr>
          ))}
        </DataTable>
      </section>
    </>
  );
}
