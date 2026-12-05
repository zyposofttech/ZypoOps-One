'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Box, ChevronRight, type LucideIcon } from 'lucide-react';

export function Brand({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="brand" aria-label="ZypoOps One overview">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <rect width="40" height="40" rx="10" fill="#15323a" />
        <path d="M10 10h22l-6 7H4zm8 11h16L23 32H7z" fill="#65e5c9" />
      </svg>
      <span>
        ZypoOps <b>One</b>
      </span>
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function PanelHeader({
  title,
  href,
  label = 'View all',
  note,
  badge,
}: {
  title: string;
  href?: string;
  label?: string;
  note?: string;
  badge?: ReactNode;
}) {
  return (
    <div className="panel-head">
      <div>
        <div className="title-with-icon">
          <h2>{title}</h2>
          {badge}
        </div>
        {note && <p>{note}</p>}
      </div>
      {href && (
        <Link className="text-link" href={href}>
          {label} <ArrowRight size={14} />
        </Link>
      )}
    </div>
  );
}

export interface BreadcrumbItem {
  readonly label: string;
  readonly href?: string;
}

export function Breadcrumb({ items }: { items: readonly BreadcrumbItem[] }) {
  return (
    <nav className="breadcrumbs" aria-label="Breadcrumb">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`}>
            {idx > 0 && <ChevronRight size={13} aria-hidden="true" />}
            {isLast || !item.href ? (
              <b aria-current={isLast ? 'page' : undefined}>{item.label}</b>
            ) : (
              <Link href={item.href}>{item.label}</Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly count?: number;
}

export function Tabs({
  items,
  activeId,
  onChange,
  ariaLabel,
}: {
  items: readonly TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}) {
  return (
    <div className="ds-tabs" role="tablist" aria-label={ariaLabel}>
      {items.map((item) => {
        const selected = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={selected}
            className={'ds-tab' + (selected ? ' active' : '')}
            onClick={() => onChange(item.id)}
          >
            <span>{item.label}</span>
            {item.count !== undefined && (
              <span className="count-pill">{item.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function IconTile({
  icon: Icon = Box,
  tone = 'blue',
}: {
  icon?: LucideIcon;
  tone?: string;
}) {
  return (
    <span className={'icon-tile ' + tone}>
      <Icon size={17} strokeWidth={1.7} aria-hidden="true" />
    </span>
  );
}

export function DetailPanel({
  title,
  facts,
}: {
  title: string;
  facts: readonly [string, string][];
}) {
  return (
    <section className="panel">
      <PanelHeader title={title} />
      <dl className="facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
