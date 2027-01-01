export interface ExecutionBudgetPolicy {
  readonly maxActionCount: number;
  readonly maxPaymentIntentCents: number;
  readonly maxDiscountRatio: number;
}

export interface ExecutionBudgetSnapshot {
  readonly actionCount: number;
  readonly paymentIntentCents: number;
}

export type BudgetDecisionReason =
  | "ALLOW"
  | "ACTION_LIMIT_EXCEEDED"
  | "PAYMENT_LIMIT_EXCEEDED"
  | "DISCOUNT_LIMIT_EXCEEDED"
  | "INVALID_BUDGET";

export interface BudgetDecision {
  readonly allowed: boolean;
  readonly reason: BudgetDecisionReason;
}

export function authorizeBudget(
  policy: ExecutionBudgetPolicy,
  snapshot: ExecutionBudgetSnapshot,
  request: { readonly actionCount?: number; readonly paymentIntentCents?: number; readonly discountRatio?: number },
): BudgetDecision {
  const requestedActions = request.actionCount ?? 1;
  const requestedPayment = request.paymentIntentCents ?? 0;
  const requestedDiscount = request.discountRatio ?? 0;

  if (
    !Number.isSafeInteger(policy.maxActionCount) ||
    policy.maxActionCount < 0 ||
    !Number.isSafeInteger(policy.maxPaymentIntentCents) ||
    policy.maxPaymentIntentCents < 0 ||
    !Number.isFinite(policy.maxDiscountRatio) ||
    policy.maxDiscountRatio < 0 ||
    policy.maxDiscountRatio > 1 ||
    !Number.isSafeInteger(snapshot.actionCount) ||
    snapshot.actionCount < 0 ||
    !Number.isSafeInteger(snapshot.paymentIntentCents) ||
    snapshot.paymentIntentCents < 0 ||
    !Number.isSafeInteger(requestedActions) ||
    requestedActions < 0 ||
    !Number.isSafeInteger(requestedPayment) ||
    requestedPayment < 0 ||
    !Number.isFinite(requestedDiscount) ||
    requestedDiscount < 0 ||
    requestedDiscount > 1
  ) {
    return { allowed: false, reason: "INVALID_BUDGET" };
  }

  if (requestedDiscount > policy.maxDiscountRatio) {
    return { allowed: false, reason: "DISCOUNT_LIMIT_EXCEEDED" };
  }
  if (snapshot.actionCount + requestedActions > policy.maxActionCount) {
    return { allowed: false, reason: "ACTION_LIMIT_EXCEEDED" };
  }
  if (snapshot.paymentIntentCents + requestedPayment > policy.maxPaymentIntentCents) {
    return { allowed: false, reason: "PAYMENT_LIMIT_EXCEEDED" };
  }
  return { allowed: true, reason: "ALLOW" };
}
