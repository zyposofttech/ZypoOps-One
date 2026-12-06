import { createHash, randomUUID } from 'node:crypto';
import { Controller, Module } from '@nestjs/common';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionService, type VerifiedOperatorContext } from '../auth/session.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { HttpApiError } from '../common/errors-and-logger.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

export class InstallationsService {
  private readonly db: DatabaseService;
  private readonly sessions: SessionService;

  constructor(db: DatabaseService, sessions: SessionService) {
    this.db = db;
    this.sessions = sessions;
  }

  async list(ctx: VerifiedOperatorContext) {
    this.sessions.requirePermission(ctx, 'installations:read');
    if (ctx.authorizedTenants.length === 0) {
      return { items: [], total: 0, page: 0, pageSize: 10, pageCount: 1, nextCursor: null, source: 'api' };
    }

    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          site_id: string;
          tenant_id: string;
          site_code: string;
          display_name: string | null;
          product_key: string | null;
          status: string;
          installation_epoch: number;
        }>
      >`
        SELECT i.id::text AS id, i.site_id::text AS site_id, i.tenant_id::text AS tenant_id,
               s.site_code, s.display_name, i.product_key, i.status, i.installation_epoch
        FROM zop.installation i
        JOIN zop.site s ON s.id = i.site_id AND s.tenant_id = i.tenant_id
        WHERE i.tenant_id = ANY(${ctx.authorizedTenants}::uuid[])
        ORDER BY i.id ASC
        LIMIT 100
      `,
    );

    const items = rows.map((i) => ({
      id: i.id,
      siteId: i.site_id,
      siteName: i.display_name || i.site_code,
      customerId: i.tenant_id,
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

    return { items, total: items.length, page: 0, pageSize: 100, pageCount: 1, nextCursor: null, source: 'api' };
  }

  async register(
    ctx: VerifiedOperatorContext,
    body: {
      siteId: string;
      installationId?: string;
      productKey: string;
      hostBindingDigest?: string;
      hostBindingLabel?: string;
    },
  ) {
    this.sessions.requirePermission(ctx, 'installations:manage');
    let site: { id: string; tenant_id: string; site_code: string; display_name: string | null } | undefined;
    for (const tid of ctx.authorizedTenants) {
      const [found] = await this.db.runScoped(tid, body.siteId, (tx) =>
        tx.$queryRaw<Array<{ id: string; tenant_id: string; site_code: string; display_name: string | null }>>`
          SELECT id::text AS id, tenant_id::text AS tenant_id, site_code, display_name
          FROM zop.site
          WHERE id = ${body.siteId}::uuid
          LIMIT 1
        `,
      );
      if (found) {
        site = found;
        break;
      }
    }
    if (!site) throw new HttpApiError(404, 'NOT_FOUND', 'Target site not found in your authorised scope.');

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const id = body.installationId && uuidRe.test(body.installationId.trim())
      ? body.installationId.trim().toLowerCase()
      : randomUUID();
    const productKey = body.productKey.trim();
    const hostHash =
      body.hostBindingDigest && /^[a-f0-9]{64}$/i.test(body.hostBindingDigest.trim())
        ? body.hostBindingDigest.trim().toLowerCase()
        : createHash('sha256')
            .update(`${site.id}:${productKey}:${body.hostBindingLabel || id}`)
            .digest('hex');

    await this.db.runScoped(site.tenant_id, site.id, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.installation
          (id, tenant_id, site_id, installation_epoch, status, host_binding_sha256, product_key)
        VALUES
          (${id}::uuid, ${site.tenant_id}::uuid, ${site.id}::uuid, 1, 'REGISTERED', ${hostHash}, ${productKey})
      `;
    });

    return {
      id,
      siteId: site.id,
      siteName: site.display_name || site.site_code,
      customerId: site.tenant_id,
      installationEpoch: 1,
      registrationStatus: 'REGISTERED',
      productKey,
      productName: productKey === 'zypodiagnostic-one' ? 'ZypoDiagnostic One' : productKey,
      version: null,
      agentStatus: 'UNENROLLED',
      currentHealth: 'UNKNOWN',
      lastKnownHealth: null,
      freshness: 'UNKNOWN',
      lastVerifiedAt: null,
      connectivity: 'UNVERIFIED',
      components: [],
      entitlement: {
        productKey,
        state: 'UNKNOWN',
        policyEpoch: 0,
        expiresAt: null,
        daysRemaining: null,
        postGraceMode: 'WARN_ONLY',
      },
    };
  }

  async getById(ctx: VerifiedOperatorContext, installationId: string) {
    this.sessions.requirePermission(ctx, 'installations:read');
    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          tenant_id: string;
          site_id: string;
          installation_epoch: number;
          status: string;
          host_binding_sha256: string;
          product_key: string | null;
          site_code: string;
          site_name: string;
          site_city: string;
          site_region: string;
          site_status: string;
          site_timezone: string | null;
          site_connectivity: string | null;
          site_maintenance: string | null;
          legal_name: string;
          tenant_status: string;
          support_tier: string | null;
          contact_ref: string | null;
          contract_ref: string | null;
          approver_ref: string | null;
          deployment_constraint: string | null;
        }>
      >`
        SELECT
          i.id::text AS id,
          i.tenant_id::text AS tenant_id,
          i.site_id::text AS site_id,
          i.installation_epoch,
          i.status,
          i.host_binding_sha256,
          i.product_key,
          s.site_code,
          COALESCE(NULLIF(s.display_name, ''), s.site_code) AS site_name,
          COALESCE(NULLIF(s.city, ''), 'On-premises') AS site_city,
          COALESCE(NULLIF(s.region, ''), 'Unassigned') AS site_region,
          s.status AS site_status,
          s.timezone AS site_timezone,
          s.connectivity AS site_connectivity,
          s.maintenance AS site_maintenance,
          t.legal_name,
          t.status AS tenant_status,
          t.support_tier,
          t.contact_ref,
          t.contract_ref,
          t.approver_ref,
          t.deployment_constraint
        FROM zop.installation i
        JOIN zop.site s ON s.id = i.site_id AND s.tenant_id = i.tenant_id
        JOIN zop.tenant t ON t.id = i.tenant_id
        WHERE i.id = ${installationId}::uuid
        LIMIT 1
      `,
    );

    const row = rows[0];
    if (!row || !this.sessions.hasSitePermission(ctx, row.tenant_id, row.site_id, 'installations:read')) {
      throw new HttpApiError(404, 'NOT_FOUND', 'Installation not found.');
    }

    const productKey = row.product_key ?? 'unassigned';
    const productName =
      productKey === 'zypodiagnostic-one'
        ? 'ZypoDiagnostic One'
        : productKey === 'zyposono-one'
          ? 'ZypoSono One'
          : productKey === 'unassigned'
            ? 'Unassigned product'
            : productKey;

    return {
      installation: {
        id: row.id,
        siteId: row.site_id,
        siteName: row.site_name,
        customerId: row.tenant_id,
        installationEpoch: row.installation_epoch,
        registrationStatus: row.status === 'REGISTERED' ? 'REGISTERED' : 'RETIRED',
        productKey,
        productName,
        version: null,
        agentStatus: 'UNENROLLED',
        currentHealth: 'UNKNOWN',
        lastKnownHealth: null,
        freshness: 'UNKNOWN',
        lastVerifiedAt: null,
        connectivity: 'UNVERIFIED',
        hostBindingSha256: row.host_binding_sha256,
        components: [],
        entitlement: {
          productKey,
          state: 'UNKNOWN',
          policyEpoch: 0,
          expiresAt: null,
          daysRemaining: null,
          postGraceMode: 'WARN_ONLY',
        },
      },
      site: {
        id: row.site_id,
        siteCode: row.site_code,
        name: row.site_name,
        customerId: row.tenant_id,
        customerName: row.legal_name,
        city: row.site_city,
        region: row.site_region,
        status: row.site_status === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
        timezone: row.site_timezone ?? 'Asia/Kolkata',
        deploymentProfile: 'SINGLE_SITE_LAN',
        dataLocation: 'CUSTOMER_SITE',
        connectivityProfile: row.site_connectivity === 'INTERMITTENT' ? 'INTERMITTENT' : 'LAN',
        maintenanceWindow: row.site_maintenance ?? 'SUN-0200-0400-IST',
        installationCount: 1,
        onlineCount: 0,
        aggregateHealth: 'UNKNOWN',
        healthFreshness: 'UNKNOWN',
      },
      customer: {
        id: row.tenant_id,
        legalName: row.legal_name,
        canonicalLifecycle: row.tenant_status,
        lifecycle:
          row.tenant_status === 'ACTIVE'
            ? 'Active'
            : row.tenant_status === 'EXITED'
              ? 'Exited'
              : 'Onboarding',
        region: row.site_region,
        supportTier: row.support_tier === 'Enterprise' ? 'Enterprise' : 'Standard',
        contactRef: row.contact_ref ?? '',
        contractRef: row.contract_ref ?? '',
        approverRef: row.approver_ref ?? '',
        deploymentConstraint: row.deployment_constraint ?? 'STANDARD-ONPREM',
        siteCount: 1,
      },
      history: [],
    };
  }
}

defineInjectable(InstallationsService, [DatabaseService, SessionService]);

export class InstallationsController {
  private readonly installations: InstallationsService;
  private readonly sessions: SessionService;

  constructor(installations: InstallationsService, sessions: SessionService) {
    this.installations = installations;
    this.sessions = sessions;
  }

  async list(req: Request) {
    return this.installations.list(await this.sessions.requireSession(req));
  }

  async register(req: Request) {
    return this.installations.register(await this.sessions.requireSession(req), req.body);
  }

  async getById(req: Request) {
    return this.installations.getById(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)));
  }
}

Controller('api/v1/installations')(InstallationsController);
defineInjectable(InstallationsController, [InstallationsService, SessionService]);
defineRoute(InstallationsController.prototype, 'list', 'GET');
defineRoute(InstallationsController.prototype, 'register', 'POST', '', 201);
defineRoute(InstallationsController.prototype, 'getById', 'GET', ':id');

export class InstallationsModule {}
Module({
  imports: [AuthModule],
  controllers: [InstallationsController],
  providers: [InstallationsService],
  exports: [InstallationsService],
})(InstallationsModule);
