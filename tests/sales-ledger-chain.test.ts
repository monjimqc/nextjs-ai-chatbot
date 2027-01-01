import assert from "node:assert/strict";
import test from "node:test";
import { createLedgerEntry, verifyLedgerChain } from "../lib/sales/policy-engine";

test("validates a two-record hash chain", () => {
  const first = createLedgerEntry({
    decisionId: "D1",
    conversationId: "C1",
    agentId: "A1",
    policyVersion: "sales-policy-v1",
    inputHash: "input-1",
    decision: "ALLOW",
    reason: "POLICY_PASSED",
    offerId: "O1",
    previousHash: null,
    timestamp: "2027-01-01T00:00:00.000Z",
  });

  const second = createLedgerEntry({
    decisionId: "D2",
    conversationId: "C1",
    agentId: "A1",
    policyVersion: "sales-policy-v1",
    inputHash: "input-2",
    decision: "HALT",
    reason: "COMPLIANCE_BLOCK",
    offerId: null,
    previousHash: first.recordHash,
    timestamp: "2027-01-01T00:01:00.000Z",
  });

  assert.equal(verifyLedgerChain([first, second]), true);
  assert.equal(
    verifyLedgerChain([
      first,
      { ...second, reason: "POLICY_PASSED" },
    ]),
    false,
  );
});
