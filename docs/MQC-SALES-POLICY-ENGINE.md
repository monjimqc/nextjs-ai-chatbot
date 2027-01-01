# MQC Sales Policy Engine Ω

## Purpose

This module separates economic authority from LLM behavior.

The LLM may extract structured customer signals and render approved text.
It must not determine price, margin, discount, payment verification, compliance, or stage transitions.

## Hard boundary

LLM -> signals only

Deterministic Policy Engine -> decision

Payment/contract/booking webhook -> facts

Ledger -> auditable history

## Decisions

- ALLOW: policy-compliant action may proceed.
- HUMAN_APPROVAL: action exists but autonomous execution is prohibited.
- HALT: no action may be executed.

## Required invariants

1. No verified purchase -> no upsell.
2. No verified payment -> no continuity.
3. Compliance flag -> HALT.
4. Margin below threshold -> HALT.
5. Payback above threshold -> HALT.
6. Refund or chargeback above threshold -> HALT.
7. Non-positive expected contribution -> HALT.
8. High customer risk -> HUMAN_APPROVAL.
9. Every decision must be attributable to a policy version.
10. Ledger entries are hash chained with the previous record hash.

## Non-goals

This module does not send messages, call payment APIs, mutate CRM state, or claim revenue.

Those capabilities must be implemented as separately authorized adapters.

## Status

IMPLEMENTED: deterministic policy core + tests + ledger hashing.

NOT_PROVEN: integration with a live payment provider, CRM, transport, database transaction boundary, or production traffic.

NO CLAIM OF REVENUE IS MADE BY THIS MODULE.

## 2026 capability benchmark and adopted controls

The architecture was benchmarked against current agentic-sales patterns:

- Salesforce Agentforce: prospecting, lead engagement, meeting booking, trusted-data grounding, deterministic business rules, permissions and auditability.
- HubSpot Breeze: CRM-grounded agents, workflows, custom agents, pipeline analysis and multi-channel context.
- RegieGO: approval-first execution, contact permissions, sending windows, spend ceilings, test runs and run records.
- Gong Revenue AI: buyer/deal signals, next-best-action prioritization, interaction-derived risk signals, agent workflows and outcome dashboards.

These products demonstrate that a serious sales agent needs more than an LLM: persistent state, verified business context, execution controls, human approval, limits, and outcome attribution.

MQC adopts the architectural lessons without copying vendor-specific implementations:

1. **LLM signal isolation** — strict Zod schema; no price/payment/approval authority in model output.
2. **Deterministic economic policy** — margin, CAC, payback, refund, chargeback and risk gates.
3. **Capability authorization** — a policy decision can mint a short-lived, signed capability bound to conversation, offer, scope, policy version and discount ceiling.
4. **Tool-gateway boundary** — future adapters must verify capability scope before any external side effect.
5. **Verified-event ledger** — provider events are hashed, chained and deduplicated by provider + external event ID.
6. **Evidence separation** — model belief, business decision, system event and financial settlement remain separate facts.
7. **Approval-first operation** — high-risk actions remain HUMAN_APPROVAL rather than silently escalating model authority.
8. **Outcome attribution** — future dashboards must calculate conversion/revenue only from verified event IDs, never from model claims or UI state.

## Evidence status

IMPLEMENTED IN SOURCE:
- deterministic policy engine
- strict signal boundary
- state machine
- hash-chained decision ledger
- capability token issuer/verifier
- verified provider-event ledger
- provider-event idempotency primitive
- automated unit-test source for the above

NOT_PROVEN:
- test execution in this environment
- CI result
- production database transaction atomicity
- payment-provider signature verification adapter
- live CRM adapter
- live email/WhatsApp adapter
- settlement/reconciliation with a real provider
- production customer traffic
- revenue

The new capability and event modules are **control-plane primitives**, not evidence that live selling or revenue is operational.


## Phase 3 additions

The control plane now includes capability-scoped execution authorization, verified provider-event primitives, an evidence graph, settlement-gated revenue attribution, and a GitHub Actions workflow that executes the sales-control tests. These remain implementation artifacts until CI produces an observed result.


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
