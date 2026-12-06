import { randomUUID } from 'node:crypto';
import { Controller, Module } from '@nestjs/common';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionService, type VerifiedOperatorContext } from '../auth/session.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { HttpApiError } from '../common/errors-and-logger.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

export class SitesService {
  private readonly db: DatabaseService;
  private readonly sessions: SessionService;

  constructor(db: DatabaseService, sessions: SessionService) {
    this.db = db;
    this.sessions = sessions;
  }

  async list(ctx: VerifiedOperatorContext) {
    this.sessions.requirePermission(ctx, 'sites:read');
    if (ctx.authorizedTenants.length === 0) {
      return { items: [], total: 0, page: 0, pageSize: 10, pageCount: 1, nextCursor: null, source: 'api' };
    }

    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          tenant_id: string;
          legal_name: string;
          site_code: string;
          display_name: string | null;
          city: string | null;
          region: string | null;
          status: string;
          timezone: string | null;
          connectivity: string | null;
          maintenance: string | null;
          install_count: bigint;
        }>
      >`
        SELECT s.id::text AS id, s.tenant_id::text AS tenant_id, t.legal_name, s.site_code,
               s.display_name, s.city, s.region, s.status, s.timezone, s.connectivity, s.maintenance,
               COUNT(i.id) AS install_count
        FROM zop.site s
        JOIN zop.tenant t ON t.id = s.tenant_id
        LEFT JOIN zop.installation i ON i.site_id = s.id AND i.tenant_id = s.tenant_id
        WHERE s.tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
        GROUP BY s.id, t.legal_name
        ORDER BY s.site_code ASC
        LIMIT 100
      `,
    );

    const items = rows.map((s) => ({
      id: s.id,
      siteCode: s.site_code,
      name: s.display_name || s.site_code,
      customerId: s.tenant_id,
      customerName: s.legal_name,
      city: s.city || 'On-premises',
      region: s.region || 'Unassigned',
      status: s.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
      timezone: s.timezone ?? 'Asia/Kolkata',
      deploymentProfile: 'SINGLE_SITE_LAN',
      dataLocation: 'CUSTOMER_SITE',
      connectivityProfile: s.connectivity === 'INTERMITTENT' ? 'INTERMITTENT' : 'LAN',
      maintenanceWindow: s.maintenance ?? 'SUN-0200-0400-IST',
      installationCount: Number(s.install_count),
      onlineCount: 0,
      aggregateHealth: 'UNKNOWN',
      healthFreshness: 'UNKNOWN',
    }));

    return { items, total: items.length, page: 0, pageSize: 100, pageCount: 1, nextCursor: null, source: 'api' };
  }

  async create(
    ctx: VerifiedOperatorContext,
    body: {
      customerId: string;
      siteCode: string;
      siteName: string;
      city: string;
      region?: string;
      timezone: string;
      connectivityProfile: string;
      maintenanceWindow: string;
    },
  ) {
    this.sessions.requirePermission(ctx, 'sites:manage');
    if (!ctx.authorizedTenants.includes(body.customerId)) {
      throw new HttpApiError(404, 'NOT_FOUND', 'Record was not found in your authorised scope.');
    }

    const siteId = randomUUID();
    const siteCode = body.siteCode.trim().toUpperCase();
    const displayName = body.siteName.trim() || siteCode;
    const city = body.city.trim() || 'On-premises';
    const region = body.region?.trim() || 'Unassigned';

    await this.db.runScoped(body.customerId, siteId, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.site
          (id, tenant_id, site_code, display_name, city, region, status, timezone, deployment_profile, data_location, connectivity, maintenance)
        VALUES
          (${siteId}::uuid, ${body.customerId}::uuid, ${siteCode}, ${displayName}, ${city}, ${region}, 'ACTIVE',
           ${body.timezone.trim()}, 'SINGLE_SITE_LAN', 'CUSTOMER_SITE',
           ${body.connectivityProfile}, ${body.maintenanceWindow.trim()})
      `;
    });

    return {
      id: siteId,
      siteCode,
      name: displayName,
      customerId: body.customerId,
      customerName: '',
      city,
      region,
      status: 'ACTIVE',
      timezone: body.timezone.trim(),
      deploymentProfile: 'SINGLE_SITE_LAN',
      dataLocation: 'CUSTOMER_SITE',
      connectivityProfile: body.connectivityProfile,
      maintenanceWindow: body.maintenanceWindow.trim(),
      installationCount: 0,
      onlineCount: 0,
      aggregateHealth: 'UNKNOWN',
      healthFreshness: 'UNKNOWN',
    };
  }

  async getById(ctx: VerifiedOperatorContext, siteId: string) {
    this.sessions.requirePermission(ctx, 'sites:read');
    const [row] = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          tenant_id: string;
          legal_name: string;
          site_code: string;
          display_name: string | null;
          city: string | null;
          region: string | null;
          status: string;
          timezone: string | null;
          connectivity: string | null;
          maintenance: string | null;
        }>
      >`
        SELECT s.id::text AS id, s.tenant_id::text AS tenant_id, t.legal_name, s.site_code,
               s.display_name, s.city, s.region, s.status, s.timezone, s.connectivity, s.maintenance
        FROM zop.site s
        JOIN zop.tenant t ON t.id = s.tenant_id
        WHERE s.id = ${siteId}::uuid AND s.tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
        LIMIT 1
      `,
    );
    if (!row) throw new HttpApiError(404, 'NOT_FOUND', 'Site not found.');

    const instRows = await this.db.runScoped(row.tenant_id, row.id, (tx) =>
      tx.$queryRaw<
        Array<{ id: string; product_key: string | null; status: string; installation_epoch: number }>
      >`
        SELECT id::text AS id, product_key, status, installation_epoch
        FROM zop.installation
        WHERE site_id = ${siteId}::uuid AND tenant_id = ${row.tenant_id}::uuid
        ORDER BY id ASC
      `,
    );

    const siteName = row.display_name || row.site_code;
    const installations = instRows.map((i) => ({
      id: i.id,
      siteId: row.id,
      siteName,
      customerId: row.tenant_id,
      installationEpoch: i.installation_epoch,
      registrationStatus: i.status === 'REGISTERED' ? 'REGISTERED' : 'RETIRED',
      productKey: i.product_key ?? 'zyposono-one',
      productName: i.product_key === 'zypodiagnostic-one' ? 'ZypoDiagnostic One' : 'ZypoSono One',
      version: null,
      agentStatus: 'UNENROLLED',
      currentHealth: 'UNKNOWN',
      lastKnownHealth: null,
      freshness: 'UNKNOWN',
      lastVerifiedAt: null,
      connectivity: 'UNVERIFIED',
      components: [],
      entitlement: {
        productKey: i.product_key ?? 'zyposono-one',
        state: 'UNKNOWN',
        policyEpoch: 0,
        expiresAt: null,
        daysRemaining: null,
        postGraceMode: 'WARN_ONLY',
      },
    }));

    return {
      site: {
        id: row.id,
        siteCode: row.site_code,
        name: siteName,
        customerId: row.tenant_id,
        customerName: row.legal_name,
        city: row.city || 'On-premises',
        region: row.region || 'Unassigned',
        status: row.status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
        timezone: row.timezone ?? 'Asia/Kolkata',
        deploymentProfile: 'SINGLE_SITE_LAN',
        dataLocation: 'CUSTOMER_SITE',
        connectivityProfile: row.connectivity === 'INTERMITTENT' ? 'INTERMITTENT' : 'LAN',
        maintenanceWindow: row.maintenance ?? 'SUN-0200-0400-IST',
        installationCount: installations.length,
        onlineCount: 0,
        aggregateHealth: 'UNKNOWN',
        healthFreshness: 'UNKNOWN',
      },
      customer: {
        id: row.tenant_id,
        legalName: row.legal_name,
        canonicalLifecycle: 'ACTIVE',
        lifecycle: 'Active',
        region: row.region || 'Unassigned',
        supportTier: 'Standard',
        contactRef: '',
        contractRef: '',
        approverRef: '',
        deploymentConstraint: 'STANDARD-ONPREM',
        siteCount: 1,
      },
      installations,
    };
  }
}

defineInjectable(SitesService, [DatabaseService, SessionService]);

export class SitesController {
  private readonly sites: SitesService;
  private readonly sessions: SessionService;

  constructor(sites: SitesService, sessions: SessionService) {
    this.sites = sites;
    this.sessions = sessions;
  }

  async list(req: Request) {
    return this.sites.list(await this.sessions.requireSession(req));
  }

  async create(req: Request) {
    return this.sites.create(await this.sessions.requireSession(req), req.body);
  }

  async getById(req: Request) {
    return this.sites.getById(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)));
  }
}

Controller('api/v1/sites')(SitesController);
defineInjectable(SitesController, [SitesService, SessionService]);
defineRoute(SitesController.prototype, 'list', 'GET');
defineRoute(SitesController.prototype, 'create', 'POST', '', 201);
defineRoute(SitesController.prototype, 'getById', 'GET', ':id');

export class SitesModule {}
Module({
  imports: [AuthModule],
  controllers: [SitesController],
  providers: [SitesService],
  exports: [SitesService],
})(SitesModule);
