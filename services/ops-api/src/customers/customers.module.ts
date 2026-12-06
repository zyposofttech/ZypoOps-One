import { randomUUID } from 'node:crypto';
import { Controller, Module } from '@nestjs/common';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionService, type VerifiedOperatorContext } from '../auth/session.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { HttpApiError } from '../common/errors-and-logger.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

function lifecycleLabel(canonical: string): string {
  if (canonical === 'ACTIVE') return 'Active';
  if (canonical === 'EXITED') return 'Exited';
  return 'Onboarding';
}

export class CustomersService {
  private readonly db: DatabaseService;
  private readonly sessions: SessionService;

  constructor(db: DatabaseService, sessions: SessionService) {
    this.db = db;
    this.sessions = sessions;
  }

  private ensureAuthorizedTenant(ctx: VerifiedOperatorContext, tenantId: string): void {
    if (!ctx.authorizedTenants.includes(tenantId)) {
      throw new HttpApiError(404, 'NOT_FOUND', 'Record was not found in your authorised scope.');
    }
  }

  async list(ctx: VerifiedOperatorContext, query: Record<string, unknown>) {
    this.sessions.requirePermission(ctx, 'customers:read');
    const page = Math.max(0, Number(query.page ?? 0) || 0);
    const pageSize = Math.min(100, Math.max(1, Number(query.pageSize ?? 10) || 10));
    const search = String(query.search ?? '').trim().toLowerCase();
    const filter = String(query.filter ?? '').trim();

    if (ctx.authorizedTenants.length === 0) {
      return { items: [], total: 0, page: 0, pageSize, pageCount: 1, nextCursor: null, source: 'api' };
    }

    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          legal_name: string;
          status: string;
          contract_ref: string | null;
          support_tier: string | null;
          contact_ref: string | null;
          approver_ref: string | null;
          deployment_constraint: string | null;
          region: string | null;
          site_count: bigint;
        }>
      >`
        SELECT
          t.id::text AS id,
          t.legal_name,
          t.status,
          t.contract_ref,
          t.support_tier,
          t.contact_ref,
          t.approver_ref,
          t.deployment_constraint,
          COALESCE(MAX(c.region), MAX(s.region), 'Unassigned') AS region,
          COUNT(s.id) AS site_count
        FROM zop.tenant t
        LEFT JOIN zop.customer_legal_entity c ON c.tenant_id = t.id
        LEFT JOIN zop.site s ON s.tenant_id = t.id
        WHERE t.id = ANY(${ctx.authorizedTenants}::uuid[])
        GROUP BY t.id
        ORDER BY t.legal_name ASC
      `,
    );

    const mapped = rows
      .map((r) => ({
        id: r.id,
        legalName: r.legal_name,
        canonicalLifecycle: r.status,
        lifecycle: lifecycleLabel(r.status),
        region: r.region ?? 'Unassigned',
        supportTier: r.support_tier === 'Enterprise' ? 'Enterprise' : 'Standard',
        contactRef: r.contact_ref ?? '',
        contractRef: r.contract_ref ?? '',
        approverRef: r.approver_ref ?? '',
        deploymentConstraint: r.deployment_constraint ?? 'STANDARD-ONPREM',
        siteCount: Number(r.site_count),
      }))
      .filter((c) => {
        if (filter && c.lifecycle !== filter) return false;
        if (!search) return true;
        return `${c.legalName} ${c.id} ${c.contractRef}`.toLowerCase().includes(search);
      });

    const pageCount = Math.max(1, Math.ceil(mapped.length / pageSize));
    const safePage = Math.min(page, pageCount - 1);
    return {
      items: mapped.slice(safePage * pageSize, (safePage + 1) * pageSize),
      total: mapped.length,
      page: safePage,
      pageSize,
      pageCount,
      nextCursor: safePage + 1 < pageCount ? String(safePage + 1) : null,
      source: 'api',
    };
  }

  async getById(ctx: VerifiedOperatorContext, customerId: string) {
    this.sessions.requirePermission(ctx, 'customers:read');
    this.ensureAuthorizedTenant(ctx, customerId);

    return this.db.runScoped(customerId, null, async (tx) => {
      const [t] = await tx.$queryRaw<
        Array<{
          id: string;
          legal_name: string;
          status: string;
          contract_ref: string | null;
          support_tier: string | null;
          contact_ref: string | null;
          approver_ref: string | null;
          deployment_constraint: string | null;
          region: string | null;
        }>
      >`
        SELECT t.id::text AS id, t.legal_name, t.status, t.contract_ref, t.support_tier,
               t.contact_ref, t.approver_ref, t.deployment_constraint,
               COALESCE(MAX(c.region), 'Unassigned') AS region
        FROM zop.tenant t
        LEFT JOIN zop.customer_legal_entity c ON c.tenant_id = t.id
        WHERE t.id = ${customerId}::uuid
        GROUP BY t.id
        LIMIT 1
      `;
      if (!t) throw new HttpApiError(404, 'NOT_FOUND', 'Customer not found.');

      const siteRows = await tx.$queryRaw<
        Array<{
          id: string;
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
        SELECT s.id::text AS id, s.site_code, s.display_name, s.city, s.region, s.status,
               s.timezone, s.connectivity, s.maintenance, COUNT(i.id) AS install_count
        FROM zop.site s
        LEFT JOIN zop.installation i ON i.site_id = s.id AND i.tenant_id = s.tenant_id
        WHERE s.tenant_id = ${customerId}::uuid
        GROUP BY s.id
        ORDER BY s.site_code ASC
      `;

      return {
        customer: {
          id: t.id,
          legalName: t.legal_name,
          canonicalLifecycle: t.status,
          lifecycle:
            t.status === 'ACTIVE' ? 'Active' : t.status === 'EXITED' ? 'Exited' : 'Suspended',
          region: t.region ?? 'Unassigned',
          supportTier: t.support_tier === 'Enterprise' ? 'Enterprise' : 'Standard',
          contactRef: t.contact_ref ?? '',
          contractRef: t.contract_ref ?? '',
          approverRef: t.approver_ref ?? '',
          deploymentConstraint: t.deployment_constraint ?? 'STANDARD-ONPREM',
          siteCount: siteRows.length,
        },
        sites: siteRows.map((s) => ({
          id: s.id,
          siteCode: s.site_code,
          name: s.display_name || s.site_code,
          customerId: t.id,
          customerName: t.legal_name,
          city: s.city || 'On-premises',
          region: s.region || t.region || 'Unassigned',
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
        })),
        activity: [],
      };
    });
  }

  async update(
    ctx: VerifiedOperatorContext,
    customerId: string,
    body: {
      status: 'ACTIVE' | 'SUSPENDED_FOR_ONBOARDING' | 'EXITED';
      contractRef: string;
      supportTier: string;
      contactRef: string;
      approverRef: string;
      deploymentConstraint: string;
    },
  ) {
    this.sessions.requirePermission(ctx, 'customers:manage');
    this.ensureAuthorizedTenant(ctx, customerId);

    await this.db.runScoped(customerId, null, async (tx) => {
      const [prev] = await tx.$queryRaw<Array<{ status: string }>>`
        SELECT status FROM zop.tenant WHERE id = ${customerId}::uuid LIMIT 1
      `;
      if (!prev) throw new HttpApiError(404, 'NOT_FOUND', 'Customer not found.');
      if (prev.status === 'EXITED' && body.status !== 'EXITED') {
        throw new HttpApiError(
          409,
          'LIFECYCLE_APPROVAL_REQUIRED',
          'Reactivating an EXITED customer requires formal approval (LIFECYCLE_APPROVAL_REQUIRED).',
        );
      }

      await tx.$executeRaw`
        UPDATE zop.tenant
        SET status = ${body.status},
            contract_ref = ${body.contractRef},
            support_tier = ${body.supportTier},
            contact_ref = ${body.contactRef},
            approver_ref = ${body.approverRef},
            deployment_constraint = ${body.deploymentConstraint}
        WHERE id = ${customerId}::uuid
      `;
    });

    return (await this.getById(ctx, customerId)).customer;
  }

  async createWithInitialSite(
    ctx: VerifiedOperatorContext,
    body: {
      customer: {
        legalName: string;
        contactRef: string;
        contractRef: string;
        supportTier: string;
        approverRef: string;
        deploymentConstraint: string;
        region: string;
      };
      initialSite: {
        siteCode: string;
        siteName: string;
        city: string;
        timezone: string;
        deploymentProfile: string;
        connectivityProfile: string;
        maintenanceWindow: string;
      };
    },
  ) {
    this.sessions.requirePermission(ctx, 'customers:register');
    if (!body?.customer?.legalName?.trim() || !body?.initialSite?.siteCode?.trim()) {
      throw new HttpApiError(400, 'INVALID_INPUT', 'Customer legalName and initialSite siteCode are required.');
    }

    const tenantId = randomUUID();
    const siteId = randomUUID();
    const legalEntityId = randomUUID();
    const roleId = randomUUID();
    const siteCode = body.initialSite.siteCode.trim().toUpperCase();
    const siteName = (body.initialSite.siteName || siteCode).trim();
    const city = (body.initialSite.city || 'On-premises').trim();
    const region = (body.customer.region || 'Unassigned').trim();

    await this.db.runScoped(tenantId, siteId, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.tenant
          (id, legal_name, status, contract_ref, support_tier, contact_ref, approver_ref, deployment_constraint)
        VALUES
          (${tenantId}::uuid, ${body.customer.legalName.trim()}, 'ACTIVE',
           ${body.customer.contractRef.trim()}, ${body.customer.supportTier},
           ${body.customer.contactRef.trim()}, ${body.customer.approverRef.trim()},
           ${body.customer.deploymentConstraint.trim()})
      `;
      await tx.$executeRaw`
        INSERT INTO zop.customer_legal_entity (id, tenant_id, legal_name, contact_email, region, support_tier, contract_ref)
        VALUES (
          ${legalEntityId}::uuid, ${tenantId}::uuid, ${body.customer.legalName.trim()},
          ${body.customer.contactRef.trim()}, ${region}, ${body.customer.supportTier}, ${body.customer.contractRef.trim()}
        )
      `;
      await tx.$executeRaw`
        INSERT INTO zop.site
          (id, tenant_id, site_code, display_name, city, region, status, timezone, deployment_profile, data_location, connectivity, maintenance)
        VALUES
          (${siteId}::uuid, ${tenantId}::uuid, ${siteCode}, ${siteName}, ${city}, ${region},
           'ACTIVE', ${body.initialSite.timezone.trim()}, 'SINGLE_SITE_LAN',
           'CUSTOMER_SITE', ${body.initialSite.connectivityProfile}, ${body.initialSite.maintenanceWindow.trim()})
      `;
      await tx.$executeRaw`
        INSERT INTO zop.operator_role (id, tenant_id, operator_subject, role_code, scope_site_id)
        VALUES (${roleId}::uuid, ${tenantId}::uuid, ${ctx.subject}, 'provisioner', NULL)
      `;
    });

    return {
      mode: 'api',
      customer: {
        id: tenantId,
        legalName: body.customer.legalName.trim(),
        canonicalLifecycle: 'ACTIVE',
        lifecycle: 'Active',
        region,
        supportTier: body.customer.supportTier,
        contactRef: body.customer.contactRef.trim(),
        contractRef: body.customer.contractRef.trim(),
        approverRef: body.customer.approverRef.trim(),
        deploymentConstraint: body.customer.deploymentConstraint.trim(),
        siteCount: 1,
      },
      site: {
        id: siteId,
        siteCode,
        name: siteName,
        customerId: tenantId,
        customerName: body.customer.legalName.trim(),
        city,
        region,
        status: 'ACTIVE',
        timezone: body.initialSite.timezone.trim(),
        deploymentProfile: 'SINGLE_SITE_LAN',
        dataLocation: 'CUSTOMER_SITE',
        connectivityProfile: body.initialSite.connectivityProfile,
        maintenanceWindow: body.initialSite.maintenanceWindow.trim(),
        installationCount: 0,
        onlineCount: 0,
        aggregateHealth: 'UNKNOWN',
        healthFreshness: 'UNKNOWN',
      },
    };
  }
}

defineInjectable(CustomersService, [DatabaseService, SessionService]);

export class CustomersController {
  private readonly customers: CustomersService;
  private readonly sessions: SessionService;

  constructor(customers: CustomersService, sessions: SessionService) {
    this.customers = customers;
    this.sessions = sessions;
  }

  async list(req: Request) {
    const ctx = await this.sessions.requireSession(req);
    return this.customers.list(ctx, req.query as Record<string, unknown>);
  }

  async getById(req: Request) {
    const ctx = await this.sessions.requireSession(req);
    return this.customers.getById(ctx, decodeURIComponent(String(req.params.id)));
  }

  async update(req: Request) {
    const ctx = await this.sessions.requireSession(req);
    return this.customers.update(ctx, decodeURIComponent(String(req.params.id)), req.body);
  }

  async createWithSite(req: Request) {
    const ctx = await this.sessions.requireSession(req);
    return this.customers.createWithInitialSite(ctx, req.body);
  }
}

Controller('api/v1')(CustomersController);
defineInjectable(CustomersController, [CustomersService, SessionService]);
defineRoute(CustomersController.prototype, 'list', 'GET', 'customers');
defineRoute(CustomersController.prototype, 'getById', 'GET', 'customers/:id');
defineRoute(CustomersController.prototype, 'update', 'PATCH', 'customers/:id');
defineRoute(CustomersController.prototype, 'createWithSite', 'POST', 'provisioning/customers-with-site', 201);

export class CustomersModule {}
Module({
  imports: [AuthModule],
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})(CustomersModule);
