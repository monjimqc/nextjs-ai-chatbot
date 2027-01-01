import assert from "node:assert/strict";
import test from "node:test";
import { issueCapability } from "../lib/sales/capability-authority";
import { authorizeExecution } from "../lib/sales/execution-guard";
import { calculateRevenueEvidence, createEvidenceNode } from "../lib/sales/evidence-graph";
const secret="test-only-capability-secret";
test("execution guard enforces capability discount ceiling",()=>{
 const token=issueCapability({capabilityId:"CAP-10",decisionId:"D-10",conversationId:"C-10",agentId:"A-10",policyVersion:"sales-policy-v1",scope:"CREATE_PAYMENT_INTENT",offerId:"O-10",maxDiscountRatio:0.10,issuedAt:"2027-01-01T00:00:00.000Z",expiresAt:"2027-01-01T00:05:00.000Z"},secret);
 assert.deepEqual(authorizeExecution({capabilityToken:token,requiredScope:"CREATE_PAYMENT_INTENT",conversationId:"C-10",offerId:"O-10",requestedDiscountRatio:0.11,now:new Date("2027-01-01T00:01:00.000Z")},secret),{allowed:false,reason:"DISCOUNT_EXCEEDS_CAP"});
 assert.deepEqual(authorizeExecution({capabilityToken:token,requiredScope:"CREATE_PAYMENT_INTENT",conversationId:"C-10",offerId:"O-10",requestedDiscountRatio:0.10,now:new Date("2027-01-01T00:01:00.000Z")},secret),{allowed:true,reason:"AUTHORIZED"});
});
test("revenue stays unverified without proven settlement",()=>{
 const lead=createEvidenceNode({evidenceId:"EV-1",kind:"LEAD",status:"PROVEN",source:"crm",externalId:"lead-1",observedAt:"2027-01-01T00:00:00.000Z",payload:{lead:"lead-1"}});
 const result=calculateRevenueEvidence([lead],[],{grossCents:19900,refundedCents:0,chargebackCents:0});
 assert.equal(result.status,"UNVERIFIED"); assert.equal(result.reason,"NO_PROVEN_SETTLEMENT");
});
test("proven settlement produces auditable net revenue",()=>{
 const settlement=createEvidenceNode({evidenceId:"EV-SETTLE-1",kind:"SETTLEMENT",status:"PROVEN",source:"payment-provider",externalId:"settlement-1",observedAt:"2027-01-01T00:00:00.000Z",amountCents:19900,currency:"USD",payload:{amountCents:19900,currency:"USD"}});
 const refund=createEvidenceNode({evidenceId:"EV-REFUND-1",kind:"REFUND",status:"PROVEN",source:"payment-provider",externalId:"refund-1",observedAt:"2027-01-02T00:00:00.000Z",amountCents:2000,currency:"USD",payload:{amountCents:2000,currency:"USD"}});
 const chargeback=createEvidenceNode({evidenceId:"EV-CHARGEBACK-1",kind:"CHARGEBACK",status:"PROVEN",source:"payment-provider",externalId:"chargeback-1",observedAt:"2027-01-03T00:00:00.000Z",amountCents:500,currency:"USD",payload:{amountCents:500,currency:"USD"}});
 const result=calculateRevenueEvidence([settlement,refund,chargeback],[],{grossCents:19900,refundedCents:2000,chargebackCents:500});
 assert.equal(result.status,"PROVEN"); assert.equal(result.netCents,17400); assert.deepEqual(result.evidenceIds,["EV-SETTLE-1"]);
});
