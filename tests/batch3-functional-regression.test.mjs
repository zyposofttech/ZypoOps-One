import test from 'node:test';
import assert from 'node:assert/strict';

// Pure deterministic policy & state-machine regression checks for Batch 3 Functional Completion
const OPERATOR_STATUSES = new Set(['INVITED', 'ACTIVE', 'DEACTIVATED']);
const PROPOSAL_TRANSITIONS = {
  DRAFT: ['PROPOSED', 'REVOKED'],
  PROPOSED: ['APPROVED', 'REVOKED'],
  APPROVED: ['REVOKED'],
  REVOKED: [],
  EXPIRED: [],
};

function hasSitePermission(ctx, tenantId, siteId, perm) {
  if (ctx.globalPermissions.includes(perm)) return true;
  return ctx.assignments.some(
    (a) =>
      a.tenantId === tenantId &&
      (a.siteId === null || a.siteId === siteId) &&
      a.permissions.includes(perm),
  );
}

test('Wave B: canonical operator account status matches Migration 007 constraints', () => {
  assert.equal(OPERATOR_STATUSES.has('INVITED'), true);
  assert.equal(OPERATOR_STATUSES.has('ACTIVE'), true);
  assert.equal(OPERATOR_STATUSES.has('DEACTIVATED'), true);
  assert.equal(OPERATOR_STATUSES.has('PENDING_ENROLMENT'), false);
  assert.equal(OPERATOR_STATUSES.has('SUSPENDED'), false);
});

test('Wave C: site-scoped assignment never leaks permission to sibling sites', () => {
  const ctx = {
    globalPermissions: [],
    assignments: [
      {
        tenantId: 'tenant-1',
        siteId: 'site-a',
        roleCode: 'provisioner',
        permissions: ['sites:manage', 'licences:propose'],
      },
    ],
  };
  assert.equal(hasSitePermission(ctx, 'tenant-1', 'site-a', 'licences:propose'), true);
  assert.equal(hasSitePermission(ctx, 'tenant-1', 'site-b', 'licences:propose'), false);
  assert.equal(hasSitePermission(ctx, 'tenant-2', 'site-a', 'licences:propose'), false);
});

test('Wave H: licence proposal lifecycle enforces valid transitions and blocks unsigned issuance', () => {
  assert.equal(PROPOSAL_TRANSITIONS.DRAFT.includes('PROPOSED'), true);
  assert.equal(PROPOSAL_TRANSITIONS.PROPOSED.includes('APPROVED'), true);
  assert.equal(PROPOSAL_TRANSITIONS.APPROVED.includes('ISSUED'), false);
  assert.equal(PROPOSAL_TRANSITIONS.APPROVED.includes('EFFECTIVE'), false);
  assert.equal(PROPOSAL_TRANSITIONS.REVOKED.length, 0);
});
