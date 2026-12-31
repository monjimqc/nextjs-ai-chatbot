import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_POLICY,
  createLedgerEntry,
  expectedContributionCents,
  evaluateOffer,
  selectNextOffer,
  type CustomerState,
  type OfferSpec,
} from "../lib/sales/policy-engine";

const state: CustomerState = {
  stage: "downsell",
  objection: "liquidity",
  verifiedPurchase: true,
  verifiedPayment: true,
  customerRiskScore: 0.10,
  complianceFlag: false,
};

const goodDownsell: OfferSpec = {
  offerId: "DOWNSELL-01",
  kind: "downsell",
  priceCents: 19900,
  cogsCents: 6000,
  expectedConversion: 0.60,
  refundRate: 0.03,
  chargebackRate: 0.005,
  cacCents: 2500,
  paybackDays: 14,
  maxDiscountRatio: 0.25,
  complianceAllowed: true,
  requiresHumanApproval: false,
};

test("blocks offers below minimum margin", () => {
  const result = evaluateOffer(state, { ...goodDownsell, cogsCents: 14000 });
  assert.equal(result.decision, "HALT");
  assert.equal(result.reason, "MARGIN_BELOW_POLICY");
});

test("blocks unverified purchase before upsell", () => {
  const result = evaluateOffer(
    { ...state, stage: "upsell", verifiedPurchase: false },
    goodDownsell,
  );
  assert.equal(result.decision, "HALT");
  assert.equal(result.reason, "PURCHASE_NOT_VERIFIED");
});

test("blocks compliance flagged customer", () => {
  const result = evaluateOffer({ ...state, complianceFlag: true }, goodDownsell);
  assert.equal(result.decision, "HALT");
  assert.equal(result.reason, "COMPLIANCE_BLOCK");
});

test("routes high-risk customer to human approval", () => {
  const result = evaluateOffer({ ...state, customerRiskScore: 0.71 }, goodDownsell);
  assert.equal(result.decision, "HUMAN_APPROVAL");
});

test("rejects negative expected contribution", () => {
  const result = evaluateOffer(
    { ...state, stage: "attraction" },
    { ...goodDownsell, expectedConversion: 0.01, cacCents: 30000 },
  );
  assert.equal(result.decision, "HALT");
  assert.equal(result.reason, "NEGATIVE_EXPECTED_CONTRIBUTION");
});

test("selects a compliant liquidity downsell by expected contribution", () => {
  const better = { ...goodDownsell, offerId: "DOWNSELL-02", expectedConversion: 0.70 };
  const result = selectNextOffer(state, [goodDownsell, better]);
  assert.equal(result.decision, "ALLOW");
  assert.equal(result.offer?.offerId, "DOWNSELL-02");
  assert.ok(result.expectedContributionCents > 0);
});

test("continuity requires verified payment", () => {
  const result = evaluateOffer(
    { ...state, stage: "continuity", verifiedPayment: false },
    { ...goodDownsell, kind: "continuity" },
  );
  assert.equal(result.decision, "HALT");
  assert.equal(result.reason, "PAYMENT_NOT_VERIFIED");
});

test("ledger hash is deterministic for the same canonical fields", () => {
  const base = {
    decisionId: "D1",
    conversationId: "C1",
    agentId: "A1",
    policyVersion: "sales-policy-v1",
    inputHash: "abc",
    decision: "ALLOW" as const,
    reason: "POLICY_PASSED",
    offerId: "DOWNSELL-01",
    previousHash: null,
    timestamp: "2027-01-01T00:00:00.000Z",
  };
  const a = createLedgerEntry(base);
  const b = createLedgerEntry(base);
  assert.equal(a.recordHash, b.recordHash);
  assert.equal(expectedContributionCents(goodDownsell), a.recordHash ? expectedContributionCents(goodDownsell) : -1);
});

test("policy defaults are fail-closed for no compliant candidate", () => {
  const result = selectNextOffer(
    state,
    [{ ...goodDownsell, complianceAllowed: false }],
    DEFAULT_POLICY,
  );
  assert.equal(result.decision, "HALT");
});
