'use client';

/**
 * ZypoOps One Enterprise Portal Sign-In Screen.
 * Exact ZypoSoft Editorial design system from ZypoDiagnostic One:
 * - Warm cream canvas (#f5f2eb) with editorial SVG background illustration.
 * - Centered pure white rounded-28px card with Enterprise Portal badge & amber CTA.
 * - Forces prompt=login on retry after denied/expired/logged_out states.
 */

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Moon,
  Sun,
} from 'lucide-react';
import { sanitizeReturnPath, useAuth } from '../../auth';
import { Button } from '../../components/ui';

const THEME_PREF_KEY = 'zypoops-console.theme';

const REASON_MESSAGES: Record<
  string,
  { tone: 'info' | 'warning' | 'error'; text: string }
> = {
  logged_out: {
    tone: 'info',
    text: 'You have been signed out of ZypoOps One.',
  },
  expired: {
    tone: 'warning',
    text: 'Your session has expired. Sign in again to continue.',
  },
  invalid: {
    tone: 'error',
    text: 'Your previous sign-in attempt expired or could not be verified. Please try again.',
  },
  denied: {
    tone: 'error',
    text: 'Your account is not authorised to access this workspace. Sign in with an authorised account or contact Zyposoft support.',
  },
  unavailable: {
    tone: 'error',
    text: 'The authentication service is temporarily unavailable. Please try again shortly.',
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
  const [submitting, setSubmitting] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [assistOpen, setAssistOpen] = useState(false);
  const autoStartedRef = useRef(false);

  const safeNext = sanitizeReturnPath(nextPath);
  const reasonBanner = reason ? REASON_MESSAGES[reason] : undefined;
  const shouldForceFreshLogin = Boolean(reason);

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

  useEffect(() => {
    if (autoStartedRef.current) return;
    if (!adapter.isConfigured || reason || session.isAuthenticated) return;
    autoStartedRef.current = true;
    setSubmitting(true);
    void adapter.beginOidcSignIn(safeNext).then((result) => {
      if (result.status === 'REDIRECTING' && result.redirectUrl) {
        window.location.assign(result.redirectUrl);
      } else {
        setSubmitting(false);
        setErrorMessage(result.message);
      }
    });
  }, [adapter, reason, safeNext, session.isAuthenticated]);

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

  async function handleSignIn() {
    if (submitting) return;
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const result = await adapter.beginOidcSignIn(
        safeNext,
        undefined,
        shouldForceFreshLogin,
      );
      if (result.status === 'REDIRECTING' && result.redirectUrl) {
        window.location.assign(result.redirectUrl);
        return;
      }
      setErrorMessage(result.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="zop-portal">
      <div
        id="editorial-bg-stage"
        aria-hidden="true"
        dangerouslySetInnerHTML={{
          __html: `<svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMax slice" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <pattern id="zop-amber-dots" x="0" y="0" width="16" height="16" patternUnits="userSpaceOnUse">
      <circle cx="5" cy="5" r="2" fill="#2B2E36" fill-opacity="0.52" />
      <circle cx="13" cy="13" r="2" fill="#2B2E36" fill-opacity="0.52" />
    </pattern>
  </defs>
  <g opacity="0.68">
    <line x1="72" y1="702" x2="1368" y2="702" stroke="#C8C2B4" stroke-width="1.5" stroke-linecap="round" />
    <path d="M 80 702 L 320 702 L 332 696 L 342 702 L 352 707 L 362 674 L 372 716 L 382 702 L 398 693 L 414 702 L 1020 702 L 1032 696 L 1042 702 L 1052 707 L 1062 674 L 1072 716 L 1082 702 L 1098 693 L 1114 702 L 1360 702" stroke="#7AC9B9" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="horizon-pulse-line" />
    <g class="bg-wings">
      <rect x="108" y="544" width="54" height="158" rx="8" fill="#F7CB79" stroke="#C8C2B4" stroke-width="1.4" />
      <rect x="110" y="546" width="50" height="154" rx="6" fill="url(#zop-amber-dots)" />
      <path d="M 186 588 L 186 646 L 266 646" stroke="#C8C2B4" stroke-width="1.4" stroke-linecap="round" />
      <path d="M 192 638 Q 226 632 260 596" stroke="#7AC9B9" stroke-width="2.2" stroke-linecap="round" />
      <path d="M 251 597 L 260 596 L 259 605" stroke="#7AC9B9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="232" cy="619" r="3.5" fill="#F7CB79" stroke="#A69F90" stroke-width="1.2" />
      <g>
        <rect x="266" y="674" width="64" height="18" rx="6" fill="#FAF8F4" stroke="#C8C2B4" stroke-width="1.5" />
        <circle cx="278" cy="696" r="5" fill="#C8C2B4" />
        <circle cx="318" cy="696" r="5" fill="#C8C2B4" />
        <path d="M 294 674 L 298 584 L 314 584 L 310 674 Z" fill="#FAF8F4" stroke="#C8C2B4" stroke-width="1.5" />
        <rect x="272" y="572" width="68" height="14" rx="5" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />
        <path d="M 304 572 L 296 528" stroke="#C8C2B4" stroke-width="2" stroke-linecap="round" />
        <rect x="252" y="458" width="76" height="56" rx="10" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.6" />
        <rect x="259" y="465" width="62" height="42" rx="6" fill="#E7F5F1" />
        <path d="M 288 472 L 268 498 A 32 32 0 0 0 308 498 Z" fill="#7AC9B9" fill-opacity="0.38" class="acoustic-wave-1" />
        <path d="M 264 495 A 36 36 0 0 0 312 495" stroke="#7AC9B9" stroke-width="1.8" stroke-linecap="round" class="acoustic-wave-2" />
      </g>
      <g class="clinician-breathe">
        <rect x="356" y="636" width="44" height="10" rx="5" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />
        <line x1="378" y1="646" x2="378" y2="702" stroke="#C8C2B4" stroke-width="1.6" />
        <line x1="362" y1="702" x2="394" y2="702" stroke="#C8C2B4" stroke-width="1.6" stroke-linecap="round" />
        <circle cx="384" cy="518" r="15" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" />
        <path d="M 374 510 C 378 500, 396 500, 400 514 C 404 522, 408 524, 412 522" stroke="#8F887A" stroke-width="2.2" stroke-linecap="round" />
        <path d="M 366 540 C 366 534, 398 534, 400 546 L 404 614 L 358 614 Z" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M 374 548 L 336 574 L 316 574" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M 362 614 L 334 616 L 328 694" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </g>
    </g>
    <g class="bg-wings">
      <g class="clinician-breathe">
        <line x1="1038" y1="604" x2="1158" y2="604" stroke="#C8C2B4" stroke-width="1.8" stroke-linecap="round" />
        <line x1="1052" y1="604" x2="1052" y2="702" stroke="#C8C2B4" stroke-width="1.5" />
        <line x1="1144" y1="604" x2="1144" y2="702" stroke="#C8C2B4" stroke-width="1.5" />
        <path d="M 1064 603 L 1094 603 L 1082 566 L 1054 566 Z" fill="#7AC9B9" stroke="#A69F90" stroke-width="1.4" stroke-linejoin="round" />
        <line x1="1064" y1="603" x2="1112" y2="603" stroke="#A69F90" stroke-width="1.8" stroke-linecap="round" />
        <circle cx="1132" cy="512" r="15" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" />
        <path d="M 1120 506 C 1126 495, 1144 497, 1147 510" stroke="#8F887A" stroke-width="2.2" stroke-linecap="round" />
        <path d="M 1114 536 C 1116 530, 1148 532, 1150 544 L 1154 624 L 1108 624 Z" fill="#FFFFFF" stroke="#B3AC9E" stroke-width="1.6" stroke-linejoin="round" />
        <path d="M 1126 548 L 1098 584 L 1084 588" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
        <rect x="1112" y="636" width="46" height="10" rx="5" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />
        <line x1="1135" y1="646" x2="1135" y2="702" stroke="#C8C2B4" stroke-width="1.6" />
        <path d="M 1112 624 L 1084 626 L 1078 696" stroke="#B3AC9E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
      </g>
      <g>
        <line x1="1186" y1="646" x2="1256" y2="646" stroke="#C8C2B4" stroke-width="1.6" stroke-linecap="round" />
        <rect x="1196" y="604" width="18" height="78" rx="9" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />
        <path d="M 1198 642 L 1212 642 L 1212 673 A 7 7 0 0 1 1198 673 Z" fill="#F7CB79" fill-opacity="0.72" />
        <rect x="1194" y="597" width="22" height="9" rx="3" fill="#F7CB79" stroke="#C8C2B4" stroke-width="1.3" />
        <rect x="1228" y="604" width="18" height="78" rx="9" fill="#FFFFFF" stroke="#C8C2B4" stroke-width="1.5" />
        <path d="M 1230 636 L 1244 636 L 1244 673 A 7 7 0 0 1 1230 673 Z" fill="#7AC9B9" fill-opacity="0.68" />
        <rect x="1226" y="597" width="22" height="9" rx="3" fill="#7AC9B9" stroke="#C8C2B4" stroke-width="1.3" />
      </g>
      <rect x="1278" y="556" width="54" height="146" rx="8" fill="#F7CB79" stroke="#C8C2B4" stroke-width="1.4" />
      <rect x="1280" y="558" width="50" height="142" rx="6" fill="url(#zop-amber-dots)" />
    </g>
  </g>
</svg>`,
        }}
      />

      <header className="zop-top-header">
        <div className="zop-brand-lockup">
          <div className="zop-brand-mark" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 28 28" fill="none">
              <path
                d="M6 7.5H21.5L8.5 20.5H22.5"
                stroke="#F7C568"
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="21.5" cy="7.5" r="2.2" fill="#7AC9B9" />
              <circle cx="7.5" cy="20.5" r="2.2" fill="#FFFFFF" />
            </svg>
          </div>
          <div className="zop-brand-text-col">
            <span className="zop-brand-wordmark">ZypoSoft.</span>
            <span className="zop-brand-subtitle">ZypoOps One</span>
            <span className="zop-brand-link">Operations Console • Control Plane</span>
          </div>
        </div>

        <nav className="zop-header-actions" aria-label="Portal utilities">
          <button
            type="button"
            className="zop-pill-btn"
            onClick={toggleTheme}
            aria-label={
              'Switch to ' + (theme === 'light' ? 'dark' : 'light') + ' theme'
            }
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            <span>{theme === 'light' ? 'Light' : 'Dark'}</span>
          </button>

          <button
            type="button"
            className="zop-pill-btn zop-pill-assist"
            onClick={() => setAssistOpen((v) => !v)}
          >
            <span className="zop-dot-teal" aria-hidden="true" />
            <span>Assistance</span>
          </button>
        </nav>
      </header>

      <main className="zop-main-stage">
        <section className="zop-login-card" aria-label="Operator Sign In">
          <div className="zop-card-badge-wrap">
            <span className="zop-card-badge">
              <span className="zop-dot-teal" aria-hidden="true" />
              <span>Enterprise Portal</span>
            </span>
          </div>

          <header className="zop-card-header">
            <h1>Welcome back</h1>
            <p>Sign in to access your ZypoOps One workspace.</p>
          </header>

          {reasonBanner && (
            <div
              className={
                reasonBanner.tone === 'info'
                  ? 'auth-notice'
                  : 'auth-alert ' +
                    (reasonBanner.tone === 'error'
                      ? 'auth-alert-error'
                      : 'auth-alert-warn')
              }
              role={reasonBanner.tone === 'info' ? 'status' : 'alert'}
            >
              {reasonBanner.tone === 'info' ? (
                <CheckCircle2 size={16} aria-hidden="true" />
              ) : (
                <AlertCircle size={16} aria-hidden="true" />
              )}
              <p>{reasonBanner.text}</p>
            </div>
          )}

          {assistOpen && (
            <div className="auth-notice" role="status">
              <CheckCircle2 size={16} aria-hidden="true" />
              <p>
                For operator access or account recovery, contact{' '}
                <strong>support@zyposoft.in</strong>.
              </p>
            </div>
          )}

          <div className="auth-form">
            <Button
              type="button"
              variant="primary"
              size="lg"
              loading={submitting}
              icon={<ArrowRight size={16} />}
              className="auth-submit"
              onClick={handleSignIn}
            >
              {submitting ? 'Redirecting to sign-in…' : 'Sign in'}
            </Button>
          </div>

          {errorMessage && (
            <div className="auth-alert auth-alert-error" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          )}

          {!adapter.isConfigured && !errorMessage && (
            <div className="auth-alert auth-alert-warn" role="status">
              <AlertCircle size={16} aria-hidden="true" />
              <p>{session.iamDependencyNote}</p>
            </div>
          )}

          <div className="zop-card-foot">
            <span>Authorised operators only</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span className="zop-emerald-dot" aria-hidden="true" />
              <span>Enterprise Portal</span>
            </span>
          </div>
        </section>
      </main>

      <footer className="zop-bottom-footer">
        <div>Zyposoft Technologies Private Limited</div>
        <div className="zop-footer-tagline">ZypoOps One • Operations Control Plane</div>
        <div>
          <a href="mailto:support@zyposoft.in">support@zyposoft.in</a>
        </div>
      </footer>
    </div>
  );
}
