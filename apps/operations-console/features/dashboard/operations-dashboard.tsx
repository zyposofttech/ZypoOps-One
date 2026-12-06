'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownToLine,
  ArrowRight,
  Building2,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  Clock3,
  Cpu,
  HeartPulse,
  KeyRound,
  MapPin,
  Package,
  Plus,
  Radio,
  WifiOff,
} from 'lucide-react';
import type {
  ConnectivitySeries,
  DeploymentStatusRecord,
  FleetAlertGroup,
  OperationalActivityRecord,
} from '../../contracts';
import { useOperationsApi, useQuery } from '../../data';
import {
  DataTable,
  EmptyState,
  ErrorState,
  IconTile,
  PageHeader,
  PanelHeader,
  Skeleton,
  StatusBadge,
} from '../../components/ui';

function ConnectivityCard({
  series24h,
  series7d,
}: {
  series24h: ConnectivitySeries;
  series7d: ConnectivitySeries;
}) {
  const [period, setPeriod] = useState<'24h' | '7d'>('24h');
  const active = period === '24h' ? series24h : series7d;
  const values = active.points;

  if (values.length === 0) {
    return (
      <section className="panel">
        <PanelHeader title="Fleet connectivity" />
        <EmptyState
          title="No historical telemetry yet"
          description="Connectivity history will populate once enrolled Site Agents submit signed MC-07 health samples."
        />
      </section>
    );
  }

  const points = values.map((v, i) => [
    (i / Math.max(1, values.length - 1)) * 590 + 2,
    ((128 - v) / 24) * 92 + 5,
  ]);
  const line = points
    .map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1))
    .join(' ');
  const end = points[points.length - 1] ?? [2, 50];

  return (
    <section className="connectivity">
      <div className="chart-top">
        <h2>
          <Radio size={18} />
          Fleet connectivity
        </h2>
        <div className="period" aria-label="Chart period">
          {(['24h', '7d'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              aria-pressed={p === period}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="connection-values">
        <div>
          <span className="dot mint" />
          Online <strong>{active.onlineCount}</strong>
        </div>
        <div>
          <span className="dot coral" />
          Offline <strong>{active.offlineCount}</strong>
        </div>
      </div>

      <div className="plot">
        <div className="axis-y">
          <span>128</span>
          <span>116</span>
          <span>104</span>
        </div>
        <div className="plot-main">
          <svg
            viewBox="0 0 596 104"
            preserveAspectRatio="none"
            role="img"
            aria-label={
              'Online installation count over the last ' +
              period +
              ', range ' +
              Math.min(...values) +
              ' to ' +
              Math.max(...values) +
              ', ending at ' +
              active.onlineCount
            }
          >
            <defs>
              <linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#6d5df6" stopOpacity=".24" />
                <stop offset="100%" stopColor="#6d5df6" stopOpacity=".01" />
              </linearGradient>
            </defs>
            {[5, 51, 97].map((y) => (
              <line
                key={y}
                x1="0"
                x2="596"
                y1={y}
                y2={y}
                stroke="#e5e7eb"
                strokeWidth=".7"
                strokeDasharray="3 4"
              />
            ))}
            <path d={line + ' L592,98 L2,98 Z'} fill="url(#chart-fill)" />
            <path
              d={line}
              fill="none"
              stroke="#6d5df6"
              strokeWidth="2.4"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={end[0]} cy={end[1]} r="3.2" fill="#6d5df6" />
          </svg>
          <div className="axis-x">
            {active.labels.map((label, i) => (
              <span key={i}>{label}</span>
            ))}
          </div>
        </div>
      </div>

      <footer>
        <span>
          <i className="dot mint" />
          Online installations ({active.staleCount} stale evidence excluded from
          healthy)
        </span>
        <span>IST · {period === '24h' ? '24-hour' : '7-day'} history</span>
      </footer>
    </section>
  );
}

const ALERT_ICONS = [WifiOff, KeyRound, HeartPulse];

function AlertList({ alerts }: { alerts: readonly FleetAlertGroup[] }) {
  return (
    <div className="alert-list">
      {alerts.map((a, i) => (
        <Link key={a.id} href={`/installations?filter=${a.filterKey}`}>
          <IconTile
            tone={['red', 'amber', 'blue'][i % 3]}
            icon={ALERT_ICONS[i % ALERT_ICONS.length]}
          />
          <div>
            <strong>{a.title}</strong>
            <small>{a.detail}</small>
          </div>
          <b>{a.count}</b>
          <ChevronRight size={14} />
        </Link>
      ))}
    </div>
  );
}

export function DeploymentRowsTable({
  deployments,
  limit,
}: {
  deployments: readonly DeploymentStatusRecord[];
  limit?: number;
}) {
  const rows = limit ? deployments.slice(0, limit) : deployments;
  return (
    <DataTable
      caption="Deployment overview"
      headers={['Product / site', 'Version', 'Status', 'Time (IST)']}
    >
      {rows.map((d) => (
        <tr key={d.id}>
          <td>
            <Link
              className="table-identity"
              href={`/sites/${d.siteId}#${d.installationId}`}
            >
              <IconTile icon={Package} tone="neutral" />
              <span>
                <strong>{d.productName}</strong>
                <small>{d.siteName}</small>
              </span>
            </Link>
          </td>
          <td className="mono">v{d.version}</td>
          <td>
            <StatusBadge value={d.outcome} />
          </td>
          <td className="numeric">{d.timeIst}</td>
        </tr>
      ))}
    </DataTable>
  );
}

export function ActivityRowsList({
  items,
  limit,
}: {
  items: readonly OperationalActivityRecord[];
  limit?: number;
}) {
  const rows = limit ? items.slice(0, limit) : items;
  return (
    <div className="activity-list">
      {rows.map((a) => (
        <Link key={a.id} href={`/sites/${a.siteId}`}>
          <span
            className={
              'event-icon ' + (a.status === 'Offline' ? 'red' : 'green')
            }
          >
            {a.status === 'Offline' ? (
              <WifiOff size={15} />
            ) : (
              <ArrowDownToLine size={15} />
            )}
          </span>
          <div>
            <strong>{a.title}</strong>
            <small>
              {a.siteName} · {a.detail}
            </small>
          </div>
          <time>{a.timeIst} IST</time>
        </Link>
      ))}
    </div>
  );
}

export function OperationsDashboard() {
  const api = useOperationsApi();
  const overview = useQuery(['fleet', 'overview'], (signal) =>
    api.getFleetOverview({ signal }),
  );

  if (overview.isLoading) {
    return <Skeleton label="Loading operations overview" />;
  }

  if (overview.isError || !overview.data) {
    return (
      <>
        <PageHeader
          title="Operations overview"
          description="Fleet health, deployments and customer operations at a glance."
        />
        <section className="panel">
          <ErrorState
            title="Operations overview unavailable"
            error={overview.error}
            onRetry={overview.refetch}
          />
        </section>
      </>
    );
  }

  const data = overview.data;
  const isFreshDatabase =
    data.totalCustomers === 0 &&
    data.totalSites === 0 &&
    data.totalInstallations === 0;

  const metrics = [
    {
      title: 'Total customers',
      value: data.totalCustomers,
      icon: Building2,
      tone: 'blue',
      note: `${data.activeCustomers} active customers`,
      href: '/customers',
    },
    {
      title: 'Total sites',
      value: data.totalSites,
      icon: MapPin,
      tone: 'purple',
      note:
        data.totalSites > 0
          ? `Across ${data.regionCount} regions`
          : 'No sites registered yet',
      href: '/sites',
    },
    {
      title: 'Active installations',
      value: data.totalInstallations,
      icon: Cpu,
      tone: 'teal',
      note:
        data.totalInstallations > 0
          ? `${data.deployedProductCount} deployed products`
          : '0 registered installations',
      href: '/installations',
    },
    {
      title: 'Installation health',
      value:
        data.totalInstallations > 0 ? `${data.healthPercentage}%` : '—',
      icon: HeartPulse,
      tone: 'green',
      note:
        data.totalInstallations > 0
          ? `${data.healthyInstallations} verified healthy`
          : 'Awaiting enrolled telemetry',
      href: '/installations?filter=Healthy',
    },
  ];

  return (
    <>
      <PageHeader
        title="Operations overview"
        description="Fleet health, deployments and customer operations at a glance."
        action={
          <div className="date-chip">
            <CalendarDays size={15} />
            {data.snapshotDate}
          </div>
        }
      />

      <div className="metrics">
        {metrics.map((m) => (
          <Link className="metric" href={m.href} key={m.title}>
            <div>
              <span>{m.title}</span>
              <IconTile tone={m.tone} icon={m.icon} />
            </div>
            <strong>{m.value}</strong>
            <small>
              {m.note}
              <ChevronRight size={13} />
            </small>
          </Link>
        ))}
      </div>

      {isFreshDatabase ? (
        <div className="dashboard-grid">
          <section className="panel setup-stage-card">
            <div className="panel-head">
              <div>
                <div className="eyebrow" style={{ marginBottom: 6 }}>
                  Control Plane Workspace
                </div>
                <h2>Ready to onboard your first customer</h2>
                <p>
                  No customers, sites, or installations exist in this database yet. Follow the guided sequence below to activate live monitoring.
                </p>
              </div>
            </div>

            <div className="setup-steps">
              <Link href="/customers/new" className="setup-step">
                <span className="setup-num">01</span>
                <div>
                  <strong>Onboard customer &amp; initial site</strong>
                  <small>Creates the legal organisation, tenant boundary, and primary site atomically.</small>
                </div>
                <ChevronRight size={15} />
              </Link>
              <Link href="/installations/new" className="setup-step">
                <span className="setup-num">02</span>
                <div>
                  <strong>Register site installation</strong>
                  <small>Bind the host SHA-256 digest and assign product entitlements.</small>
                </div>
                <ChevronRight size={15} />
              </Link>
              <Link href="/operators" className="setup-step">
                <span className="setup-num">03</span>
                <div>
                  <strong>Manage operations team</strong>
                  <small>Provision operators and review role-based workspace permissions.</small>
                </div>
                <ChevronRight size={15} />
              </Link>
            </div>
          </section>

          <section className="panel ops-brief-card">
            <div className="ops-brief-head">
              <span className="ops-brief-eyebrow">
                <span className="ops-brief-dot" aria-hidden="true" />
                Operations brief
              </span>
              <span className="ops-brief-tag">Fresh DB</span>
            </div>
            <p className="ops-brief-summary">
              Your workspace is connected and verified. Onboard your first customer site to begin receiving live health telemetry.
            </p>
            <div className="ops-brief-list">
              <div>
                <span>01</span>
                <p>PostgreSQL operations ledger connected</p>
              </div>
              <div>
                <span>02</span>
                <p>Keycloak operator authentication active</p>
              </div>
              <div>
                <span>03</span>
                <p>0 pending alerts across fleet</p>
              </div>
            </div>
            <div className="ops-brief-actions">
              <Link href="/customers/new" className="button primary ops-brief-cta">
                <Plus size={15} />
                Onboard first customer
              </Link>
              <Link href="/operators" className="button ghost">
                View operators
              </Link>
            </div>
          </section>
        </div>
      ) : (
        <div className="dashboard-grid">
          <ConnectivityCard
            series24h={data.connectivity24h}
            series7d={data.connectivity7d}
          />

          <section className="panel attention ops-brief-card">
            <div className="ops-brief-head">
              <span className="ops-brief-eyebrow">
                <span className="ops-brief-dot" aria-hidden="true" />
                Operations brief
              </span>
              <span className="count-pill">{data.alerts.length}</span>
            </div>
            <p className="ops-brief-summary">
              {data.alerts.length > 0
                ? `${data.alerts.length} operational signal groups need review. The rest of your fleet is on plan.`
                : 'All monitored sites and installations are operating normally.'}
            </p>
            <AlertList alerts={data.alerts} />
            <div className="ops-brief-actions">
              <Link className="button primary ops-brief-cta" href="/alerts">
                Open alert centre <ArrowRight size={14} />
              </Link>
            </div>
          </section>

          <section className="panel deploy-panel">
            <PanelHeader title="Deployment overview" href="/deployments" />
            {data.recentDeployments.length > 0 ? (
              <DeploymentRowsTable
                deployments={data.recentDeployments}
                limit={4}
              />
            ) : (
              <EmptyState
                title="No deployments yet"
                description="Verified deployment jobs will appear here."
              />
            )}
          </section>

          <section className="panel licence-panel">
            <PanelHeader
              title="Licence expiries"
              href="/installations?filter=Expiring"
            />
            <div className="licence-note">
              <Clock3 size={14} />
              Next 30 days
            </div>
            {data.expiringEntitlements.length > 0 ? (
              <div className="licence-list">
                {data.expiringEntitlements.map((inst) => (
                  <Link
                    key={inst.id}
                    href={`/sites/${inst.siteId}#${inst.id}`}
                  >
                    <div>
                      <strong>{inst.siteName}</strong>
                      <small>{inst.productName}</small>
                    </div>
                    <span
                      className={
                        'due ' +
                        ((inst.entitlement.daysRemaining ?? 99) < 7
                          ? 'urgent'
                          : '')
                      }
                    >
                      {inst.entitlement.daysRemaining} days
                    </span>
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState
                title="No licences expiring soon"
                description="No assigned entitlements expire within the next 30 days."
              />
            )}
          </section>

          <section className="panel full">
            <PanelHeader
              title="Recent activity"
              href="/activity"
              label="Activity log"
            />
            {data.recentActivity.length > 0 ? (
              <ActivityRowsList items={data.recentActivity} limit={3} />
            ) : (
              <EmptyState
                title="No operational activity yet"
                description="Audited events will appear here."
              />
            )}
          </section>
        </div>
      )}

      <div className="snapshot-note">
        <CircleCheck size={13} /> Fleet snapshot · {data.snapshotDate},{' '}
        {data.snapshotTimestampIst}
      </div>
    </>
  );
}
