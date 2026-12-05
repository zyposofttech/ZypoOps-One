/**
 * Validates post-login return paths to prevent open redirects and redirect loops.
 */

const DISALLOWED_RETURN_PREFIXES = [
  '/login',
  '/access-denied',
  '/session-expired',
  '/api/',
];

export function sanitizeReturnPath(raw: string | null | undefined): string {
  if (!raw) return '/';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/';
  }
  if (trimmed.includes('\\') || /[\r\n]/.test(trimmed)) {
    return '/';
  }
  for (const prefix of DISALLOWED_RETURN_PREFIXES) {
    if (trimmed === prefix || trimmed.startsWith(prefix + '/') || trimmed.startsWith(prefix + '?')) {
      return '/';
    }
  }
  return trimmed;
}
