import assert from "node:assert/strict";
import test from "node:test";
import { signWebhook, verifyWebhook } from "../lib/sales/webhook-verifier";
import { transitionPayment } from "../lib/sales/payment-state";
import { reconcileSettlement } from "../lib/sales/reconciliation";
import { authorizeBudget } from "../lib/sales/execution-budget";
import { executeThroughGateway } from "../lib/sales/tool-gateway";
import { issueCapability } from "../lib/sales/capability-authority";

const secret = "test-secret";
const now = 1_735_689_600;

test("webhook verification is fail-closed and replay-window bounded", () => {
  const signature = `t=${now},v1=${signWebhook("{\"id\":\"evt_1\"}", now, secret)}`;
  assert.equal(verifyWebhook("{\"id\":\"evt_1\"}", signature, secret, { now }).valid, true);
  assert.equal(
    verifyWebhook("{\"id\":\"evt_1\"}", signature, secret, { now: now + 301 }).reason,
    "REPLAY_WINDOW_EXCEEDED",
  );
  assert.equal(
    verifyWebhook("{\"id\":\"evt_1\"}", signature.replace("v1=", "v1=0"), secret, { now }).valid,
    false,
  );
});

test("payment state cannot skip settlement backwards", () => {
  assert.equal(transitionPayment("AUTHORIZED", "SETTLED").allowed, false);
  assert.equal(transitionPayment("CAPTURED", "SETTLED").allowed, true);
  assert.equal(transitionPayment("SETTLED", "REFUNDED").allowed, true);
  assert.equal(transitionPayment("REFUNDED", "SETTLED").allowed, false);
});

test("reconciliation proves only an exact provider match", () => {
  const match = reconcileSettlement({
    internalGrossCents: 19900,
    internalRefundCents: 0,
    internalChargebackCents: 0,
    internalFeeCents: 500,
    providerGrossCents: 19900,
    providerRefundCents: 0,
    providerChargebackCents: 0,
    providerFeeCents: 500,
    settlementEvidenceIds: ["SETTLEMENT-1"],
  });
  assert.equal(match.status, "MATCH");
  assert.equal(match.internalNetCents, 19400);
  const mismatch = reconcileSettlement({
    internalGrossCents: 19900,
    internalRefundCents: 0,
    internalChargebackCents: 0,
    internalFeeCents: 500,
    providerGrossCents: 19900,
    providerRefundCents: 0,
    providerChargebackCents: 0,
    providerFeeCents: 501,
    settlementEvidenceIds: ["SETTLEMENT-1"],
  });
  assert.equal(mismatch.status, "MISMATCH");
  assert.equal(mismatch.deltaCents, -1);
});

test("budget blocks autonomous spend above a hard ceiling", () => {
  assert.equal(authorizeBudget(
    { maxActionCount: 10, maxPaymentIntentCents: 100000, maxDiscountRatio: 0.10 },
    { actionCount: 9, paymentIntentCents: 90000 },
    { actionCount: 1, paymentIntentCents: 11000, discountRatio: 0 },
  ).reason, "PAYMENT_LIMIT_EXCEEDED");
});

test("gateway never executes in fail-closed or shadow mode", async () => {
  const token = issueCapability({
    capabilityId: "CAP-GW",
    decisionId: "D-GW",
    conversationId: "C-GW",
    agentId: "A-GW",
    policyVersion: "sales-policy-v1",
    scope: "CREATE_PAYMENT_INTENT",
    offerId: "O-GW",
    maxDiscountRatio: 0.10,
    issuedAt: "2027-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:05:00.000Z",
  }, secret);
  let calls = 0;
  const adapter = { execute: async () => { calls += 1; return { ok: true }; } };
  const base = {
    capabilityToken: token,
    requiredScope: "CREATE_PAYMENT_INTENT" as const,
    conversationId: "C-GW",
    offerId: "O-GW",
    requestedDiscountRatio: 0.05,
    idempotencyKey: "idem-1",
    now: new Date("2027-01-01T00:01:00.000Z"),
    budgetPolicy: { maxActionCount: 10, maxPaymentIntentCents: 100000, maxDiscountRatio: 0.10 },
    budgetSnapshot: { actionCount: 0, paymentIntentCents: 0 },
  };
  assert.equal((await executeThroughGateway("FAIL_CLOSED", base, secret, adapter, {})).executed, false);
  assert.equal((await executeThroughGateway("SHADOW", base, secret, adapter, {})).executed, false);
  assert.equal(calls, 0);
  assert.equal((await executeThroughGateway("LIVE", base, secret, adapter, {})).executed, true);
  assert.equal(calls, 1);
});
