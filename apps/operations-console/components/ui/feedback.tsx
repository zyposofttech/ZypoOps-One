'use client';

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { CircleAlert, Inbox, RefreshCw, X } from 'lucide-react';
import type { OperationsError } from '../../contracts';

export type BadgeTone = 'green' | 'red' | 'amber' | 'blue' | 'purple' | 'teal' | 'neutral';

export function resolveStatusTone(value: string): BadgeTone {
  const normalized = value.trim();
  if (
    [
      'Healthy',
      'HEALTHY',
      'Active',
      'ACTIVE',
      'Online',
      'ONLINE',
      'Completed',
      'SUCCEEDED',
      'FRESH',
      'ASSIGNED',
      'ENROLLED',
      'TERMINAL_RECEIPT',
    ].includes(normalized)
  ) {
    return 'green';
  }
  if (
    [
      'Critical',
      'Offline',
      'OFFLINE',
      'DOWN',
      'Exited',
      'EXITED',
      'UNTRUSTED',
      'EXPIRED',
      'REVOKED',
      'Rejected',
      'REJECTED',
      'RECONCILIATION_REQUIRED',
      'Reconciliation required',
    ].includes(normalized)
  ) {
    return 'red';
  }
  if (
    [
      'Degraded',
      'DEGRADED',
      'Warning',
      'Suspended',
      'SUSPENDED_FOR_ONBOARDING',
      'Expiring',
      'STALE',
      'Stale',
      'NOT_EFFECTIVE',
    ].includes(normalized)
  ) {
    return 'amber';
  }
  if (['UNKNOWN', 'Unknown', 'UNVERIFIED', 'UNENROLLED'].includes(normalized)) {
    return 'neutral';
  }
  return 'blue';
}

export function StatusBadge({
  value,
  tone,
}: {
  value: string;
  tone?: BadgeTone;
}) {
  const resolved = tone ?? resolveStatusTone(value);
  return (
    <span className={'status ' + resolved}>
      <i aria-hidden="true" />
      {value}
    </span>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={['panel', className].filter(Boolean).join(' ')}>
      {children}
    </section>
  );
}

export function Skeleton({ label = 'Loading workspace' }: { label?: string }) {
  return (
    <section className="loading" aria-label={label} role="status">
      <span />
      <div />
      <div />
    </section>
  );
}

export function EmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty" role="status">
      <Inbox size={26} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{description}</p>
      {children}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load workspace data',
  description,
  error,
  onRetry,
  children,
}: {
  title?: string;
  description?: string;
  error?: OperationsError | null;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  const message =
    description ??
    error?.message ??
    'An error occurred while communicating with the operations service.';

  return (
    <div className="empty error-state" role="alert">
      <CircleAlert size={26} aria-hidden="true" />
      <h3>{title}</h3>
      <p>{message}</p>
      {error?.code && (
        <small className="mono error-code">
          Code: {error.code}
          {error.dependency ? ` · ${error.dependency}` : ''}
        </small>
      )}
      <div className="error-actions">
        {onRetry && (
          <button type="button" className="button" onClick={onRetry}>
            <RefreshCw size={14} />
            Retry
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

export interface ToastMessage {
  readonly id: string;
  readonly title: string;
  readonly description?: string;
  readonly tone?: 'info' | 'success' | 'warning' | 'error';
}

interface ToastContextValue {
  readonly notify: (toast: Omit<ToastMessage, 'id'>) => void;
  readonly dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (toast: Omit<ToastMessage, 'id'>) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    [],
  );

  const value = useMemo(() => ({ notify, dismiss }), [notify, dismiss]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          className="toast-region"
          role="region"
          aria-label="Notifications"
          aria-live="polite"
        >
          {toasts.map((t) => (
            <div key={t.id} className={`toast toast-${t.tone ?? 'info'}`}>
              <div>
                <strong>{t.title}</strong>
                {t.description && <p>{t.description}</p>}
              </div>
              <button
                type="button"
                className="icon-btn"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
              >
                <X size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      notify: () => {},
      dismiss: () => {},
    };
  }
  return ctx;
}
