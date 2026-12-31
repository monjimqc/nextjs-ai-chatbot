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
