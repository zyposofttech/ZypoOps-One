'use client';

/**
 * ZypoOps One Enterprise Login Screen (Wave B).
 *
 * Rules:
 * - Completely independent of the dashboard shell.
 * - Delegates operator authentication to the approved OIDC/WebAuthn IdP
 *   (no password collection, no hardcoded credentials, no fake login success).
 * - Does NOT expose a public preview-access button in normal application mode.
 * - Supports light/dark theme toggle, return-path preservation, session/error
 *   reason handling, and account recovery guidance.
 */

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { sanitizeReturnPath, useAuth } from '../../auth';
import { validateLoginForm } from '../../data';
import { Brand, Button, FormField, Input } from '../../components/ui';

const THEME_PREF_KEY = 'zypoops-console.theme';

const REASON_MESSAGES: Record<string, { tone: 'warning' | 'error'; text: string }> = {
  expired: {
    tone: 'warning',
    text: 'Your operator session has expired. Sign in again with Zyposoft SSO to continue.',
  },
  invalid: {
    tone: 'error',
    text: 'Your previous session could not be verified. Sign in again to establish a fresh session.',
  },
  denied: {
    tone: 'error',
    text: 'Your account does not hold permission for the requested operations route.',
  },
  unavailable: {
    tone: 'error',
    text: 'The authentication service is temporarily unavailable. Retry shortly or contact Security Operations.',
  },
};

export function LoginScreen({
  nextPath = '/',
  reason,
}: {
  nextPath?: string;
  reason?: string;
}) {
  const { adapter, session } = useAuth();
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'info' | 'error';
    text: string;
  } | null>(null);

  const safeNext = sanitizeReturnPath(nextPath);
  const reasonBanner = reason ? REASON_MESSAGES[reason] : undefined;

  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_PREF_KEY);
      if (saved === 'dark' || saved === 'light') {
        setTheme(saved);
        document.documentElement.dataset.theme = saved;
      }
    } catch {
      // Ignore unavailable UI preference storage.
    }
  }, []);

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light';
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_PREF_KEY, next);
    } catch {
      // Ignore unavailable UI preference storage.
    }
  }

  const errors = validateLoginForm({ email });
  const emailError = touched ? errors.email : undefined;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched(true);
    setStatusBanner(null);
    if (errors.email) {
      document.getElementById('operator-email')?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const result = await adapter.beginOidcSignIn(email, safeNext);
      if (result.status === 'REDIRECTING' && result.redirectUrl) {
        window.location.assign(result.redirectUrl);
        return;
      }
      setStatusBanner({
        tone: result.status === 'SERVICE_UNAVAILABLE' ? 'error' : 'info',
        text: result.message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-stage">
      <div className="auth-topbar">
        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={
            'Switch to ' + (theme === 'light' ? 'dark' : 'light') + ' theme'
          }
        >
          {theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>
      </div>

      <div className="auth-card">
        <div className="auth-brand">
          <Brand href="/login" />
        </div>

        <header className="auth-header">
          <h1>Sign in to Operations Console</h1>
          <p>
            Authorised Zyposoft operations portal for customer lifecycle, site
            provisioning and fleet health.
          </p>
        </header>

        {reasonBanner && (
          <div
            className={
              'auth-alert ' +
              (reasonBanner.tone === 'error' ? 'auth-alert-error' : 'auth-alert-warn')
            }
            role="alert"
          >
            <AlertCircle size={16} aria-hidden="true" />
            <p>{reasonBanner.text}</p>
          </div>
        )}

        <form className="auth-form" noValidate onSubmit={handleSubmit}>
          <FormField
            id="operator-email"
            label="Work email"
            error={emailError}
            inlineError
            required
          >
            <Input
              id="operator-email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="operator@zyposoft.com"
              value={email}
              invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'operator-email-error' : undefined}
              onChange={(e) => setEmail(e.target.value)}
              onBlur={() => setTouched(true)}
            />
          </FormField>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={submitting}
            icon={<KeyRound size={16} />}
            className="auth-submit"
          >
            {submitting
              ? 'Verifying identity provider…'
              : 'Continue with Zyposoft SSO'}
          </Button>
        </form>

        {statusBanner && (
          <div
            className={
              statusBanner.tone === 'error'
                ? 'auth-alert auth-alert-error'
                : 'auth-notice'
            }
            role={statusBanner.tone === 'error' ? 'alert' : 'status'}
          >
            {statusBanner.tone === 'error' ? (
              <AlertCircle size={16} aria-hidden="true" />
            ) : (
              <ShieldCheck size={16} aria-hidden="true" />
            )}
            <p>{statusBanner.text}</p>
          </div>
        )}

        <div className="auth-boundary">
          <p>
            <strong>Identity provider:</strong> {adapter.providerName}
          </p>
          <p>{session.iamDependencyNote}</p>
          <p className="auth-recovery">
            Account recovery: Lost WebAuthn passkeys or locked operator accounts
            require break-glass recovery through Zyposoft Security Operations
            (OD05 / Q05).
          </p>
        </div>
      </div>
    </div>
  );
}
