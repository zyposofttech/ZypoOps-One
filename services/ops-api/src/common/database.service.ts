/**
 * Authoritative PostgreSQL / Prisma runtime service for ZypoOps One (ZOP-F-002).
 *
 * Enforces mandatory non-owner runtime isolation:
 * - Supports a dedicated DATABASE_RUNTIME_URL (least-privilege runtime user)
 *   separate from migration/bootstrap credentials (DATABASE_URL).
 * - Inside `runScoped(tenantId, siteId, fn)`, ALWAYS switches to non-owner role
 *   `zop_runtime` (NOBYPASSRLS) and sets transaction-local `app.tenant_id` /
 *   `app.site_id` so PostgreSQL FORCE ROW LEVEL SECURITY cannot be bypassed.
 * - Fails closed if tenantId is missing or blank.
 */

import type { OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { defineInjectable } from './nest-helpers.ts';
import { HttpApiError } from './errors-and-logger.ts';

export type PrismaTx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

export class DatabaseService implements OnModuleDestroy {
  readonly prisma: PrismaClient;

  constructor() {
    const runtimeUrl =
      process.env.DATABASE_RUNTIME_URL?.trim() || process.env.DATABASE_URL?.trim();
    this.prisma = runtimeUrl
      ? new PrismaClient({ datasources: { db: { url: runtimeUrl } } })
      : new PrismaClient();
  }

  async onModuleDestroy(): Promise<void> {
    await this.prisma.$disconnect();
  }

  /**
   * Executes a tenant/site-scoped database transaction under the non-owner
   * `zop_runtime` role so PostgreSQL FORCE ROW LEVEL SECURITY is always enforced.
   */
  async runScoped<T>(
    tenantId: string,
    siteId: string | null,
    fn: (tx: PrismaTx) => Promise<T>,
  ): Promise<T> {
    if (!tenantId || !tenantId.trim()) {
      throw new HttpApiError(
        403,
        'MISSING_TENANT_SCOPE',
        'Fail-closed: tenant scope is required for protected database access.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE zop_runtime');
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId.trim()}, true)`;
      if (siteId && siteId.trim()) {
        await tx.$executeRaw`SELECT set_config('app.site_id', ${siteId.trim()}, true)`;
      } else {
        await tx.$executeRaw`SELECT set_config('app.site_id', '', true)`;
      }
      return fn(tx);
    });
  }

  /**
   * Executes a non-tenant-scoped administrative/auth query under `zop_runtime`
   * with empty `app.tenant_id` (ensuring any RLS-protected table remains closed).
   */
  async runAsRuntime<T>(fn: (tx: PrismaTx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe('SET LOCAL ROLE zop_runtime');
      await tx.$executeRaw`SELECT set_config('app.tenant_id', '', true)`;
      await tx.$executeRaw`SELECT set_config('app.site_id', '', true)`;
      return fn(tx);
    });
  }
}

defineInjectable(DatabaseService);
