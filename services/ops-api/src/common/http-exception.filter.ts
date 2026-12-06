/**
 * Global NestJS Exception Filter — maps HttpApiError and NestJS HttpExceptions
 * to canonical JSON error payloads and logs every unhandled 500 cleanly with
 * request correlation ID (zero silent error swallowing, ZOP-F-007).
 */

import {
  type ArgumentsHost,
  type ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { HttpApiError, logError } from './errors-and-logger.ts';

export class HttpApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId =
      (typeof res.getHeader('x-request-id') === 'string'
        ? (res.getHeader('x-request-id') as string)
        : undefined) ?? 'unknown';

    if (exception instanceof HttpApiError) {
      res.status(exception.status).json({
        code: exception.code,
        message: exception.message,
        fieldErrors: exception.fieldErrors,
        requestId,
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : (body as { message?: string }).message ?? exception.message;
      res.status(status).json({
        code: status === 404 ? 'NOT_FOUND' : 'HTTP_ERROR',
        message: Array.isArray(message) ? message.join('; ') : message,
        requestId,
      });
      return;
    }

    logError('http.unhandled_error', exception, {
      requestId,
      method: req.method,
      path: req.path,
      status: 500,
      code: 'INTERNAL_SERVER_ERROR',
    });

    res.status(500).json({
      code: 'OPERATION_REJECTED',
      message: 'An internal operations error occurred.',
      requestId,
    });
  }
}
