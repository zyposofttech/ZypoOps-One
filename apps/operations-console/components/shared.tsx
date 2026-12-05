'use client';
import Link from 'next/link';
import { useEffect, useId, useRef } from 'react';
import { ArrowRight, Box, CircleAlert, Inbox, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export function Brand() {
  return (
    <Link href="/" className="brand" aria-label="ZypoOps One overview">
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
export function Status({ value }: { value: string }) {
  const tone = ['Healthy', 'Active', 'Online', 'Completed'].includes(value)
    ? 'green'
    : ['Critical', 'Offline', 'Exited'].includes(value)
      ? 'red'
      : ['Degraded', 'Warning', 'Suspended', 'Expiring'].includes(value)
        ? 'amber'
        : 'blue';
  return (
    <span className={'status ' + tone}>
      <i />
      {value}
    </span>
  );
}
export function PageHead({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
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
export function PanelHead({
  title,
  href,
  label = 'View all',
  note,
}: {
  title: string;
  href?: string;
  label?: string;
  note?: string;
}) {
  return (
    <div className="panel-head">
      <div>
        <h2>{title}</h2>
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
export function IconTile({
  icon: Icon = Box,
  tone = 'blue',
}: {
  icon?: LucideIcon;
  tone?: string;
}) {
  return (
    <span className={'icon-tile ' + tone}>
      <Icon size={17} strokeWidth={1.7} />
    </span>
  );
}
export function Empty({
  title,
  description,
  children,
  error = false,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
  error?: boolean;
}) {
  const Icon = error ? CircleAlert : Inbox;
  return (
    <div className="empty" role={error ? 'alert' : 'status'}>
      <Icon size={26} />
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Skeleton() {
  return (
    <section className="loading" aria-label="Loading workspace" role="status">
      <span />
      <div />
      <div />
    </section>
  );
}
export function Dialog({
  title,
  onClose,
  children,
  drawer = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  drawer?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={drawer ? 'drawer' : 'dialog'}
      aria-labelledby={id}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const rect = e.currentTarget.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          )
            onClose();
        }
      }}
    >
      <header>
        <h2 id={id}>{title}</h2>
        <button
          className="icon-btn"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function DataTable({
  headers,
  children,
  caption,
}: {
  headers: string[];
  children: React.ReactNode;
  caption: string;
}) {
  return (
    <div
      className="table-scroll"
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table>
        <caption className="sr">{caption}</caption>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function DetailPanel({
  title,
  facts,
}: {
  title: string;
  facts: [string, string][];
}) {
  return (
    <section className="panel">
      <PanelHead title={title} />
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
