'use client';

import Link from 'next/link';
import { ClockAlert } from 'lucide-react';

export function SessionExpiredScreen() {
  return (
    <section className="panel state-panel" role="alert">
      <div className="empty">
        <ClockAlert size={28} aria-hidden="true" />
        <h1>Session expired</h1>
        <p>
          Your operator session has timed out. Sign in again with Zyposoft SSO
          to resume operations.
        </p>
        <div className="error-actions">
          <Link href="/login?reason=expired" className="button primary">
            Sign in again
          </Link>
        </div>
      </div>
    </section>
  );
}
