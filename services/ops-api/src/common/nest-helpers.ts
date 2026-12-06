/**
 * Node 24 native TypeScript-compatible NestJS decorator helpers.
 *
 * Allows genuine NestJS @Controller, @Get/@Post/@Patch/@Delete, @Req/@Res,
 * @Injectable, @Inject, and @Module wiring without requiring TypeScript
 * emitDecoratorMetadata or a separate compilation step.
 */

import {
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export function defineRoute(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  proto: any,
  methodName: string,
  httpMethod: HttpMethod,
  path = '',
  statusCode?: number,
): void {
  const desc = Object.getOwnPropertyDescriptor(proto, methodName);
  if (!desc) {
    throw new Error(`Route method ${methodName} not found on controller prototype.`);
  }
  const verb =
    httpMethod === 'GET'
      ? Get
      : httpMethod === 'POST'
        ? Post
        : httpMethod === 'PATCH'
          ? Patch
          : Delete;
  verb(path)(proto, methodName, desc);
  if (statusCode !== undefined) {
    HttpCode(statusCode)(proto, methodName, desc);
  }
  Req()(proto, methodName, 0);
  Res({ passthrough: true })(proto, methodName, 1);
}

export function defineInjectable(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  target: any,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  deps: readonly any[] = [],
): void {
  Injectable()(target);
  deps.forEach((token, idx) => {
    Inject(token)(target, undefined, idx);
  });
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const pair of cookieHeader.split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    result[pair.slice(0, idx).trim()] = decodeURIComponent(
      pair.slice(idx + 1).trim(),
    );
  }
  return result;
}
