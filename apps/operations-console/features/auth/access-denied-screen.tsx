'use client';

import Link from 'next/link';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../../auth';

export function AccessDeniedScreen({
  requiredPermission,
}: {
  requiredPermission?: string;
}) {
  const { session } = useAuth();

  return (
    <section className="panel state-panel" role="alert">
      <div className="empty">
        <ShieldAlert size={28} aria-hidden="true" />
        <h1>Access denied</h1>
        <p>
          Your current operator session does not hold permission to view this
          workspace section
          {requiredPermission ? ` (${requiredPermission})` : ''}.
        </p>
        <small className="mono error-code">
          Session state: {session.status.toUpperCase()} · Tenant/site
          authorisation is enforced fail-closed
        </small>
        <div className="error-actions">
          <Link href="/" className="button">
            Return to overview
          </Link>
          <Link href="/login" className="button primary">
            Sign in
          </Link>
        </div>
      </div>
    </section>
  );
}
