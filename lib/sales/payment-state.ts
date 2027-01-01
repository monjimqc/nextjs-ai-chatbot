export const PAYMENT_STATES = [
  "INTENT",
  "AUTHORIZED",
  "CAPTURED",
  "SETTLED",
  "REFUNDED",
  "CHARGEBACK",
] as const;

export type PaymentState = (typeof PAYMENT_STATES)[number];

export type PaymentTransitionReason =
  | "VALID_TRANSITION"
  | "INVALID_TRANSITION"
  | "DUPLICATE_STATE";

export interface PaymentTransition {
  readonly allowed: boolean;
  readonly from: PaymentState;
  readonly to: PaymentState;
  readonly reason: PaymentTransitionReason;
}

const transitions: Record<PaymentState, readonly PaymentState[]> = {
  INTENT: ["INTENT", "AUTHORIZED", "CAPTURED"],
  AUTHORIZED: ["AUTHORIZED", "CAPTURED"],
  CAPTURED: ["CAPTURED", "SETTLED"],
  SETTLED: ["SETTLED", "REFUNDED", "CHARGEBACK"],
  REFUNDED: ["REFUNDED"],
  CHARGEBACK: ["CHARGEBACK"],
};

export function transitionPayment(
  current: PaymentState,
  next: PaymentState,
): PaymentTransition {
  if (current === next) {
    return { allowed: true, from: current, to: next, reason: "DUPLICATE_STATE" };
  }
  const allowed = transitions[current].includes(next);
  return {
    allowed,
    from: current,
    to: allowed ? next : current,
    reason: allowed ? "VALID_TRANSITION" : "INVALID_TRANSITION",
  };
}

export interface PaymentRecord {
  readonly paymentId: string;
  readonly provider: string;
  readonly currency: string;
  readonly amountCents: number;
  readonly state: PaymentState;
  readonly externalEventId: string;
  readonly updatedAt: string;
}

export function assertPaymentRecord(record: PaymentRecord): void {
  if (!record.paymentId || !record.provider || !record.currency || !record.externalEventId) {
    throw new Error("PAYMENT_IDENTITY_REQUIRED");
  }
  if (!Number.isSafeInteger(record.amountCents) || record.amountCents <= 0) {
    throw new Error("PAYMENT_AMOUNT_INVALID");
  }
}
