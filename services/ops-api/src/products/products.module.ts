import { randomUUID } from 'node:crypto';
import { Controller, Module } from '@nestjs/common';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { SessionService, type VerifiedOperatorContext } from '../auth/session.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { HttpApiError } from '../common/errors-and-logger.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

export class ProductsService {
  private readonly db: DatabaseService;
  private readonly sessions: SessionService;

  constructor(db: DatabaseService, sessions: SessionService) {
    this.db = db;
    this.sessions = sessions;
  }

  async list(ctx: VerifiedOperatorContext) {
    this.sessions.requirePermission(ctx, 'products:read');
    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          product_key: string;
          product_code: string;
          name: string;
          description: string | null;
          category: string | null;
          supported_profiles: string[];
          lifecycle_status: string;
          edition_count: bigint;
        }>
      >`
        SELECT p.id::text AS id, p.product_key, p.product_code, p.name, p.description, p.category,
               p.supported_profiles, p.lifecycle_status, COUNT(e.id) AS edition_count
        FROM zop.product_catalogue p
        LEFT JOIN zop.product_edition e ON e.product_id = p.id
        GROUP BY p.id
        ORDER BY p.name ASC
      `,
    );
    return rows.map((r) => ({
      id: r.id,
      productKey: r.product_key,
      productCode: r.product_code,
      name: r.name,
      description: r.description ?? '',
      category: r.category ?? 'Operations Managed',
      supportedProfiles: r.supported_profiles ?? ['ON_PREMISE'],
      lifecycleStatus: r.lifecycle_status,
      editionCount: Number(r.edition_count),
      installationCount: 0,
      entitlementCount: 0,
    }));
  }

  async create(
    ctx: VerifiedOperatorContext,
    body: {
      name: string;
      productKey: string;
      productCode?: string;
      category?: string;
      description?: string;
      supportedProfiles?: string[];
    },
  ) {
    this.sessions.requirePermission(ctx, 'products:manage');
    const name = body.name?.trim();
    const productKey = body.productKey?.trim().toLowerCase();
    if (!name || !productKey) {
      throw new HttpApiError(400, 'INVALID_INPUT', 'name and productKey are required.');
    }
    const id = randomUUID();
    const productCode = (body.productCode?.trim() || productKey).toUpperCase();
    const profiles = body.supportedProfiles?.length ? body.supportedProfiles : ['ON_PREMISE'];

    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.product_catalogue
          (id, product_key, product_code, name, description, category, supported_profiles, lifecycle_status, created_by)
        VALUES
          (${id}::uuid, ${productKey}, ${productCode}, ${name}, ${body.description?.trim() ?? ''},
           ${body.category?.trim() ?? 'Operations Managed'}, ${JSON.stringify(profiles)}::jsonb, 'ACTIVE', ${ctx.email})
      `;
    });

    return {
      id,
      productKey,
      productCode,
      name,
      description: body.description?.trim() ?? '',
      category: body.category?.trim() ?? 'Operations Managed',
      supportedProfiles: profiles,
      lifecycleStatus: 'ACTIVE',
      editionCount: 0,
      installationCount: 0,
      entitlementCount: 0,
    };
  }

  async getById(ctx: VerifiedOperatorContext, productId: string) {
    this.sessions.requirePermission(ctx, 'products:read');
    return this.db.runAsRuntime(async (tx) => {
      const [p] = await tx.$queryRaw<
        Array<{
          id: string;
          product_key: string;
          product_code: string;
          name: string;
          description: string | null;
          category: string | null;
          supported_profiles: string[];
          lifecycle_status: string;
        }>
      >`
        SELECT id::text AS id, product_key, product_code, name, description, category,
               supported_profiles, lifecycle_status
        FROM zop.product_catalogue
        WHERE id = ${productId}::uuid
        LIMIT 1
      `;
      if (!p) throw new HttpApiError(404, 'NOT_FOUND', 'Product not found.');

      const editions = await tx.$queryRaw<
        Array<{ id: string; edition_code: string; name: string; lifecycle_status: string; version_no: number }>
      >`
        SELECT id::text AS id, edition_code, name, lifecycle_status, version_no
        FROM zop.product_edition
        WHERE product_id = ${productId}::uuid
        ORDER BY edition_code ASC, version_no DESC
      `;
      const modules = await tx.$queryRaw<
        Array<{ id: string; module_key: string; name: string; lifecycle_status: string }>
      >`
        SELECT id::text AS id, module_key, name, lifecycle_status
        FROM zop.product_module
        WHERE product_id = ${productId}::uuid
        ORDER BY module_key ASC
      `;
      const links = await tx.$queryRaw<Array<{ edition_id: string; module_id: string }>>`
        SELECT edition_id::text AS edition_id, module_id::text AS module_id
        FROM zop.edition_module
        WHERE edition_id IN (SELECT id FROM zop.product_edition WHERE product_id = ${productId}::uuid)
      `;
      const modMap = new Map(modules.map((m) => [m.id, { id: m.id, moduleKey: m.module_key, name: m.name }]));

      return {
        product: {
          id: p.id,
          productKey: p.product_key,
          productCode: p.product_code,
          name: p.name,
          description: p.description ?? '',
          category: p.category ?? 'Operations Managed',
          supportedProfiles: p.supported_profiles ?? ['ON_PREMISE'],
          lifecycleStatus: p.lifecycle_status,
          editionCount: editions.length,
          installationCount: 0,
          entitlementCount: 0,
        },
        editions: editions.map((e) => ({
          id: e.id,
          editionCode: e.edition_code,
          name: e.name,
          lifecycleStatus: e.lifecycle_status,
          versionNo: e.version_no,
          modules: links
            .filter((l) => l.edition_id === e.id)
            .map((l) => modMap.get(l.module_id))
            .filter(Boolean),
        })),
        modules: modules.map((m) => ({
          id: m.id,
          moduleKey: m.module_key,
          name: m.name,
          lifecycleStatus: m.lifecycle_status,
        })),
      };
    });
  }

  async update(
    ctx: VerifiedOperatorContext,
    productId: string,
    body: { name?: string; category?: string; description?: string; lifecycleStatus?: string },
  ) {
    this.sessions.requirePermission(ctx, 'products:manage');
    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        UPDATE zop.product_catalogue
        SET name = COALESCE(${body.name?.trim() || null}, name),
            category = COALESCE(${body.category?.trim() || null}, category),
            description = COALESCE(${body.description?.trim() ?? null}, description),
            lifecycle_status = COALESCE(${body.lifecycleStatus?.trim() || null}, lifecycle_status),
            updated_at = now()
        WHERE id = ${productId}::uuid
      `;
    });
    return this.getById(ctx, productId);
  }

  async createEdition(
    ctx: VerifiedOperatorContext,
    productId: string,
    body: { editionCode: string; name: string; moduleIds?: string[] },
  ) {
    this.sessions.requirePermission(ctx, 'products:manage');
    const code = body.editionCode?.trim().toUpperCase();
    const name = body.name?.trim();
    if (!code || !name) {
      throw new HttpApiError(400, 'INVALID_INPUT', 'editionCode and name are required.');
    }
    const id = randomUUID();
    await this.db.runAsRuntime(async (tx) => {
      const [maxRow] = await tx.$queryRaw<Array<{ max_ver: number | null }>>`
        SELECT MAX(version_no) AS max_ver
        FROM zop.product_edition
        WHERE product_id = ${productId}::uuid AND edition_code = ${code}
      `;
      const nextVer = (maxRow?.max_ver ?? 0) + 1;
      await tx.$executeRaw`
        INSERT INTO zop.product_edition (id, product_id, edition_code, name, version_no, lifecycle_status)
        VALUES (${id}::uuid, ${productId}::uuid, ${code}, ${name}, ${nextVer}, 'ACTIVE')
      `;
      for (const modId of body.moduleIds ?? []) {
        await tx.$executeRaw`
          INSERT INTO zop.edition_module (edition_id, module_id)
          VALUES (${id}::uuid, ${modId}::uuid)
          ON CONFLICT DO NOTHING
        `;
      }
    });
    return { id, productId, editionCode: code, name };
  }

  async createModule(
    ctx: VerifiedOperatorContext,
    productId: string,
    body: { moduleKey: string; name: string },
  ) {
    this.sessions.requirePermission(ctx, 'products:manage');
    const moduleKey = body.moduleKey?.trim().toLowerCase();
    const name = body.name?.trim();
    if (!moduleKey || !name) {
      throw new HttpApiError(400, 'INVALID_INPUT', 'moduleKey and name are required.');
    }
    const id = randomUUID();
    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.product_module (id, product_id, module_key, name, lifecycle_status)
        VALUES (${id}::uuid, ${productId}::uuid, ${moduleKey}, ${name}, 'ACTIVE')
      `;
    });
    return { id, productId, moduleKey, name, lifecycleStatus: 'ACTIVE' };
  }
}

defineInjectable(ProductsService, [DatabaseService, SessionService]);

export class ProductsController {
  private readonly products: ProductsService;
  private readonly sessions: SessionService;

  constructor(products: ProductsService, sessions: SessionService) {
    this.products = products;
    this.sessions = sessions;
  }

  async list(req: Request) { return this.products.list(await this.sessions.requireSession(req)); }
  async create(req: Request) { return this.products.create(await this.sessions.requireSession(req), req.body); }
  async getById(req: Request) { return this.products.getById(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id))); }
  async update(req: Request) { return this.products.update(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)), req.body); }
  async createEdition(req: Request) { return this.products.createEdition(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)), req.body); }
  async createModule(req: Request) { return this.products.createModule(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)), req.body); }
}

Controller('api/v1/products')(ProductsController);
defineInjectable(ProductsController, [ProductsService, SessionService]);
defineRoute(ProductsController.prototype, 'list', 'GET');
defineRoute(ProductsController.prototype, 'create', 'POST', '', 201);
defineRoute(ProductsController.prototype, 'createEdition', 'POST', ':id/editions', 201);
defineRoute(ProductsController.prototype, 'createModule', 'POST', ':id/modules', 201);
defineRoute(ProductsController.prototype, 'getById', 'GET', ':id');
defineRoute(ProductsController.prototype, 'update', 'PATCH', ':id');

export class ProductsModule {}
Module({
  imports: [AuthModule],
  controllers: [ProductsController],
  providers: [ProductsService],
})(ProductsModule);
