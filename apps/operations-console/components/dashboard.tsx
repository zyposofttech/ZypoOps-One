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
import {
  activity,
  alerts,
  deployments,
  expiring,
  fleetHealth,
  healthy,
  installations,
  offline,
  online,
  sites,
  siteById,
  snapshot,
} from '../lib/fleet';
import { DataTable, IconTile, PageHead, PanelHead, Status } from './shared';
import { useWorkspace } from './shell';

const day = [
  118,
  119,
  119,
  121,
  120,
  121,
  120,
  119,
  118,
  118,
  116,
  119,
  120,
  119,
  122,
  122,
  123,
  121,
  122,
  121,
  120,
  122,
  122,
  121,
  122,
  124,
  124,
  123,
  124,
  123,
  121,
  118,
  117,
  120,
  121,
  123,
  122,
  123,
  125,
  124,
  125,
  124,
  123,
  124,
  123,
  124,
  123,
  online,
];
const week = [
  113,
  114,
  117,
  115,
  118,
  119,
  118,
  116,
  119,
  122,
  119,
  120,
  121,
  122,
  120,
  121,
  119,
  117,
  119,
  122,
  123,
  122,
  124,
  121,
  120,
  119,
  122,
  124,
  123,
  124,
  125,
  123,
  online,
];
export function Connectivity() {
  const [period, setPeriod] = useState('24h');
  const values = period === '24h' ? day : week;
  const ticks =
    period === '24h'
      ? ['16:30', '20:30', '00:30', '04:30', '08:30', '12:30', '16:30']
      : ['29 Nov', '30 Nov', '1 Dec', '2 Dec', '3 Dec', '4 Dec', '5 Dec'];
  const points = values.map((v, i) => [
    (i / (values.length - 1)) * 590 + 2,
    ((128 - v) / 24) * 92 + 5,
  ]);
  const line = points
    .map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ',' + y.toFixed(1))
    .join(' ');
  const end = points[points.length - 1];
  return (
    <section className="connectivity">
      <div className="chart-top">
        <h2>
          <Radio size={18} />
          Fleet connectivity
        </h2>
        <div className="period" aria-label="Chart period">
          {['24h', '7d'].map((p) => (
            <button
              key={p}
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
          Online <strong>{online}</strong>
        </div>
        <div>
          <span className="dot coral" />
          Offline <strong>{offline.length}</strong>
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
              online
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
            {ticks.map((t, i) => (
              <span key={i}>{t}</span>
            ))}
          </div>
        </div>
      </div>
      <footer>
        <span>
          <i className="dot mint" />
          Online installations
        </span>
        <span>IST · {period === '24h' ? '24-hour' : '7-day'} history</span>
      </footer>
    </section>
  );
}
const alertIcons = [WifiOff, KeyRound, HeartPulse];
export function AlertList() {
  return (
    <div className="alert-list">
      {alerts.map((a, i) => (
        <Link key={a.id} href={'/installations?filter=' + a.filter}>
          <IconTile tone={['red', 'amber', 'blue'][i]} icon={alertIcons[i]} />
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
export function DeploymentTable({ all = false }: { all?: boolean }) {
  return (
    <DataTable
      caption="Deployment overview"
      headers={['Product / site', 'Version', 'Status', 'Time (IST)']}
    >
      {deployments.slice(0, all ? deployments.length : 4).map((d) => (
        <tr key={d.unit.id}>
          <td>
            <Link
              className="table-identity"
              href={'/sites/' + d.site.id + '#' + d.unit.id}
            >
              <IconTile icon={Package} tone="neutral" />
              <span>
                <strong>{d.unit.product}</strong>
                <small>{d.site.name}</small>
              </span>
            </Link>
          </td>
          <td className="mono">v{d.unit.version}</td>
          <td>
            <Status value={d.outcome} />
          </td>
          <td className="numeric">{d.time}</td>
        </tr>
      ))}
    </DataTable>
  );
}
export function ActivityList({ all = false }: { all?: boolean }) {
  return (
    <div className="activity-list">
      {activity.slice(0, all ? activity.length : 3).map((a) => (
        <Link key={a.time} href={'/sites/' + a.target.id}>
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
              {a.target.name} · {a.detail}
            </small>
          </div>
          <time>{a.time} IST</time>
        </Link>
      ))}
    </div>
  );
}
export default function Dashboard() {
  const { customers } = useWorkspace();
  const metrics = [
    {
      title: 'Total customers',
      value: customers.length,
      icon: Building2,
      tone: 'blue',
      note:
        customers.filter((c) => c.lifecycle === 'Active').length +
        ' active customers',
      href: '/customers',
    },
    {
      title: 'Total sites',
      value: sites.length,
      icon: MapPin,
      tone: 'purple',
      note: 'Across 4 regions',
      href: '/sites',
    },
    {
      title: 'Active installations',
      value: installations.length,
      icon: Cpu,
      tone: 'teal',
      note: '2 deployed products',
      href: '/installations',
    },
    {
      title: 'Installation health',
      value: fleetHealth + '%',
      icon: HeartPulse,
      tone: 'green',
      note: healthy.length + ' healthy installations',
      href: '/installations?filter=Healthy',
    },
  ];
  return (
    <>
      <PageHead
        title="Operations overview"
        description="Fleet health, deployments and customer operations at a glance."
        action={
          <div className="date-chip">
            <CalendarDays size={15} />
            {snapshot}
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
        <Connectivity />
        <section className="panel attention">
          <div className="panel-head">
            <div className="title-with-icon">
              <span className="signal-mark" />
              <h2>Needs attention</h2>
            </div>
            <span className="count-pill">{alerts.length}</span>
          </div>
          <AlertList />
          <Link className="panel-foot" href="/alerts">
            Open alert centre <ArrowRight size={14} />
          </Link>
        </section>
        <section className="panel deploy-panel">
          <PanelHead title="Deployment overview" href="/deployments" />
          <DeploymentTable />
        </section>
        <section className="panel licence-panel">
          <PanelHead
            title="Licence expiries"
            href="/installations?filter=Expiring"
          />
          <div className="licence-note">
            <Clock3 size={14} />
            Next 30 days
          </div>
          <div className="licence-list">
            {expiring.map((i) => (
              <Link key={i.id} href={'/sites/' + i.siteId + '#' + i.id}>
                <div>
                  <strong>{siteById(i.siteId).name}</strong>
                  <small>{i.product}</small>
                </div>
                <span className={'due ' + (i.expiryDays < 7 ? 'urgent' : '')}>
                  {i.expiryDays} days
                </span>
              </Link>
            ))}
          </div>
        </section>
        <section className="panel full">
          <PanelHead
            title="Recent activity"
            href="/activity"
            label="Activity log"
          />
          <ActivityList />
        </section>
      </div>
      <div className="snapshot-note">
        <CircleCheck size={13} /> Fleet snapshot · {snapshot}, 16:30 IST
      </div>
    </>
  );
}
