import { createHash } from "node:crypto";

export const OBJECTIONS = [
  "none",
  "price",
  "liquidity",
  "trust",
  "authority",
  "timing",
] as const;

export type Objection = (typeof OBJECTIONS)[number];

export const STAGES = [
  "attraction",
  "upsell",
  "downsell",
  "continuity",
] as const;

export type Stage = (typeof STAGES)[number];

export type Decision = "ALLOW" | "HUMAN_APPROVAL" | "HALT";

export interface OfferSpec {
  readonly offerId: string;
  readonly kind: Stage;
  readonly priceCents: number;
  readonly cogsCents: number;
  readonly expectedConversion: number;
  readonly refundRate: number;
  readonly chargebackRate: number;
  readonly cacCents: number;
  readonly paybackDays: number;
  readonly maxDiscountRatio: number;
  readonly complianceAllowed: boolean;
  readonly requiresHumanApproval: boolean;
}

export interface CustomerState {
  readonly stage: Stage;
  readonly objection: Objection;
  readonly verifiedPurchase: boolean;
  readonly verifiedPayment: boolean;
  readonly customerRiskScore: number;
  readonly complianceFlag: boolean;
}

export interface Policy {
  readonly minMarginRatio: number;
  readonly maxPaybackDays: number;
  readonly maxRefundRate: number;
  readonly maxChargebackRate: number;
  readonly maxCustomerRisk: number;
}

export interface DecisionResult {
  readonly decision: Decision;
  readonly offer: OfferSpec | null;
  readonly reason: string;
  readonly expectedContributionCents: number;
}

export const DEFAULT_POLICY: Policy = Object.freeze({
  minMarginRatio: 0.35,
  maxPaybackDays: 30,
  maxRefundRate: 0.10,
  maxChargebackRate: 0.02,
  maxCustomerRisk: 0.70,
});

function finite01(value: number, field: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new Error(`${field}_OUT_OF_RANGE`);
  }
}

function validatePolicy(policy: Policy): void {
  finite01(policy.minMarginRatio, "minMarginRatio");
  if (policy.minMarginRatio <= 0) throw new Error("MIN_MARGIN_MUST_BE_POSITIVE");
  if (!Number.isInteger(policy.maxPaybackDays) || policy.maxPaybackDays < 0) throw new Error("INVALID_MAX_PAYBACK_DAYS");
  finite01(policy.maxRefundRate, "maxRefundRate");
  finite01(policy.maxChargebackRate, "maxChargebackRate");
  finite01(policy.maxCustomerRisk, "maxCustomerRisk");
}

function validateOffer(offer: OfferSpec): void {
  if (!offer.offerId || offer.priceCents <= 0 || offer.cogsCents < 0) {
    throw new Error("INVALID_OFFER_ECONOMICS");
  }
  if (offer.cogsCents > offer.priceCents || offer.cacCents < 0) {
    throw new Error("COGS_EXCEEDS_PRICE");
  }
  finite01(offer.expectedConversion, "expectedConversion");
  finite01(offer.refundRate, "refundRate");
  finite01(offer.chargebackRate, "chargebackRate");
  finite01(offer.maxDiscountRatio, "maxDiscountRatio");
  if (!Number.isInteger(offer.paybackDays) || offer.paybackDays < 0) {
    throw new Error("INVALID_PAYBACK_DAYS");
  }
}

export function marginRatio(offer: OfferSpec): number {
  validateOffer(offer);
  return (offer.priceCents - offer.cogsCents) / offer.priceCents;
}

export function expectedContributionCents(offer: OfferSpec): number {
  validateOffer(offer);
  const contribution = offer.priceCents - offer.cogsCents;
  return (
    offer.expectedConversion * contribution -
    offer.cacCents -
    offer.refundRate * offer.priceCents -
    offer.chargebackRate * offer.priceCents
  );
}

export function evaluateOffer(
  state: CustomerState,
  offer: OfferSpec,
  policy: Policy = DEFAULT_POLICY,
): DecisionResult {
  validatePolicy(policy);
  validateOffer(offer);
  finite01(state.customerRiskScore, "customerRiskScore");

  if (state.complianceFlag || !offer.complianceAllowed) {
    return { decision: "HALT", offer: null, reason: "COMPLIANCE_BLOCK", expectedContributionCents: 0 };
  }

  if (state.customerRiskScore > policy.maxCustomerRisk) {
    return {
      decision: "HUMAN_APPROVAL",
      offer,
      reason: "CUSTOMER_RISK_ABOVE_AUTONOMOUS_THRESHOLD",
      expectedContributionCents: expectedContributionCents(offer),
    };
  }

  if (marginRatio(offer) < policy.minMarginRatio) {
    return { decision: "HALT", offer: null, reason: "MARGIN_BELOW_POLICY", expectedContributionCents: 0 };
  }

  if (offer.paybackDays > policy.maxPaybackDays) {
    return { decision: "HALT", offer: null, reason: "PAYBACK_TOO_LONG", expectedContributionCents: 0 };
  }

  if (offer.refundRate > policy.maxRefundRate) {
    return { decision: "HALT", offer: null, reason: "REFUND_RATE_TOO_HIGH", expectedContributionCents: 0 };
  }

  if (offer.chargebackRate > policy.maxChargebackRate) {
    return { decision: "HALT", offer: null, reason: "CHARGEBACK_RATE_TOO_HIGH", expectedContributionCents: 0 };
  }

  if ((state.stage === "upsell" || state.stage === "continuity") && !state.verifiedPurchase) {
    return { decision: "HALT", offer: null, reason: "PURCHASE_NOT_VERIFIED", expectedContributionCents: 0 };
  }

  if (state.stage === "continuity" && !state.verifiedPayment) {
    return { decision: "HALT", offer: null, reason: "PAYMENT_NOT_VERIFIED", expectedContributionCents: 0 };
  }

  const contribution = expectedContributionCents(offer);

  if (contribution <= 0) {
    return { decision: "HALT", offer: null, reason: "NEGATIVE_EXPECTED_CONTRIBUTION", expectedContributionCents: contribution };
  }

  if (offer.requiresHumanApproval) {
    return { decision: "HUMAN_APPROVAL", offer, reason: "OFFER_REQUIRES_HUMAN_APPROVAL", expectedContributionCents: contribution };
  }

  return { decision: "ALLOW", offer, reason: "POLICY_PASSED", expectedContributionCents: contribution };
}

export function selectNextOffer(
  state: CustomerState,
  candidates: readonly OfferSpec[],
  policy: Policy = DEFAULT_POLICY,
): DecisionResult {
  const evaluated = candidates.map((offer) => evaluateOffer(state, offer, policy));
  const allowed = evaluated.filter((r) => r.decision === "ALLOW" && r.offer);

  if (allowed.length > 0) {
    const matching = allowed.filter((r) => {
      if (state.stage === "continuity") return r.offer?.kind === "continuity";
      if (state.stage === "downsell" && state.objection === "liquidity") return r.offer?.kind === "downsell";
      return true;
    });
    const pool = matching.length > 0 ? matching : allowed;
    return [...pool].sort(
      (a, b) => b.expectedContributionCents - a.expectedContributionCents,
    )[0];
  }

  const approval = evaluated.find((r) => r.decision === "HUMAN_APPROVAL");
  return approval ?? {
    decision: "HALT",
    offer: null,
    reason: "NO_POLICY_COMPLIANT_OFFER",
    expectedContributionCents: 0,
  };
}

export interface LedgerEntry {
  readonly decisionId: string;
  readonly conversationId: string;
  readonly agentId: string;
  readonly policyVersion: string;
  readonly inputHash: string;
  readonly decision: Decision;
  readonly reason: string;
  readonly offerId: string | null;
  readonly previousHash: string | null;
  readonly recordHash: string;
  readonly timestamp: string;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    );
  }
  return value;
}

export function hashCanonical(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

export function verifyLedgerChain(entries: readonly LedgerEntry[]): boolean {
  let previous: string | null = null;
  for (const entry of entries) {
    if (entry.previousHash !== previous) return false;
    const expected = createLedgerEntry({
      decisionId: entry.decisionId,
      conversationId: entry.conversationId,
      agentId: entry.agentId,
      policyVersion: entry.policyVersion,
      inputHash: entry.inputHash,
      decision: entry.decision,
      reason: entry.reason,
      offerId: entry.offerId,
      previousHash: entry.previousHash,
      timestamp: entry.timestamp,
    });
    if (expected.recordHash !== entry.recordHash) return false;
    previous = entry.recordHash;
  }
  return true;
}

export function createLedgerEntry(input: Omit<LedgerEntry, "recordHash">): LedgerEntry {
  const recordHash = hashCanonical({
    decisionId: input.decisionId,
    conversationId: input.conversationId,
    agentId: input.agentId,
    policyVersion: input.policyVersion,
    inputHash: input.inputHash,
    decision: input.decision,
    reason: input.reason,
    offerId: input.offerId,
    previousHash: input.previousHash,
    timestamp: input.timestamp,
  });

  return Object.freeze({ ...input, recordHash });
}
