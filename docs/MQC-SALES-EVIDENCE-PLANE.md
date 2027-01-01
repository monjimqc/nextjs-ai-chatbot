# MQC Sales Evidence Plane Omega

## Objective
Turn sales automation into an evidence-first execution system.

## Four independent truths
1. MODEL_TRUTH — what the model infers.
2. BUSINESS_TRUTH — what policy permits.
3. SYSTEM_TRUTH — what an external provider actually reports.
4. FINANCIAL_TRUTH — what settlement/reconciliation proves.

No truth may silently substitute for another.

## Execution boundary
LLM -> strict signals -> state machine -> policy -> capability -> execution guard -> adapter -> verified provider event -> evidence graph -> revenue attribution.

The LLM never receives authority to invent payment verification, settlement, discount ceilings, compliance approval, or revenue.

## Revenue rule
Revenue is PROVEN only when at least one PROVEN SETTLEMENT evidence node exists and the evidence graph is structurally valid. Otherwise revenue is UNVERIFIED.

## Status
IMPLEMENTED: capability authorization, execution guard, verified event ledger, evidence graph, settlement-gated revenue calculation and unit tests.
NOT_PROVEN: live provider webhook verification, database atomicity, settlement reconciliation, CRM/transport adapters, production traffic and actual revenue.


## Phase 4 — commerce control hardening

Implemented in source:

- HMAC-SHA256 webhook verification over the exact raw request body plus timestamp.
- Explicit replay-window rejection.
- Payment lifecycle state machine: INTENT -> AUTHORIZED -> CAPTURED -> SETTLED -> REFUNDED/CHARGEBACK.
- Settlement reconciliation with exact gross/refund/chargeback/fee matching.
- Hard execution budgets for action count, payment-intent spend, and discount ratio.
- Capability-aware tool gateway with explicit FAIL_CLOSED / SHADOW / LIVE modes.
- Mandatory idempotency key at the side-effect boundary.
- Additional automated tests for these controls.

The gateway deliberately does not persist idempotency state itself. A production adapter must enforce uniqueness atomically at its durable transaction boundary; therefore durable idempotency remains NOT_PROVEN until backed by the real database/provider integration.

## New invariants

1. Provider webhooks are not trusted until raw-body signature and replay-window checks pass.
2. AUTHORIZED, CAPTURED, SETTLED, REFUNDED and CHARGEBACK are distinct financial facts.
3. A reconciliation mismatch never becomes PROVEN revenue.
4. Autonomous execution is bounded by capability, discount ceiling, execution budget and mode.
5. SHADOW mode produces no external side effect.
6. FAIL_CLOSED mode produces no external side effect.
7. LIVE mode is only an execution mechanism; it is not evidence of successful payment or revenue.
8. Every real provider event must enter the verified-event/evidence pipeline before it can affect financial truth.

## Current evidence status

IMPLEMENTED IN SOURCE:
- policy/state/capability/evidence primitives
- webhook verification primitive
- payment state machine
- reconciliation primitive
- execution budget
- capability-aware gateway
- expanded automated test source

NOT_PROVEN:
- CI observed result
- real provider webhook signature verification
- atomic database inbox/idempotency constraint
- real payment adapter
- real settlement feed
- real refund/chargeback feed
- CRM/messaging side effects
- production traffic
- actual customer payment
- revenue


## Phase 5 — durable side-effect boundary

Added:

- PostgreSQL webhook inbox adapter using `UNIQUE(provider, external_event_id)`.
- The webhook inbox insert and business effect execute inside the same PostgreSQL transaction.
- Duplicate provider events are detected by the database uniqueness boundary, not by an application-level check-then-insert race.
- Production SQL schema for webhook inbox, tool idempotency, and financial ledger.
- Hard database constraints for financial event type and non-negative amounts.

This is deliberately separate from the in-memory/idempotency primitives. PostgreSQL unique constraints are the authoritative concurrency boundary; PostgreSQL documents that unique constraints/indexes enforce uniqueness at the database level. citeturn604136search2turn604136search9

### Important remaining gate

The SQL schema exists in source, but it has NOT been applied to a production database from this environment. Therefore:

`DURABLE_IDEMPOTENCY = IMPLEMENTED_IN_SOURCE / NOT_PROVEN_IN_ENVIRONMENT`

LIVE mode must remain disabled until the schema is applied, migrations are verified, and a concurrency test demonstrates that two concurrent deliveries of the same provider event produce exactly one acquired inbox record and one business effect.
