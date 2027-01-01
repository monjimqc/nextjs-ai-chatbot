export type ReconciliationStatus = "MATCH" | "MISMATCH" | "UNVERIFIED";

export interface ReconciliationInput {
  readonly internalGrossCents: number;
  readonly internalRefundCents: number;
  readonly internalChargebackCents: number;
  readonly internalFeeCents: number;
  readonly providerGrossCents: number | null;
  readonly providerRefundCents: number | null;
  readonly providerChargebackCents: number | null;
  readonly providerFeeCents: number | null;
  readonly settlementEvidenceIds: readonly string[];
}

export interface ReconciliationResult {
  readonly status: ReconciliationStatus;
  readonly internalNetCents: number;
  readonly providerNetCents: number | null;
  readonly deltaCents: number | null;
  readonly evidenceIds: readonly string[];
  readonly reason: string;
}

function validMoney(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

export function reconcileSettlement(input: ReconciliationInput): ReconciliationResult {
  const internal = [
    input.internalGrossCents,
    input.internalRefundCents,
    input.internalChargebackCents,
    input.internalFeeCents,
  ];
  if (!internal.every(validMoney) || input.settlementEvidenceIds.length === 0) {
    return {
      status: "UNVERIFIED",
      internalNetCents: 0,
      providerNetCents: null,
      deltaCents: null,
      evidenceIds: [],
      reason: "INVALID_INTERNAL_EVIDENCE",
    };
  }

  const internalNetCents =
    input.internalGrossCents -
    input.internalRefundCents -
    input.internalChargebackCents -
    input.internalFeeCents;

  const provider = [
    input.providerGrossCents,
    input.providerRefundCents,
    input.providerChargebackCents,
    input.providerFeeCents,
  ];

  if (!provider.every((value) => value !== null && validMoney(value))) {
    return {
      status: "UNVERIFIED",
      internalNetCents,
      providerNetCents: null,
      deltaCents: null,
      evidenceIds: input.settlementEvidenceIds,
      reason: "PROVIDER_RECONCILIATION_MISSING",
    };
  }

  const providerNetCents =
    input.providerGrossCents! -
    input.providerRefundCents! -
    input.providerChargebackCents! -
    input.providerFeeCents!;

  const deltaCents = internalNetCents - providerNetCents;
  return {
    status: deltaCents === 0 ? "MATCH" : "MISMATCH",
    internalNetCents,
    providerNetCents,
    deltaCents,
    evidenceIds: input.settlementEvidenceIds,
    reason: deltaCents === 0 ? "RECONCILED" : "RECONCILIATION_DELTA",
  };
}
