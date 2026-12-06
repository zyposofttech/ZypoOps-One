/**
 * Single Authoritative NestJS HTTP Application Entrypoint for ZypoOps One.
 *
 * Security & Governance Guards (Preserved):
 * - Refuses to start in NODE_ENV=production pending OD05/OD08/AUX-01 approval.
 * - Requires ZOP_DEV_INTEGRATION_APPROVED=true opt-in.
 * - Binds strictly to 127.0.0.1.
 * - Imports preserved Sprint 3R.3 OperationsModule alongside all cohesive HTTP domain modules.
 */

import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { OperationsModule } from '../app.ts';
import { AuthModule } from './auth/auth.module.ts';
import { HttpApiExceptionFilter } from './common/http-exception.filter.ts';
import { logInfo } from './common/errors-and-logger.ts';
import { CustomersModule } from './customers/customers.module.ts';
import { FleetActivitySearchModule } from './fleet/fleet.module.ts';
import { HealthModule } from './health/health.module.ts';
import { InstallationsModule } from './installations/installations.module.ts';
import { LicensingModule } from './licensing/licensing.module.ts';
import { OperatorsModule } from './operators/operators.module.ts';
import { ProductsModule } from './products/products.module.ts';
import { SitesModule } from './sites/sites.module.ts';

export class OpsAppModule {}
Module({
  imports: [
    OperationsModule,
    AuthModule,
    HealthModule,
    FleetActivitySearchModule,
    CustomersModule,
    SitesModule,
    InstallationsModule,
    OperatorsModule,
    ProductsModule,
    LicensingModule,
  ],
})(OpsAppModule);

export async function bootstrapOpsApi(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    console.error(
      'REFUSED: Local dev NestJS HTTP/BFF server cannot run in NODE_ENV=production without production OD05/Q05 approval.',
    );
    process.exit(1);
  }

  if (process.env.ZOP_DEV_INTEGRATION_APPROVED !== 'true') {
    console.error(
      'REFUSED: Set ZOP_DEV_INTEGRATION_APPROVED=true in .env.dev after confirming isolated local dev approval.',
    );
    process.exit(1);
  }

  const port = Number(process.env.OPS_HTTP_PORT || 4100);
  const consoleOrigin = (
    process.env.OPS_CONSOLE_ORIGIN || 'http://127.0.0.1:3410'
  ).replace(/\/+$/, '');

  const app = await NestFactory.create(OpsAppModule, {
    logger: ['error', 'warn'],
  });

  app.enableCors({
    origin: consoleOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept', 'X-Request-Id'],
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const startedAt = Date.now();
    const requestId =
      (typeof req.headers['x-request-id'] === 'string' &&
        req.headers['x-request-id'].trim()) ||
      randomUUID();
    res.setHeader('x-request-id', requestId);
    res.on('finish', () => {
      if (req.path === '/healthz') return;
      logInfo('http.request', {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    });
    next();
  });

  app.useGlobalFilters(new HttpApiExceptionFilter());
  app.enableShutdownHooks();

  await app.listen(port, '127.0.0.1');
  logInfo('server.started', {
    message: `ZypoOps One NestJS HTTP/BFF listening on http://127.0.0.1:${port}`,
  });
}

void bootstrapOpsApi();
