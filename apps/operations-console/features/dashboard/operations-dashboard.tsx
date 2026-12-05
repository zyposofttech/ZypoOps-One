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
                <stop offset="0%" stopColor="#54dec0" stopOpacity=".32" />
                <stop offset="100%" stopColor="#54dec0" stopOpacity=".015" />
              </linearGradient>
            </defs>
            {[5, 51, 97].map((y) => (
              <line
                key={y}
                x1="0"
                x2="596"
                y1={y}
                y2={y}
                stroke="#43616d"
                strokeWidth=".7"
                strokeDasharray="3 4"
              />
            ))}
            <path d={line + ' L592,98 L2,98 Z'} fill="url(#chart-fill)" />
            <path
              d={line}
              fill="none"
              stroke="#68e6c4"
              strokeWidth="2.4"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            <circle cx={end[0]} cy={end[1]} r="3.2" fill="#a0f5dd" />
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
      note: `Across ${data.regionCount} regions`,
      href: '/sites',
    },
    {
      title: 'Active installations',
      value: data.totalInstallations,
      icon: Cpu,
      tone: 'teal',
      note: `${data.deployedProductCount} deployed products`,
      href: '/installations',
    },
    {
      title: 'Installation health',
      value: `${data.healthPercentage}%`,
      icon: HeartPulse,
      tone: 'green',
      note: `${data.healthyInstallations} verified healthy`,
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

      <div className="dashboard-grid">
        <ConnectivityCard
          series24h={data.connectivity24h}
          series7d={data.connectivity7d}
        />

        <section className="panel attention">
          <div className="panel-head">
            <div className="title-with-icon">
              <span className="signal-mark" />
              <h2>Needs attention</h2>
            </div>
            <span className="count-pill">{data.alerts.length}</span>
          </div>
          <AlertList alerts={data.alerts} />
          <Link className="panel-foot" href="/alerts">
            Open alert centre <ArrowRight size={14} />
          </Link>
        </section>

        <section className="panel deploy-panel">
          <PanelHeader title="Deployment overview" href="/deployments" />
          <DeploymentRowsTable deployments={data.recentDeployments} limit={4} />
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
          <div className="licence-list">
            {data.expiringEntitlements.map((inst) => (
              <Link key={inst.id} href={`/sites/${inst.siteId}#${inst.id}`}>
                <div>
                  <strong>{inst.siteName}</strong>
                  <small>{inst.productName}</small>
                </div>
                <span
                  className={
                    'due ' + (inst.entitlement.daysRemaining < 7 ? 'urgent' : '')
                  }
                >
                  {inst.entitlement.daysRemaining} days
                </span>
              </Link>
            ))}
          </div>
        </section>

        <section className="panel full">
          <PanelHeader
            title="Recent activity"
            href="/activity"
            label="Activity log"
          />
          <ActivityRowsList items={data.recentActivity} limit={3} />
        </section>
      </div>

      <div className="snapshot-note">
        <CircleCheck size={13} /> Fleet snapshot · {data.snapshotDate},{' '}
        {data.snapshotTimestampIst}
      </div>
    </>
  );
}
