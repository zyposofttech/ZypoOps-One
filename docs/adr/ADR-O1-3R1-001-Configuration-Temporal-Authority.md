# ADR-O1-3R1-001 ? Configuration Proposal Persistence and Temporal Authority

**Current decision: APPROVED_FOR_TEST_ONLY_ENGINEERING, 4 December 2026.** The approval record follows the original proposal below.

## Original proposal, before owner approval

**Proposed on 4 December 2026. Owner approval outstanding at proposal time.** The accountable decision maker is the O1 architecture owner. A normative change to the shared MC-09 contract also requires the accountable shared-contract owners. No owner identity, signature or approval date is recorded here. Scope is synthetic O1 engineering.

## Decision requested

Permit a one-time grant to be consumed atomically with persistence of an immutable, non-executable configuration proposal when physical commit-time validity cannot later be established. This permission depends on explicit agreement that the signed operation authorizes staging an exact proposal. MC-09 currently names APPLY_SITE_CONFIG. Record the agreed interpretation or jointly approved contract revision before implementing it. Future application requires a separate current authority decision and applicable LOCAL-01 controls.

## Why the existing checks leave uncertainty

AUD-S3-P2-02 concerns an enrolled site authoriser whose validity can end before the signed grant expires. The existing service checks the shorter deadline after insertion and audit. Migration 005 repeats the check in a deferred trigger. PostgreSQL still has transaction completion work after the trigger. A delayed acknowledgement tells the caller the transaction committed, but does not reveal which side of the deadline its physical commit fell on. A process crash can also erase the caller's observation. The current STAGED_TIME_UNCONFIRMED response alone cannot reconstruct that history.

## Proposed durable evidence and recovery

Insert the revision and consume its exact grant in one transaction. Absence of a separate immutable confirmation always means ineligible, including for historical rows. A rollback leaves neither a new revision nor a consumed grant. A lost acknowledgement after commit leaves both intact. Never recycle the grant.

Only the original staging invocation may record timely observation of the first commit. Bind that evidence to the exact tenant, site, immutable revision, canonical digest, consumed grant, signer identity and signed proof digest, shortest authority deadline, trusted observation and operation identity. Assume trusted colocated synthetic host and PostgreSQL clocks, with a conservative elapsed-time bound anchored before the database clock sample. Revalidate mutable signing trust before confirming. If timeliness or trust cannot be established, leave the proposal unconfirmed. Persist confirmation separately with scoped privileges and immutable binding. A second commit records a historical observation only.

After a crash before confirmation, read the proposal as unconfirmed. After a crash following confirmation persistence, read the existing evidence. A retry may retrieve that outcome but cannot create a confirmation from revision number, audit presence, consumed grant or row existence. A subsequent staging attempt requires fresh consent, a distinct operation and a new revision even for identical settings. Keep latest persisted, latest confirmed and effective revision distinct. Neither proposal state grants local execution, and this sprint introduces no effective configuration writer.

## Alternatives and residual risk

An earlier expiry margin reduces exposure without proving commit timing. A deferred trigger and a transaction timeout both act before the physical boundary. Releasing a consumed grant after a lost response risks reuse. Selecting the newest revision on restart risks promoting an uncertain proposal. Each alternative fails a required invariant. The proposed design accepts that an authentic grant can be spent on a proposal that can never be applied; recovery requires a new approval. Clock compromise and production trust are outside the synthetic model.

## Approval record required

The architecture owner must record their identity, date, decision, synthetic scope and the agreed MC-09 staging semantics in the repository, with a reference to joint contract approval where required. Until then the finding remains DECISION_BLOCKED. OD01?OD08, Q01?Q07, production trust, ingress, clinical operation and deployment remain under their existing gates.

## Decision recorded on 4 December 2026

**APPROVED_FOR_TEST_ONLY_ENGINEERING.** The Architecture Owner, Zyposoft Technologies Private Limited, supplied the formal decision directly in this request. Its scope is isolated synthetic proposal persistence, quarantine and verification. The owner authorizes permanent one-time grant consumption under the twelve specified conditions. Future activation, normative shared contract changes and independent acceptance retain their separate authorities. The proposal above records the preceding decision history. [Original owner decision](../audit/sprint-3r2-evidence/owner-decision.log) (SHA-256 7CE1DD36FDA0C7DA03AC877DE46B50ED3F38834E03C0824E280D8C6D01CC1BBF).


### Shared contract review

The MC-09 schema already permits APPLY_SITE_CONFIG and binds the target digest, operation, resource, purpose, operator and independent attestation. The previously published O1 Sprint 3 API service catalogue documents using this operation to stage an exact configuration behind LOCAL-01. The candidate continues to consume that existing signed wire through the existing verifier. Confirmation is internal database evidence of historical staging. It creates no MC-03 command, confers no LOCAL-01 authority and adds no producer or consumer requirement to the shared wire contract. No joint amendment is required for this implementation. Joint authority remains outstanding for any future normative change or activation. [MC-09 schema](../../packages/management-contracts/schemas/MC-09.schema.json) | [Service catalogue](../implementation/O1-Sprint-3-API-Service-Catalogue.md) | [LOCAL-01 schema](../../packages/management-contracts/schemas/LOCAL-01.product-management.schema.json)
