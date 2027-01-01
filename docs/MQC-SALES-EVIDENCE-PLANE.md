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
