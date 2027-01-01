import { createHash } from "node:crypto";

export type EvidenceKind =
  | "LEAD"
  | "CONVERSATION"
  | "SIGNAL"
  | "POLICY_DECISION"
  | "CAPABILITY"
  | "OFFER"
  | "PAYMENT_INTENT"
  | "PROVIDER_EVENT"
  | "SETTLEMENT"
  | "REFUND"
  | "CHARGEBACK"
  | "NET_REVENUE";

export type EvidenceStatus = "PROVEN" | "UNVERIFIED" | "INVALID";

export interface EvidenceNode {
  readonly evidenceId: string;
  readonly kind: EvidenceKind;
  readonly status: EvidenceStatus;
  readonly source: string;
  readonly externalId: string | null;
  readonly observedAt: string;
  readonly payloadHash: string;
  readonly amountCents?: number;
  readonly currency?: string;
}

export interface EvidenceEdge {
  readonly fromEvidenceId: string;
  readonly toEvidenceId: string;
  readonly relation:
    | "DERIVED_FROM"
    | "AUTHORIZED_BY"
    | "CAUSED_BY"
    | "SETTLED_BY"
    | "REFUNDED_BY"
    | "CHARGEBACK_BY";
}

export interface RevenueEvidence {
  readonly status: "PROVEN" | "UNVERIFIED";
  readonly grossCents: number;
  readonly refundedCents: number;
  readonly chargebackCents: number;
  readonly netCents: number;
  readonly evidenceIds: readonly string[];
  readonly reason: string;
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

function hash(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

export function createEvidenceNode(
  input: Omit<EvidenceNode, "payloadHash"> & { payload: unknown },
): EvidenceNode {
  if (!input.evidenceId || !input.kind || !input.source || !input.observedAt) {
    throw new Error("EVIDENCE_IDENTITY_REQUIRED");
  }
  if (input.amountCents !== undefined && (!Number.isSafeInteger(input.amountCents) || input.amountCents < 0)) {
    throw new Error("EVIDENCE_AMOUNT_INVALID");
  }
  if (input.amountCents !== undefined && !input.currency) {
    throw new Error("EVIDENCE_CURRENCY_REQUIRED");
  }
  return Object.freeze({ ...input, payloadHash: hash(input.payload) });
}

export function assertEvidenceGraph(
  nodes: readonly EvidenceNode[],
  edges: readonly EvidenceEdge[],
): boolean {
  const ids = new Set(nodes.map((node) => node.evidenceId));
  return (
    ids.size === nodes.length &&
    edges.every((edge) => ids.has(edge.fromEvidenceId) && ids.has(edge.toEvidenceId))
  );
}

function amountForKind(nodes: readonly EvidenceNode[], kind: EvidenceKind): number | null {
  const selected = nodes.filter((node) => node.kind === kind && node.status === "PROVEN");
  if (selected.some((node) => node.amountCents === undefined || !node.currency)) return null;
  const currencies = new Set(selected.map((node) => node.currency));
  if (currencies.size > 1) return null;
  return selected.reduce((sum, node) => sum + (node.amountCents ?? 0), 0);
}

export function calculateRevenueEvidence(
  nodes: readonly EvidenceNode[],
  edges: readonly EvidenceEdge[],
  amounts: {
    readonly grossCents: number;
    readonly refundedCents: number;
    readonly chargebackCents: number;
  },
): RevenueEvidence {
  if (!assertEvidenceGraph(nodes, edges)) {
    return {
      status: "UNVERIFIED",
      grossCents: 0,
      refundedCents: 0,
      chargebackCents: 0,
      netCents: 0,
      evidenceIds: [],
      reason: "INVALID_EVIDENCE_GRAPH",
    };
  }

  const settlementNodes = nodes.filter(
    (node) => node.kind === "SETTLEMENT" && node.status === "PROVEN",
  );
  if (settlementNodes.length === 0) {
    return {
      status: "UNVERIFIED",
      grossCents: 0,
      refundedCents: 0,
      chargebackCents: 0,
      netCents: 0,
      evidenceIds: [],
      reason: "NO_PROVEN_SETTLEMENT",
    };
  }

  const grossFromEvidence = amountForKind(nodes, "SETTLEMENT");
  const refundFromEvidence = amountForKind(nodes, "REFUND");
  const chargebackFromEvidence = amountForKind(nodes, "CHARGEBACK");

  if (grossFromEvidence === null || refundFromEvidence === null || chargebackFromEvidence === null) {
    return {
      status: "UNVERIFIED",
      grossCents: 0,
      refundedCents: 0,
      chargebackCents: 0,
      netCents: 0,
      evidenceIds: [],
      reason: "INCOMPLETE_FINANCIAL_EVIDENCE",
    };
  }

  if (
    !Number.isSafeInteger(amounts.grossCents) ||
    !Number.isSafeInteger(amounts.refundedCents) ||
    !Number.isSafeInteger(amounts.chargebackCents) ||
    amounts.grossCents < 0 ||
    amounts.refundedCents < 0 ||
    amounts.chargebackCents < 0
  ) {
    return {
      status: "UNVERIFIED",
      grossCents: 0,
      refundedCents: 0,
      chargebackCents: 0,
      netCents: 0,
      evidenceIds: [],
      reason: "INVALID_REVENUE_AMOUNTS",
    };
  }

  if (
    amounts.grossCents !== grossFromEvidence ||
    amounts.refundedCents !== refundFromEvidence ||
    amounts.chargebackCents !== chargebackFromEvidence
  ) {
    return {
      status: "UNVERIFIED",
      grossCents: amounts.grossCents,
      refundedCents: amounts.refundedCents,
      chargebackCents: amounts.chargebackCents,
      netCents: 0,
      evidenceIds: settlementNodes.map((node) => node.evidenceId),
      reason: "FINANCIAL_AMOUNT_MISMATCH",
    };
  }

  return {
    status: "PROVEN",
    grossCents: grossFromEvidence,
    refundedCents: refundFromEvidence,
    chargebackCents: chargebackFromEvidence,
    netCents: grossFromEvidence - refundFromEvidence - chargebackFromEvidence,
    evidenceIds: [
      ...settlementNodes.map((node) => node.evidenceId),
      ...nodes
        .filter(
          (node) =>
            (node.kind === "REFUND" || node.kind === "CHARGEBACK") &&
            node.status === "PROVEN",
        )
        .map((node) => node.evidenceId),
    ],
    reason: "PROVEN_BY_FINANCIAL_EVIDENCE",
  };
}
