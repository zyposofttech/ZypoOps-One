'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, KeyRound, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../auth';
import { useDataLayer, validateLoginForm } from '../../data';
import { Brand, Button, FormField, Input } from '../../components/ui';

export function LoginScreen() {
  const { adapter, session, resetPreviewState } = useAuth();
  const { isFixtureMode } = useDataLayer();
  const [email, setEmail] = useState('');
  const [touched, setTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const errors = validateLoginForm({ email });
  const emailError = touched ? errors.email : undefined;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setTouched(true);
    setStatusMessage(null);
    if (errors.email) {
      document.getElementById('operator-email')?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const result = await adapter.beginOidcSignIn(email);
      setStatusMessage(result.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-stage">
      <div className="auth-card">
        <div className="auth-brand">
          <Brand href="/login" />
        </div>

        <header className="auth-header">
          <h1>Sign in to Operations Console</h1>
          <p>
            Internal Zyposoft operations workspace for site lifecycle,
            deployments and fleet health.
          </p>
        </header>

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
            Continue with Zyposoft SSO
          </Button>
        </form>

        {statusMessage && (
          <div className="auth-notice" role="status">
            <ShieldCheck size={16} aria-hidden="true" />
            <p>{statusMessage}</p>
          </div>
        )}

        <div className="auth-boundary">
          <p>{session.iamDependencyNote}</p>
        </div>

        {isFixtureMode && (
          <div className="auth-preview-action">
            <Link
              href="/"
              className="text-link"
              onClick={() => resetPreviewState()}
            >
              Continue in unauthenticated dev fixture preview{' '}
              <ArrowRight size={14} />
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
