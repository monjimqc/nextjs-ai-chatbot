import assert from "node:assert/strict";
import test from "node:test";
import {
  issueCapability,
  verifyCapability,
} from "../lib/sales/capability-authority";
import {
  createVerifiedEvent,
  hashEventPayload,
  rejectDuplicateExternalEvent,
  verifyVerifiedEventChain,
} from "../lib/sales/verified-event-ledger";

const secret = "test-only-capability-secret";

test("capability token is bound to scope, conversation and offer", () => {
  const token = issueCapability({
    capabilityId: "CAP-1",
    decisionId: "D-1",
    conversationId: "C-1",
    agentId: "A-1",
    policyVersion: "sales-policy-v1",
    scope: "CREATE_PAYMENT_INTENT",
    offerId: "O-1",
    maxDiscountRatio: 0.1,
    issuedAt: "2027-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:05:00.000Z",
  }, secret);

  assert.equal(
    verifyCapability(token, secret, {
      scope: "CREATE_PAYMENT_INTENT",
      conversationId: "C-1",
      offerId: "O-1",
      now: new Date("2027-01-01T00:01:00.000Z"),
    }).valid,
    true,
  );
  assert.equal(
    verifyCapability(token, secret, {
      scope: "UPDATE_CRM",
      conversationId: "C-1",
      offerId: "O-1",
      now: new Date("2027-01-01T00:01:00.000Z"),
    }).reason,
    "SCOPE_MISMATCH",
  );
});

test("expired capability is rejected", () => {
  const token = issueCapability({
    capabilityId: "CAP-2",
    decisionId: "D-2",
    conversationId: "C-2",
    agentId: "A-1",
    policyVersion: "sales-policy-v1",
    scope: "SEND_MESSAGE",
    offerId: null,
    maxDiscountRatio: 0,
    issuedAt: "2027-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:01:00.000Z",
  }, secret);

  assert.equal(
    verifyCapability(token, secret, { now: new Date("2027-01-01T00:02:00.000Z") }).reason,
    "EXPIRED",
  );
});

test("verified provider events are hash chained and idempotent by external id", () => {
  const first = createVerifiedEvent({
    eventId: "E-1",
    provider: "payment-provider",
    eventType: "PAYMENT_SETTLED",
    externalEventId: "evt_1",
    conversationId: "C-1",
    occurredAt: "2027-01-01T00:00:00.000Z",
    receivedAt: "2027-01-01T00:00:01.000Z",
    payloadHash: hashEventPayload({ amount: 19900, currency: "USD" }),
    previousHash: null,
  });
  const second = createVerifiedEvent({
    eventId: "E-2",
    provider: "payment-provider",
    eventType: "REFUND_CONFIRMED",
    externalEventId: "evt_2",
    conversationId: "C-1",
    occurredAt: "2027-01-02T00:00:00.000Z",
    receivedAt: "2027-01-02T00:00:01.000Z",
    payloadHash: hashEventPayload({ amount: 19900, currency: "USD" }),
    previousHash: first.eventHash,
  });

  assert.equal(verifyVerifiedEventChain([first, second]), true);
  assert.equal(rejectDuplicateExternalEvent([first, second], {
    provider: "payment-provider",
    externalEventId: "evt_1",
  }), true);
  assert.equal(rejectDuplicateExternalEvent([first, second], {
    provider: "payment-provider",
    externalEventId: "evt_3",
  }), false);
});
