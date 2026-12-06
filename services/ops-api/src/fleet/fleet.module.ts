import { Controller, Module } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionService, type VerifiedOperatorContext } from '../auth/session.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

export class FleetActivitySearchService {
  private readonly db: DatabaseService;
  private readonly sessions: SessionService;

  constructor(db: DatabaseService, sessions: SessionService) {
    this.db = db;
    this.sessions = sessions;
  }

  async overview(ctx: VerifiedOperatorContext) {
    this.sessions.requirePermission(ctx, 'fleet:read');
    const snapshotDate = new Date().toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });

    if (ctx.authorizedTenants.length === 0) {
      return {
        snapshotDate,
        snapshotTimestampIst: 'Live PostgreSQL',
        totalCustomers: 0,
        activeCustomers: 0,
        totalSites: 0,
        regionCount: 0,
        totalInstallations: 0,
        deployedProductCount: 0,
        healthyInstallations: 0,
        degradedInstallations: 0,
        offlineInstallations: 0,
        staleInstallations: 0,
        unknownInstallations: 0,
        healthPercentage: '0.0',
        connectivity24h: { period: '24h', points: [], labels: [], onlineCount: 0, offlineCount: 0, staleCount: 0 },
        connectivity7d: { period: '7d', points: [], labels: [], onlineCount: 0, offlineCount: 0, staleCount: 0 },
        alerts: [],
        recentDeployments: [],
        expiringEntitlements: [],
        recentActivity: [],
      };
    }

    return this.db.runAsRuntime(async (tx) => {
      const tenants = await tx.$queryRaw<Array<{ id: string; status: string }>>`
        SELECT id::text AS id, status FROM zop.tenant WHERE id = ANY(${ctx.authorizedTenants}::uuid[])
      `;
      const sites = await tx.$queryRaw<Array<{ id: string; region: string | null }>>`
        SELECT id::text AS id, region FROM zop.site WHERE tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
      `;
      const installations = await tx.$queryRaw<Array<{ id: string; product_key: string | null }>>`
        SELECT id::text AS id, product_key FROM zop.installation WHERE tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
      `;
      const distinctRegions = new Set(sites.map((s) => (s.region ?? '').trim()).filter(Boolean));
      const products = new Set(installations.map((i) => i.product_key).filter(Boolean));

      const activityRows = await tx.$queryRaw<
        Array<{ id: string; event_type: string; summary: string; actor_subject: string; created_at: Date }>
      >`
        SELECT id::text AS id, event_type, summary, actor_subject, created_at
        FROM zop.operator_admin_event
        ORDER BY created_at DESC
        LIMIT 15
      `.catch(() => []);

      const alertRows = activityRows.filter((r) =>
        r.event_type === 'OPERATOR_INVITE_FAILED' || r.event_type === 'LICENCE_PROPOSAL_REJECTED',
      );

      return {
        snapshotDate,
        snapshotTimestampIst: 'Live PostgreSQL',
        totalCustomers: tenants.length,
        activeCustomers: tenants.filter((t) => t.status === 'ACTIVE').length,
        totalSites: sites.length,
        regionCount: distinctRegions.size,
        totalInstallations: installations.length,
        deployedProductCount: products.size,
        healthyInstallations: 0,
        degradedInstallations: 0,
        offlineInstallations: 0,
        staleInstallations: 0,
        unknownInstallations: installations.length,
        healthPercentage: '0.0',
        connectivity24h: { period: '24h', points: [], labels: [], onlineCount: 0, offlineCount: 0, staleCount: 0 },
        connectivity7d: { period: '7d', points: [], labels: [], onlineCount: 0, offlineCount: 0, staleCount: 0 },
        alerts: alertRows.map((r) => ({
          id: r.id,
          title: r.summary,
          detail: r.summary,
          count: 1,
          severity: 'Warning',
          filterKey: 'Expiring',
        })),
        recentDeployments: [],
        expiringEntitlements: [],
        recentActivity: activityRows.map((r) => ({
          id: r.id,
          eventCode: r.event_type,
          title: r.summary,
          detail: r.actor_subject,
          siteId: '',
          siteName: 'Operations Control Plane',
          status: 'ACTIVE',
          occurredAt: r.created_at.toISOString(),
          timeIst: r.created_at.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Kolkata',
          }),
        })),
      };
    });
  }

  async alerts(ctx: VerifiedOperatorContext) {
    this.sessions.requirePermission(ctx, 'alerts:read');
    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<Array<{ id: string; summary: string; created_at: Date }>>`
        SELECT id::text AS id, summary, created_at
        FROM zop.operator_admin_event
        WHERE event_type IN ('OPERATOR_INVITE_FAILED', 'LICENCE_PROPOSAL_REJECTED')
        ORDER BY created_at DESC
        LIMIT 25
      `,
    );
    return rows.map((r) => ({
      id: r.id,
      severity: 'Warning',
      title: r.summary,
      count: 1,
      detail: r.summary,
      filterKey: 'Expiring',
    }));
  }

  async activity(ctx: VerifiedOperatorContext) {
    this.sessions.requirePermission(ctx, 'activity:read');
    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{ id: string; event_type: string; summary: string; actor_subject: string; created_at: Date }>
      >`
        SELECT id::text AS id, event_type, summary, actor_subject, created_at
        FROM zop.operator_admin_event
        ORDER BY created_at DESC
        LIMIT 50
      `,
    );
    return rows.map((r) => ({
      id: r.id,
      eventCode: r.event_type,
      title: r.summary,
      detail: r.actor_subject,
      siteId: '',
      siteName: 'Operations Control Plane',
      status: 'ACTIVE',
      occurredAt: r.created_at.toISOString(),
      timeIst: r.created_at.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
        timeZone: 'Asia/Kolkata',
      }),
    }));
  }

  async search(ctx: VerifiedOperatorContext, qRaw: string) {
    this.sessions.requirePermission(ctx, 'fleet:read');
    const q = qRaw.trim();
    if (!q) return [];
    const like = `%${q}%`;
    const visible = this.sessions.visibleTenantIds(ctx);
    const results: Array<{
      id: string;
      name: string;
      meta: string;
      kind: 'Customer' | 'Site' | 'Installation' | 'Operator';
      href: string;
    }> = [];

    await this.db.runAsRuntime(async (tx) => {
      if (visible.length > 0) {
        const tenants = await tx.$queryRaw<Array<{ id: string; legal_name: string }>>`
          SELECT id::text AS id, legal_name FROM zop.tenant
          WHERE id = ANY(${visible}::uuid[]) AND legal_name ILIKE ${like}
          LIMIT 8
        `;
        for (const t of tenants) {
          results.push({ id: t.id, name: t.legal_name, meta: t.id, kind: 'Customer', href: `/customers/${t.id}` });
        }
        const sites = await tx.$queryRaw<Array<{ id: string; site_code: string; display_name: string }>>`
          SELECT id::text AS id, site_code, COALESCE(NULLIF(display_name, ''), site_code) AS display_name
          FROM zop.site
          WHERE tenant_id = ANY(${visible}::uuid[])
            AND (display_name ILIKE ${like} OR site_code ILIKE ${like})
          LIMIT 8
        `;
        for (const s of sites) {
          results.push({ id: s.id, name: s.display_name, meta: s.site_code, kind: 'Site', href: `/sites/${s.id}` });
        }
      }
      const products = await tx.$queryRaw<Array<{ id: string; name: string; product_key: string }>>`
        SELECT id::text AS id, name, product_key FROM zop.product_catalogue
        WHERE name ILIKE ${like} OR product_key ILIKE ${like}
        LIMIT 8
      `;
      for (const p of products) {
        results.push({ id: p.id, name: p.name, meta: p.product_key, kind: 'Customer', href: `/products/${p.id}` });
      }
    });

    return results;
  }
}

defineInjectable(FleetActivitySearchService, [DatabaseService, SessionService]);

export class FleetActivitySearchController {
  private readonly svc: FleetActivitySearchService;
  private readonly sessions: SessionService;

  constructor(svc: FleetActivitySearchService, sessions: SessionService) {
    this.svc = svc;
    this.sessions = sessions;
  }

  async overview(req: Request) {
    return this.svc.overview(await this.sessions.requireSession(req));
  }

  async alerts(req: Request) {
    return this.svc.alerts(await this.sessions.requireSession(req));
  }

  async activity(req: Request) {
    return this.svc.activity(await this.sessions.requireSession(req));
  }

  async search(req: Request) {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    return this.svc.search(await this.sessions.requireSession(req), q);
  }

  async deployments(req: Request, res: Response) {
    const ctx = await this.sessions.requireSession(req);
    this.sessions.requirePermission(ctx, 'deployments:read');
    res.setHeader('X-ZypoOps-Feature-Status', 'APPROVAL_GATED');
    return [];
  }
}

Controller('api/v1')(FleetActivitySearchController);
defineInjectable(FleetActivitySearchController, [FleetActivitySearchService, SessionService]);
defineRoute(FleetActivitySearchController.prototype, 'overview', 'GET', 'fleet/overview');
defineRoute(FleetActivitySearchController.prototype, 'alerts', 'GET', 'alerts');
defineRoute(FleetActivitySearchController.prototype, 'activity', 'GET', 'activity');
defineRoute(FleetActivitySearchController.prototype, 'search', 'GET', 'search');
defineRoute(FleetActivitySearchController.prototype, 'deployments', 'GET', 'deployments');

export class FleetActivitySearchModule {}
Module({
  imports: [AuthModule],
  controllers: [FleetActivitySearchController],
  providers: [FleetActivitySearchService],
})(FleetActivitySearchModule);
