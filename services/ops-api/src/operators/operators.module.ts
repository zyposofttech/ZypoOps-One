import { randomUUID } from 'node:crypto';
import { Controller, Module } from '@nestjs/common';
import type { Request } from 'express';
import { AuthModule } from '../auth/auth.module.ts';
import { OidcService } from '../auth/oidc.service.ts';
import {
  SessionService,
  type OperatorRoleCode,
  type VerifiedOperatorContext,
} from '../auth/session.service.ts';
import { DatabaseService } from '../common/database.service.ts';
import { HttpApiError } from '../common/errors-and-logger.ts';
import { defineInjectable, defineRoute } from '../common/nest-helpers.ts';

const KC_URL = (process.env.KEYCLOAK_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const KC_REALM = process.env.KEYCLOAK_REALM || 'zypoops-dev';
const KC_ADMIN_USER = process.env.KC_ADMIN_USER || 'kc-admin';
const KC_ADMIN_PASSWORD = process.env.KC_ADMIN_PASSWORD || '';
const OIDC_ISSUER = (
  process.env.OIDC_ISSUER || `${KC_URL}/realms/${KC_REALM}`
).replace(/\/+$/, '');

export class KeycloakAdminService {
  private async getToken(): Promise<string | null> {
    if (!KC_ADMIN_PASSWORD) return null;
    try {
      const res = await fetch(
        `${KC_URL}/realms/master/protocol/openid-connect/token`,
        {
          method: 'POST',
          signal: AbortSignal.timeout(5000),
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'password',
            client_id: 'admin-cli',
            username: KC_ADMIN_USER,
            password: KC_ADMIN_PASSWORD,
          }),
        },
      );
      if (!res.ok) return null;
      const body = (await res.json()) as { access_token?: string };
      return body.access_token ?? null;
    } catch {
      return null;
    }
  }

  async inviteOperator(input: {
    email: string;
    displayName: string;
    username: string;
  }): Promise<{ subject: string | null; status: 'SENT' | 'FAILED'; error: string | null }> {
    const token = await this.getToken();
    if (!token) {
      return { subject: null, status: 'FAILED', error: 'Keycloak admin credentials unavailable.' };
    }
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    try {
      const lookup = await fetch(
        `${KC_URL}/admin/realms/${KC_REALM}/users?email=${encodeURIComponent(input.email)}&exact=true`,
        { headers, signal: AbortSignal.timeout(5000) },
      );
      const existing = lookup.ok ? ((await lookup.json()) as Array<{ id: string }>) : [];
      let userId: string | undefined = existing[0]?.id;

      if (!userId) {
        const [firstName, ...rest] = input.displayName.trim().split(/\s+/);
        const createRes = await fetch(`${KC_URL}/admin/realms/${KC_REALM}/users`, {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify({
            username: input.username,
            email: input.email,
            firstName: firstName || input.displayName,
            lastName: rest.join(' ') || 'Operator',
            enabled: true,
            emailVerified: false,
            requiredActions: ['UPDATE_PASSWORD', 'webauthn-register'],
          }),
        });
        if (!createRes.ok) {
          return { subject: null, status: 'FAILED', error: `Keycloak user creation failed (HTTP ${createRes.status}).` };
        }
        const loc = createRes.headers.get('location') || '';
        userId = loc.split('/').pop() || undefined;
      }

      if (!userId) {
        return { subject: null, status: 'FAILED', error: 'Keycloak user ID could not be resolved.' };
      }

      const emailRes = await fetch(
        `${KC_URL}/admin/realms/${KC_REALM}/users/${userId}/execute-actions-email`,
        {
          method: 'PUT',
          headers,
          signal: AbortSignal.timeout(5000),
          body: JSON.stringify(['UPDATE_PASSWORD', 'webauthn-register']),
        },
      );
      if (!emailRes.ok) {
        return { subject: userId, status: 'FAILED', error: `Activation email failed (HTTP ${emailRes.status}).` };
      }
      return { subject: userId, status: 'SENT', error: null };
    } catch (err) {
      return {
        subject: null,
        status: 'FAILED',
        error: err instanceof Error ? err.message : 'Keycloak request failed.',
      };
    }
  }

  async setUserEnabled(subject: string, enabled: boolean): Promise<void> {
    const token = await this.getToken();
    if (!token) return;
    await fetch(`${KC_URL}/admin/realms/${KC_REALM}/users/${encodeURIComponent(subject)}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({ enabled }),
    }).catch(() => undefined);
  }
}

defineInjectable(KeycloakAdminService);

export class OperatorsService {
  private readonly db: DatabaseService;
  private readonly sessions: SessionService;
  private readonly kc: KeycloakAdminService;
  private readonly oidc: OidcService;

  constructor(
    db: DatabaseService,
    sessions: SessionService,
    kc: KeycloakAdminService,
    oidc: OidcService,
  ) {
    this.db = db;
    this.sessions = sessions;
    this.kc = kc;
    this.oidc = oidc;
  }

  private async logAdminEvent(
    actorSubject: string,
    actorEmail: string,
    targetType: string,
    eventType: string,
    targetId: string,
    summary: string,
  ): Promise<void> {
    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.operator_admin_event (id, event_type, actor_subject, actor_email, target_type, target_id, summary)
        VALUES (${randomUUID()}::uuid, ${eventType}, ${actorSubject}, ${actorEmail}, ${targetType}, ${targetId}, ${summary})
      `;
    });
  }

  async list(ctx: VerifiedOperatorContext) {
    this.sessions.requireGlobalPermission(ctx, 'operators:read');
    const rows = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          issuer: string;
          subject: string;
          email: string;
          display_name: string;
          status: string;
          mfa_method: string;
          global_role: string | null;
          invitation_status: string;
          created_at: Date;
          active_sessions: bigint;
        }>
      >`
        SELECT
          a.id::text AS id, a.issuer, a.subject, a.email, a.display_name, a.status,
          a.mfa_method, a.global_role, a.invitation_status, a.created_at,
          COUNT(s.id) FILTER (WHERE s.revoked_at IS NULL AND s.expires_at > now() AND s.idle_expires_at > now()) AS active_sessions
        FROM zop.operator_account a
        LEFT JOIN zop.operator_session s ON s.operator_id = a.id
        GROUP BY a.id
        ORDER BY a.created_at DESC
        LIMIT 100
      `,
    );

    const items = rows.map((r) => ({
      id: r.id,
      displayName: r.display_name,
      email: r.email,
      idpSubject: r.subject,
      status: r.status,
      mfaMethod: r.mfa_method,
      invitationStatus: r.invitation_status,
      roles: r.global_role ? [r.global_role] : [],
      sessionStatus: Number(r.active_sessions) > 0 ? 'Active' : 'No active session',
      assignments: [],
    }));
    return { items, total: items.length, page: 0, pageSize: 100, pageCount: 1, nextCursor: null, source: 'api' };
  }

  async getById(ctx: VerifiedOperatorContext, operatorId: string) {
    this.sessions.requireGlobalPermission(ctx, 'operators:read');
    return this.db.runAsRuntime(async (tx) => {
      const [row] = await tx.$queryRaw<
        Array<{
          id: string;
          subject: string;
          email: string;
          display_name: string;
          status: string;
          mfa_method: string;
          global_role: string | null;
          invitation_status: string;
          invitation_error: string | null;
        }>
      >`
        SELECT id::text AS id, subject, email, display_name, status, mfa_method, global_role,
               invitation_status, invitation_error
        FROM zop.operator_account
        WHERE id = ${operatorId}::uuid
        LIMIT 1
      `;
      if (!row) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

      const assignments = await tx.$queryRaw<
        Array<{
          id: string;
          tenant_id: string;
          role_code: string;
          scope_site_id: string | null;
          valid_until: Date | null;
          legal_name: string;
          site_name: string | null;
        }>
      >`
        SELECT r.id::text AS id, r.tenant_id::text AS tenant_id, r.role_code,
               r.scope_site_id::text AS scope_site_id, r.valid_until,
               t.legal_name, COALESCE(NULLIF(s.display_name, ''), s.site_code) AS site_name
        FROM zop.operator_role r
        JOIN zop.tenant t ON t.id = r.tenant_id
        LEFT JOIN zop.site s ON s.id = r.scope_site_id
        WHERE r.operator_subject = ${row.subject}
        ORDER BY t.legal_name ASC
      `;

      const events = await tx.$queryRaw<
        Array<{ id: string; event_type: string; summary: string; actor_subject: string; created_at: Date }>
      >`
        SELECT id::text AS id, event_type, summary, actor_subject, created_at
        FROM zop.operator_admin_event
        WHERE target_id = ${operatorId}
        ORDER BY created_at DESC
        LIMIT 20
      `;

      return {
        operator: {
          id: row.id,
          displayName: row.display_name,
          email: row.email,
          idpSubject: row.subject,
          status: row.status,
          mfaMethod: row.mfa_method,
          invitationStatus: row.invitation_status,
          invitationError: row.invitation_error,
          roles: [...new Set([...(row.global_role ? [row.global_role] : []), ...assignments.map((a) => a.role_code)])],
          sessionStatus: row.status === 'ACTIVE' ? 'Managed by Keycloak' : 'Inactive',
          assignments: assignments.map((a) => ({
            id: a.id,
            role: a.role_code,
            tenantId: a.tenant_id,
            tenantName: a.legal_name,
            siteId: a.scope_site_id,
            siteName: a.site_name,
            validUntil: a.valid_until ? a.valid_until.toISOString() : null,
          })),
        },
        activity: events.map((e) => ({
          id: e.id,
          eventCode: e.event_type,
          title: e.summary,
          detail: e.actor_subject,
          siteId: '',
          siteName: 'Operations IAM',
          status: row.status,
          occurredAt: e.created_at.toISOString(),
          timeIst: e.created_at.toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'Asia/Kolkata',
          }),
        })),
      };
    });
  }

  async create(
    ctx: VerifiedOperatorContext,
    body: {
      displayName: string;
      email: string;
      username?: string;
      globalRole?: OperatorRoleCode | null;
      tenantId?: string;
      roleCode?: OperatorRoleCode;
    },
  ) {
    this.sessions.requireGlobalPermission(ctx, 'operators:manage');
    const email = body.email?.trim().toLowerCase();
    const displayName = body.displayName?.trim();
    if (!email || !displayName) {
      throw new HttpApiError(400, 'INVALID_INPUT', 'displayName and email are required.');
    }
    const username = body.username?.trim() || email.split('@')[0];
    const invite = await this.kc.inviteOperator({ email, displayName, username });
    const operatorId = randomUUID();
    const subject = invite.subject ?? `pending:${operatorId}`;

    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.operator_account
          (id, issuer, subject, email, display_name, status, mfa_method, global_role, username, invitation_status, invitation_error)
        VALUES
          (${operatorId}::uuid, ${OIDC_ISSUER}, ${subject}, ${email}, ${displayName}, 'INVITED',
           'PENDING_ENROLMENT', ${body.globalRole ?? null}, ${username}, ${invite.status}, ${invite.error})
      `;
    });
    if (body.tenantId && body.roleCode) {
      await this.db.runScoped(body.tenantId, null, async (tx) => {
        await tx.$executeRaw`
          INSERT INTO zop.operator_role (id, tenant_id, operator_subject, role_code, scope_site_id)
          VALUES (${randomUUID()}::uuid, ${body.tenantId}::uuid, ${subject}, ${body.roleCode}, NULL)
        `;
      });
    }

    await this.logAdminEvent(
      ctx.subject,
      ctx.email,
      'operator',
      invite.status === 'SENT' ? 'OPERATOR_INVITED' : 'OPERATOR_INVITE_FAILED',
      operatorId,
      `Provisioned operator ${displayName} (${email}); Keycloak invite: ${invite.status}.`,
    );

    return (await this.getById(ctx, operatorId)).operator;
  }

  async retryInvite(ctx: VerifiedOperatorContext, operatorId: string) {
    this.sessions.requireGlobalPermission(ctx, 'operators:manage');
    const [op] = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<Array<{ id: string; email: string; display_name: string; username: string | null }>>`
        SELECT id::text AS id, email, display_name, username
        FROM zop.operator_account
        WHERE id = ${operatorId}::uuid
        LIMIT 1
      `,
    );
    if (!op) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

    const invite = await this.kc.inviteOperator({
      email: op.email,
      displayName: op.display_name,
      username: op.username || op.email.split('@')[0],
    });

    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        UPDATE zop.operator_account
        SET invitation_status = ${invite.status},
            invitation_error = ${invite.error},
            subject = COALESCE(${invite.subject}, subject)
        WHERE id = ${operatorId}::uuid
      `;
    });

    await this.logAdminEvent(
      ctx.subject,
      ctx.email,
      'operator',
      invite.status === 'SENT' ? 'OPERATOR_INVITE_RETRIED' : 'OPERATOR_INVITE_FAILED',
      operatorId,
      `Retried Keycloak invitation for ${op.display_name}: ${invite.status}.`,
    );

    return (await this.getById(ctx, operatorId)).operator;
  }

  async updateStatus(
    ctx: VerifiedOperatorContext,
    operatorId: string,
    nextStatus: 'ACTIVE' | 'DEACTIVATED',
  ) {
    this.sessions.requireGlobalPermission(ctx, 'operators:manage');
    const [existing] = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<Array<{ id: string; issuer: string; subject: string; display_name: string }>>`
        SELECT id::text AS id, issuer, subject, display_name
        FROM zop.operator_account
        WHERE id = ${operatorId}::uuid
        LIMIT 1
      `,
    );
    if (!existing) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');

    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`
        UPDATE zop.operator_account SET status = ${nextStatus} WHERE id = ${operatorId}::uuid
      `;
    });
    if (nextStatus === 'DEACTIVATED') {
      await this.sessions.revokeAllForSubject(existing.issuer, existing.subject, 'OPERATOR_DEACTIVATED');
      await this.kc.setUserEnabled(existing.subject, false);
    } else {
      await this.kc.setUserEnabled(existing.subject, true);
    }

    await this.logAdminEvent(
      ctx.subject,
      ctx.email,
      'operator',
      'OPERATOR_STATUS_UPDATED',
      operatorId,
      `Updated operator ${existing.display_name} status to ${nextStatus}.`,
    );
    return (await this.getById(ctx, operatorId)).operator;
  }

  async addAssignment(
    ctx: VerifiedOperatorContext,
    operatorId: string,
    body: { tenantId: string; roleCode: OperatorRoleCode; siteId?: string | null },
  ) {
    this.sessions.requireGlobalPermission(ctx, 'operators:manage');
    const [op] = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<Array<{ subject: string; display_name: string }>>`
        SELECT subject, display_name FROM zop.operator_account WHERE id = ${operatorId}::uuid LIMIT 1
      `,
    );
    if (!op) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');
    const assignmentId = randomUUID();
    await this.db.runScoped(body.tenantId, body.siteId ?? null, async (tx) => {
      await tx.$executeRaw`
        INSERT INTO zop.operator_role (id, tenant_id, operator_subject, role_code, scope_site_id)
        VALUES (${assignmentId}::uuid, ${body.tenantId}::uuid, ${op.subject}, ${body.roleCode}, ${body.siteId ?? null}::uuid)
      `;
    });
    await this.logAdminEvent(
      ctx.subject,
      ctx.email,
      'operator',
      'OPERATOR_SCOPE_ASSIGNED',
      operatorId,
      `Assigned ${body.roleCode} scope to ${op.display_name}.`,
    );
    return { id: assignmentId, operatorId, tenantId: body.tenantId, roleCode: body.roleCode, siteId: body.siteId ?? null };
  }

  async removeAssignment(ctx: VerifiedOperatorContext, operatorId: string, assignmentId: string) {
    this.sessions.requireGlobalPermission(ctx, 'operators:manage');
    await this.db.runAsRuntime(async (tx) => {
      await tx.$executeRaw`DELETE FROM zop.operator_role WHERE id = ${assignmentId}::uuid`;
    });
    await this.logAdminEvent(ctx.subject, ctx.email, 'operator', 'OPERATOR_SCOPE_REMOVED', operatorId, `Removed scope assignment ${assignmentId}.`);
    return { removed: true, id: assignmentId };
  }

  async revokeSessions(ctx: VerifiedOperatorContext, operatorId: string) {
    this.sessions.requireGlobalPermission(ctx, 'operators:manage');
    const [op] = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<Array<{ issuer: string; subject: string; display_name: string }>>`
        SELECT issuer, subject, display_name FROM zop.operator_account WHERE id = ${operatorId}::uuid LIMIT 1
      `,
    );
    if (!op) throw new HttpApiError(404, 'NOT_FOUND', 'Operator not found.');
    const count = await this.sessions.revokeAllForSubject(op.issuer, op.subject, 'ADMIN_REVOKE');
    await this.logAdminEvent(ctx.subject, ctx.email, 'operator', 'OPERATOR_SESSIONS_REVOKED', operatorId, `Revoked ${count} active session(s) for ${op.display_name}.`);
    return (await this.getById(ctx, operatorId)).operator;
  }

  async getMyProfile(ctx: VerifiedOperatorContext) {
    const sessions = await this.db.runAsRuntime((tx) =>
      tx.$queryRaw<Array<{ id: string; issued_at: Date; last_activity_at: Date; expires_at: Date }>>`
        SELECT id::text AS id, issued_at, last_activity_at, expires_at
        FROM zop.operator_session
        WHERE operator_id = ${ctx.operatorId}::uuid
          AND revoked_at IS NULL
          AND expires_at > now()
          AND idle_expires_at > now()
        ORDER BY last_activity_at DESC
      `,
    );
    return {
      operatorId: ctx.operatorId,
      subjectId: ctx.subject,
      issuer: ctx.issuer,
      displayName: ctx.displayName,
      email: ctx.email,
      roles: ctx.roles,
      permissions: ctx.permissions,
      authorizedTenants: ctx.authorizedTenants,
      authorizedSites: ctx.authorizedSites,
      keycloakAccountUrl: `${this.oidc.config.issuer}/account`,
      sessions: sessions.map((s) => ({
        id: s.id,
        isCurrent: s.id === ctx.sessionId,
        issuedAt: s.issued_at.toISOString(),
        lastActivityAt: s.last_activity_at.toISOString(),
        expiresAt: s.expires_at.toISOString(),
      })),
    };
  }

  async revokeMyOtherSessions(ctx: VerifiedOperatorContext) {
    const count = await this.db.runAsRuntime((tx) =>
      tx.$executeRaw`
        UPDATE zop.operator_session
        SET revoked_at = now(), revocation_reason = 'OPERATOR_REVOKE_OTHERS'
        WHERE operator_id = ${ctx.operatorId}::uuid
          AND id <> ${ctx.sessionId}::uuid
          AND revoked_at IS NULL
      `,
    );
    return { revokedCount: Number(count) };
  }
}

defineInjectable(OperatorsService, [DatabaseService, SessionService, KeycloakAdminService, OidcService]);

export class OperatorsController {
  private readonly ops: OperatorsService;
  private readonly sessions: SessionService;

  constructor(ops: OperatorsService, sessions: SessionService) {
    this.ops = ops;
    this.sessions = sessions;
  }

  async list(req: Request) { return this.ops.list(await this.sessions.requireSession(req)); }
  async create(req: Request) { return this.ops.create(await this.sessions.requireSession(req), req.body); }
  async getById(req: Request) { return this.ops.getById(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id))); }
  async updateStatus(req: Request) { return this.ops.updateStatus(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)), req.body.status); }
  async retryInvite(req: Request) { return this.ops.retryInvite(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id))); }
  async addAssignment(req: Request) { return this.ops.addAssignment(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)), req.body); }
  async removeAssignment(req: Request) { return this.ops.removeAssignment(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id)), decodeURIComponent(String(req.params.assignmentId))); }
  async revokeSessions(req: Request) { return this.ops.revokeSessions(await this.sessions.requireSession(req), decodeURIComponent(String(req.params.id))); }
}

Controller('api/v1/operators')(OperatorsController);
defineInjectable(OperatorsController, [OperatorsService, SessionService]);
defineRoute(OperatorsController.prototype, 'list', 'GET');
defineRoute(OperatorsController.prototype, 'create', 'POST', '', 201);
defineRoute(OperatorsController.prototype, 'updateStatus', 'PATCH', ':id/status');
defineRoute(OperatorsController.prototype, 'retryInvite', 'POST', ':id/retry-invite', 200);
defineRoute(OperatorsController.prototype, 'addAssignment', 'POST', ':id/assignments', 201);
defineRoute(OperatorsController.prototype, 'removeAssignment', 'DELETE', ':id/assignments/:assignmentId');
defineRoute(OperatorsController.prototype, 'revokeSessions', 'POST', ':id/revoke-sessions', 200);
defineRoute(OperatorsController.prototype, 'getById', 'GET', ':id');

export class ProfileController {
  private readonly ops: OperatorsService;
  private readonly sessions: SessionService;

  constructor(ops: OperatorsService, sessions: SessionService) {
    this.ops = ops;
    this.sessions = sessions;
  }

  async me(req: Request) { return this.ops.getMyProfile(await this.sessions.requireSession(req)); }
  async revokeOthers(req: Request) { return this.ops.revokeMyOtherSessions(await this.sessions.requireSession(req)); }
}

Controller('api/v1/profile')(ProfileController);
defineInjectable(ProfileController, [OperatorsService, SessionService]);
defineRoute(ProfileController.prototype, 'me', 'GET', 'me');
defineRoute(ProfileController.prototype, 'revokeOthers', 'POST', 'revoke-other-sessions', 200);

export class OperatorsModule {}
Module({
  imports: [AuthModule],
  controllers: [OperatorsController, ProfileController],
  providers: [KeycloakAdminService, OperatorsService],
})(OperatorsModule);
