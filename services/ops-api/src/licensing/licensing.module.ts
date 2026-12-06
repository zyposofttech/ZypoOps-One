import { randomUUID } from 'node:crypto';
import { Controller, Module } from '@nestjs/common';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionService, type VerifiedOperatorContext } from '../auth/session.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { HttpApiError } from '../common/errors-and-logger.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

export class LicensingService {
  private readonly db: DatabaseService;
  private readonly sessions: SessionService;

  constructor(db: DatabaseService, sessions: SessionService) {
    this.db = db;
    this.sessions = sessions;
  }

  async list(ctx: VerifiedOperatorContext) {
    this.sessions.requirePermission(ctx, 'licences:read');
    const visibleTenants = this.sessions.visibleTenantIds(ctx);
    const results: Array<Record<string, unknown>> = [];

    for (const tid of visibleTenants) {
      const rows = await this.db.runScoped(tid, null, (tx) =>
        tx.$queryRaw<
          Array<{
            id: string;
            tenant_id: string;
            legal_name: string;
            site_id: string;
            site_name: string;
            product_key: string;
            product_name: string | null;
            edition_snapshot: unknown;
            module_keys: unknown;
            valid_from: Date | null;
            valid_until: Date;
            status: string;
            continuity_policy: string;
          }>
        >`
          SELECT lp.id::text AS id, lp.tenant_id::text AS tenant_id, t.legal_name,
                 lp.site_id::text AS site_id,
                 COALESCE(NULLIF(s.display_name, ''), s.site_code) AS site_name,
                 lp.product_key, p.name AS product_name,
                 lp.edition_snapshot, lp.module_keys,
                 lp.valid_from, lp.valid_until, lp.status, lp.continuity_policy
          FROM zop.licence_proposal lp
          JOIN zop.tenant t ON t.id = lp.tenant_id
          JOIN zop.site s ON s.id = lp.site_id
          LEFT JOIN zop.product_catalogue p ON p.id = lp.product_id
          ORDER BY lp.created_at DESC
          LIMIT 50
        `,
      );
      for (const r of rows) {
        if (!this.sessions.hasSitePermission(ctx, r.tenant_id, r.site_id, 'licences:read')) continue;
        const snap = (r.edition_snapshot ?? {}) as { name?: string; editionCode?: string; versionNo?: number };
        results.push({
          id: r.id,
          recordType: 'PROPOSAL',
          customerId: r.tenant_id,
          customerName: r.legal_name,
          siteId: r.site_id,
          siteName: r.site_name,
          productKey: r.product_key,
          productName: r.product_name ?? r.product_key,
          editionLabel: snap.name
            ? `${snap.name} (${snap.editionCode ?? 'v' + (snap.versionNo ?? 1)})`
            : 'Unassigned edition',
          moduleKeys: Array.isArray(r.module_keys) ? r.module_keys : [],
          validFrom: r.valid_from ? r.valid_from.toISOString() : null,
          validUntil: r.valid_until.toISOString(),
          status: r.status,
          continuityPolicy: r.continuity_policy,
          isSignedEffective: false,
        });
      }
    }
    return results;
  }

  async create(
    ctx: VerifiedOperatorContext,
    body: {
      customerId: string;
      siteId: string;
      productId: string;
      editionId?: string | null;
      validFrom?: string;
      validUntil: string;
      status?: 'DRAFT' | 'PROPOSED';
      notes?: string;
    },
  ) {
    this.sessions.requirePermission(ctx, 'licences:propose');
    if (!this.sessions.hasSitePermission(ctx, body.customerId, body.siteId, 'licences:propose')) {
      throw new HttpApiError(403, 'FORBIDDEN', 'Operator is not authorised to propose licences for this site.');
    }
    const status = body.status === 'DRAFT' ? 'DRAFT' : 'PROPOSED';
    const [prod] = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<Array<{ product_key: string }>>`
        SELECT product_key FROM zop.product_catalogue WHERE id = ${body.productId}::uuid LIMIT 1
      `,
    );
    if (!prod) throw new HttpApiError(404, 'NOT_FOUND', 'Product not found.');

    const id = randomUUID();
    const validFrom = body.validFrom ? new Date(body.validFrom) : new Date();
    const validUntil = new Date(body.validUntil);

    let editionSnapshot: Record<string, unknown> = {};
    let moduleKeys: string[] = [];
    if (body.editionId) {
      const [ed] = await this.db.runAsRuntime((tx) =>
        tx.$queryRaw<Array<{ id: string; edition_code: string; name: string; version_no: number }>>`
          SELECT id::text AS id, edition_code, name, version_no
          FROM zop.product_edition
          WHERE id = ${body.editionId}::uuid AND product_id = ${body.productId}::uuid
          LIMIT 1
        `,
      );
      if (ed) {
        editionSnapshot = { id: ed.id, editionCode: ed.edition_code, name: ed.name, versionNo: ed.version_no };
        const mods = await this.db.runAsRuntime((tx) =>
          tx.$queryRaw<Array<{ module_key: string }>>`
            SELECT m.module_key
            FROM zop.edition_module em
            JOIN zop.product_module m ON m.id = em.module_id
            WHERE em.edition_id = ${ed.id}::uuid
          `,
        );
        moduleKeys = mods.map((m) => m.module_key);
      }
    }

    await this.db.runScoped(body.customerId, body.siteId, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.licence_proposal
          (id, tenant_id, site_id, product_id, edition_id, edition_snapshot, module_keys, product_key, valid_from, valid_until, status, continuity_policy, notes, created_by)
        VALUES
          (${id}::uuid, ${body.customerId}::uuid, ${body.siteId}::uuid, ${body.productId}::uuid,
           ${body.editionId ?? null}::uuid, ${JSON.stringify(editionSnapshot)}::jsonb, ${JSON.stringify(moduleKeys)}::jsonb, ${prod.product_key}, ${validFrom}, ${validUntil},
           ${status}, 'WARN_ONLY', ${body.notes?.trim() ?? ''}, ${ctx.subject})
      `;
    });

    return { id, status, continuityPolicy: 'WARN_ONLY', isSignedEffective: false };
  }

  async getById(ctx: VerifiedOperatorContext, licenceId: string) {
    this.sessions.requirePermission(ctx, 'licences:read');
    const all = await this.list(ctx);
    const match = all.find((x) => x.id === licenceId);
    if (!match) throw new HttpApiError(404, 'NOT_FOUND', 'Licence record not found.');
    return { licence: match };
  }

  async transitionStatus(
    ctx: VerifiedOperatorContext,
    licenceId: string,
    body: { status: string; reason?: string },
  ) {
    this.sessions.requirePermission(ctx, 'licences:propose');
    if (['ISSUED', 'EFFECTIVE', 'SIGNED', 'ACTIVE'].includes(body.status)) {
      throw new HttpApiError(
        403,
        'SIGNING_APPROVAL_REQUIRED',
        'Cryptographic MC-08 licence signing requires OD08 signing authority approval.',
      );
    }

    const allowed = new Set(['PROPOSED', 'APPROVED', 'REVOKED']);
    if (!allowed.has(body.status)) {
      throw new HttpApiError(400, 'INVALID_STATUS', `Unsupported proposal transition: ${body.status}`);
    }

    const existing = await this.getById(ctx, licenceId);
    const lic = existing.licence as { customerId: string; siteId: string };

    await this.db.runScoped(lic.customerId, lic.siteId, async (tx) => {
      if (body.status === 'APPROVED') {
        const [row] = await tx.$queryRaw<Array<{ created_by: string }>>`
          SELECT created_by FROM zop.licence_proposal WHERE id = ${licenceId}::uuid LIMIT 1
        `;
        if (row && row.created_by === ctx.subject) {
          throw new HttpApiError(
            403,
            'MAKER_CHECKER_REQUIRED',
            'Proposal creator cannot self-approve (maker-checker separation enforced).',
          );
        }
        await tx.$executeRaw`
          UPDATE zop.licence_proposal
          SET status = ${body.status}, approved_by = ${ctx.subject}, approved_at = now(), updated_at = now()
          WHERE id = ${licenceId}::uuid
        `;
      } else {
        await tx.$executeRaw`
          UPDATE zop.licence_proposal
          SET status = ${body.status}, rejected_reason = ${body.reason ?? null}, updated_at = now()
          WHERE id = ${licenceId}::uuid
        `;
      }
    });

    return this.getById(ctx, licenceId);
  }
}

defineInjectable(LicensingService, [DatabaseService, SessionService]);

export class LicensingController {
  private readonly licensing: LicensingService;
  private readonly sessions: SessionService;

  constructor(licensing: LicensingService, sessions: SessionService) {
    this.licensing = licensing;
    this.sessions = sessions;
  }

  async list(req: Request) { return this.licensing.list(await this.sessions.requireSession(req)); }
  async create(req: Request) { return this.licensing.create(await this.sessions.requireSession(req), req.body); }
  async getById(req: Request) { return this.licensing.getById(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id))); }
  async transitionStatus(req: Request) { return this.licensing.transitionStatus(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)), req.body); }
}

Controller('api/v1/licences')(LicensingController);
defineInjectable(LicensingController, [LicensingService, SessionService]);
defineRoute(LicensingController.prototype, 'list', 'GET');
defineRoute(LicensingController.prototype, 'create', 'POST', '', 201);
defineRoute(LicensingController.prototype, 'transitionStatus', 'PATCH', ':id/status');
defineRoute(LicensingController.prototype, 'getById', 'GET', ':id');

export class LicensingModule {}
Module({
  imports: [AuthModule],
  controllers: [LicensingController],
  providers: [LicensingService],
})(LicensingModule);
