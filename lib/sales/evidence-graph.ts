import { createHash } from "node:crypto";

export type EvidenceKind = "LEAD"|"CONVERSATION"|"SIGNAL"|"POLICY_DECISION"|"CAPABILITY"|"OFFER"|"PAYMENT_INTENT"|"PROVIDER_EVENT"|"SETTLEMENT"|"REFUND"|"CHARGEBACK"|"NET_REVENUE";
export type EvidenceStatus = "PROVEN"|"UNVERIFIED"|"INVALID";
export interface EvidenceNode { readonly evidenceId:string; readonly kind:EvidenceKind; readonly status:EvidenceStatus; readonly source:string; readonly externalId:string|null; readonly observedAt:string; readonly payloadHash:string; }
export interface EvidenceEdge { readonly fromEvidenceId:string; readonly toEvidenceId:string; readonly relation:"DERIVED_FROM"|"AUTHORIZED_BY"|"CAUSED_BY"|"SETTLED_BY"|"REFUNDED_BY"|"CHARGEBACK_BY"; }
export interface RevenueEvidence { readonly status:"PROVEN"|"UNVERIFIED"; readonly grossCents:number; readonly refundedCents:number; readonly chargebackCents:number; readonly netCents:number; readonly evidenceIds:readonly string[]; readonly reason:string; }

function canonicalize(value:unknown):unknown {
  if(Array.isArray(value)) return value.map(canonicalize);
  if(value!==null && typeof value==="object") return Object.fromEntries(Object.entries(value as Record<string,unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,canonicalize(v)]));
  return value;
}
function hash(value:unknown):string { return createHash("sha256").update(JSON.stringify(canonicalize(value))).digest("hex"); }

export function createEvidenceNode(input:Omit<EvidenceNode,"payloadHash">&{payload:unknown}):EvidenceNode {
  if(!input.evidenceId || !input.kind || !input.source || !input.observedAt) throw new Error("EVIDENCE_IDENTITY_REQUIRED");
  return Object.freeze({...input,payloadHash:hash(input.payload)});
}
export function assertEvidenceGraph(nodes:readonly EvidenceNode[], edges:readonly EvidenceEdge[]):boolean {
  const ids=new Set(nodes.map(n=>n.evidenceId));
  return ids.size===nodes.length && edges.every(e=>ids.has(e.fromEvidenceId)&&ids.has(e.toEvidenceId));
}
export function calculateRevenueEvidence(nodes:readonly EvidenceNode[],edges:readonly EvidenceEdge[],amounts:{readonly grossCents:number;readonly refundedCents:number;readonly chargebackCents:number;}):RevenueEvidence {
  if(!assertEvidenceGraph(nodes,edges)) return {status:"UNVERIFIED",grossCents:0,refundedCents:0,chargebackCents:0,netCents:0,evidenceIds:[],reason:"INVALID_EVIDENCE_GRAPH"};
  const settlements=nodes.filter(n=>n.kind==="SETTLEMENT"&&n.status==="PROVEN");
  if(settlements.length===0) return {status:"UNVERIFIED",grossCents:0,refundedCents:0,chargebackCents:0,netCents:0,evidenceIds:[],reason:"NO_PROVEN_SETTLEMENT"};
  if([amounts.grossCents,amounts.refundedCents,amounts.chargebackCents].some(n=>n<0||!Number.isFinite(n))) return {status:"UNVERIFIED",grossCents:0,refundedCents:0,chargebackCents:0,netCents:0,evidenceIds:[],reason:"INVALID_REVENUE_AMOUNTS"};
  return {status:"PROVEN",grossCents:amounts.grossCents,refundedCents:amounts.refundedCents,chargebackCents:amounts.chargebackCents,netCents:amounts.grossCents-amounts.refundedCents-amounts.chargebackCents,evidenceIds:settlements.map(n=>n.evidenceId),reason:"PROVEN_BY_SETTLEMENT_EVIDENCE"};
}
