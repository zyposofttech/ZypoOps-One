import { Controller, Module } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { OidcService } from '../auth/oidc.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

const STARTED_AT = Date.now();

export class HealthController {
  private readonly db: DatabaseService;
  private readonly oidc: OidcService;

  constructor(db: DatabaseService, oidc: OidcService) {
    this.db = db;
    this.oidc = oidc;
  }

  healthz() {
    return {
      status: 'ok',
      service: 'zypoops-ops-api',
      uptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
    };
  }

  async readyz(_req: Request, res: Response) {
    const checks: Record<string, { ok: boolean; error?: string }> = {
      postgres: { ok: false },
      keycloak: { ok: false },
    };
    try {
      await this.db.prisma.$queryRaw`SELECT 1`;
      checks.postgres = { ok: true };
    } catch (err) {
      checks.postgres = {
        ok: false,
        error: err instanceof Error ? err.message : 'DB unreachable',
      };
    }
    try {
      const kcRes = await fetch(
        `${this.oidc.config.issuer}/.well-known/openid-configuration`,
        { signal: AbortSignal.timeout(3000) },
      );
      checks.keycloak = kcRes.ok
        ? { ok: true }
        : { ok: false, error: `HTTP ${kcRes.status}` };
    } catch (err) {
      checks.keycloak = {
        ok: false,
        error: err instanceof Error ? err.message : 'IdP unreachable',
      };
    }
    const ready = checks.postgres.ok && checks.keycloak.ok;
    res.status(ready ? 200 : 503);
    return {
      status: ready ? 'ready' : 'degraded',
      checks,
    };
  }
}

Controller()(HealthController);
defineInjectable(HealthController, [DatabaseService, OidcService]);
defineRoute(HealthController.prototype, 'healthz', 'GET', 'healthz');
defineRoute(HealthController.prototype, 'readyz', 'GET', 'readyz');

export class HealthModule {}
Module({
  imports: [AuthModule],
  controllers: [HealthController],
})(HealthModule);
