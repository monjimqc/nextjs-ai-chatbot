import assert from "node:assert/strict";
import test from "node:test";
import { parseSalesSignals } from "../lib/sales/signal-schema";
import { applyVerifiedFacts, transitionStage } from "../lib/sales/state-machine";

test("rejects LLM signal objects with unknown authority fields", () => {
  assert.throws(() =>
    parseSalesSignals({
      intentScore: 0.9,
      objectionType: "price",
      channelType: "async_chat",
      complianceFlag: false,
      requestedAction: "discount",
      evidenceSpans: ["too expensive"],
      price: 1,
    }),
  );
});

test("accepts only bounded structured sales signals", () => {
  const signals = parseSalesSignals({
    intentScore: 0.9,
    objectionType: "price",
    channelType: "async_chat",
    complianceFlag: false,
    requestedAction: "discount",
    evidenceSpans: ["too expensive"],
  });
  assert.equal(signals.objectionType, "price");
});

test("price objection moves attraction to downsell without inventing a purchase", () => {
  const signals = parseSalesSignals({
    intentScore: 0.9,
    objectionType: "price",
    channelType: "async_chat",
    complianceFlag: false,
    requestedAction: "discount",
    evidenceSpans: ["too expensive"],
  });
  const result = transitionStage("attraction", signals, {
    purchaseVerified: false,
    paymentVerified: false,
    contractSigned: false,
    bookingVerified: false,
  });
  assert.equal(result.allowed, true);
  assert.equal(result.to, "downsell");
});

test("high intent cannot create an upsell without verified purchase", () => {
  const signals = parseSalesSignals({
    intentScore: 1,
    objectionType: "none",
    channelType: "async_chat",
    complianceFlag: false,
    requestedAction: "purchase",
    evidenceSpans: ["I want it"],
  });
  const result = transitionStage("attraction", signals, {
    purchaseVerified: false,
    paymentVerified: false,
    contractSigned: false,
    bookingVerified: false,
  });
  assert.equal(result.to, "attraction");
});

test("payment verification is the event that permits continuity", () => {
  const signals = parseSalesSignals({
    intentScore: 0.8,
    objectionType: "none",
    channelType: "async_chat",
    complianceFlag: false,
    requestedAction: "continuity",
    evidenceSpans: ["continue"],
  });
  const result = transitionStage("upsell", signals, {
    purchaseVerified: true,
    paymentVerified: true,
    contractSigned: false,
    bookingVerified: false,
  });
  assert.equal(result.allowed, true);
  assert.equal(result.to, "continuity");
});

test("verified facts update state; LLM signals do not", () => {
  const state = {
    stage: "attraction" as const,
    objection: "none" as const,
    verifiedPurchase: false,
    verifiedPayment: false,
    customerRiskScore: 0.1,
    complianceFlag: false,
  };
  const next = applyVerifiedFacts(state, {
    purchaseVerified: true,
    paymentVerified: true,
    contractSigned: true,
    bookingVerified: false,
  });
  assert.equal(next.verifiedPurchase, true);
  assert.equal(next.verifiedPayment, true);
});
