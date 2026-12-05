/**
 * Structured error codes aligned with O1-Sprint-3-API-Service-Catalogue.md
 * plus controlled frontend transport boundary codes.
 */

export type BackendErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'SIGNER_BINDING'
  | 'CSR_BINDING'
  | 'TOKEN_PROOF'
  | 'CLAIM_UNAVAILABLE'
  | 'IDENTITY_UNAVAILABLE'
  | 'APPROVAL_DENIED'
  | 'CONSENT_BINDING'
  | 'GRANT_BINDING'
  | 'AUTHORITY_EXPIRED'
  | 'BACKUP_UNAVAILABLE'
  | 'IDEMPOTENCY_CONFLICT'
  | 'ARTIFACT_CONFLICT'
  | 'REVISION_CONFLICT'
  | 'PROGRESS_SEQUENCE'
  | 'OUTCOME_CONFLICT'
  | 'SITE_HOLD'
  | 'RECONCILIATION_REQUIRED'
  | 'LIFECYCLE_APPROVAL_REQUIRED'
  | 'SIGNED_TRANSFER_CEREMONY_REQUIRED'
  | 'INVALID_INPUT'
  | 'INVALID_LEGAL_NAME'
  | 'INVALID_REFERENCE'
  | 'INVALID_UUID'
  | 'PAGE_LIMIT'
  | 'OPERATION_REJECTED';

export type TransportErrorCode =
  | 'SERVICE_UNAVAILABLE'
  | 'TRANSPORT_DISCONNECTED'
  | 'ADAPTER_NOT_APPROVED'
  | 'REQUEST_TIMEOUT'
  | 'REQUEST_ABORTED'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'NETWORK_ERROR';

export type OperationsErrorCode = BackendErrorCode | TransportErrorCode;

export interface StructuredErrorPayload {
  readonly code: OperationsErrorCode;
  readonly message: string;
  readonly retryable: boolean;
  readonly correlationId?: string;
  readonly status?: number;
  readonly dependency?: string;
  readonly fieldErrors?: Record<string, string>;
}

export class OperationsError extends Error {
  readonly code: OperationsErrorCode;
  readonly retryable: boolean;
  readonly correlationId?: string;
  readonly status?: number;
  readonly dependency?: string;
  readonly fieldErrors?: Record<string, string>;

  constructor(payload: StructuredErrorPayload) {
    super(payload.message);
    this.name = 'OperationsError';
    this.code = payload.code;
    this.retryable = payload.retryable;
    this.correlationId = payload.correlationId;
    this.status = payload.status;
    this.dependency = payload.dependency;
    this.fieldErrors = payload.fieldErrors;
  }
}

export function isOperationsError(error: unknown): error is OperationsError {
  return error instanceof OperationsError;
}

export function toOperationsError(error: unknown): OperationsError {
  if (error instanceof OperationsError) {
    return error;
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return new OperationsError({
      code: 'REQUEST_ABORTED',
      message: 'The request was cancelled before completion.',
      retryable: true,
    });
  }
  if (error instanceof Error) {
    return new OperationsError({
      code: 'NETWORK_ERROR',
      message: error.message || 'An unexpected error occurred.',
      retryable: true,
    });
  }
  return new OperationsError({
    code: 'OPERATION_REJECTED',
    message: 'The operation could not be completed.',
    retryable: false,
  });
}
