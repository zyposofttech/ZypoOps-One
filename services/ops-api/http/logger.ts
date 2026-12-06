/**
 * Structured JSON logger for the ZypoOps One Operations API.
 *
 * Emits single-line JSON entries with correlation IDs and safe metadata only.
 * Never logs session tokens, cookies, passwords, authorization headers, or raw SQL params.
 */

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  readonly timestamp: string;
  readonly level: LogLevel;
  readonly service: 'zypoops-ops-api';
  readonly event: string;
  readonly requestId?: string;
  readonly method?: string;
  readonly path?: string;
  readonly status?: number;
  readonly durationMs?: number;
  readonly code?: string;
  readonly message?: string;
  readonly details?: Record<string, string | number | boolean | null | undefined>;
}

function emit(level: LogLevel, payload: Omit<LogEntry, 'timestamp' | 'level' | 'service'>): void {
  const line = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    service: 'zypoops-ops-api',
    ...payload,
  });
  if (level === 'error') {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export function logInfo(
  event: string,
  meta: Omit<LogEntry, 'timestamp' | 'level' | 'service' | 'event'> = {},
): void {
  emit('info', { event, ...meta });
}

export function logWarn(
  event: string,
  meta: Omit<LogEntry, 'timestamp' | 'level' | 'service' | 'event'> = {},
): void {
  emit('warn', { event, ...meta });
}

export function logError(
  event: string,
  err: unknown,
  meta: Omit<LogEntry, 'timestamp' | 'level' | 'service' | 'event' | 'message'> = {},
): void {
  const message = err instanceof Error ? err.message : String(err);
  const code =
    err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string'
      ? (err as { code: string }).code
      : meta.code;
  emit('error', {
    event,
    ...meta,
    code,
    message,
  });
}
