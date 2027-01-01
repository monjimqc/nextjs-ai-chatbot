import type { CustomerState, Stage } from "./policy-engine";
import type { SalesSignals } from "./signal-schema";

export type StateTransitionReason =
  | "QUALIFIED_INTENT"
  | "PURCHASE_VERIFIED"
  | "PAYMENT_VERIFIED"
  | "OBJECTION_DETECTED"
  | "NO_VERIFIED_EVENT"
  | "INVALID_TRANSITION";

export interface VerifiedFacts {
  readonly purchaseVerified: boolean;
  readonly paymentVerified: boolean;
  readonly contractSigned: boolean;
  readonly bookingVerified: boolean;
}

export interface StateTransition {
  readonly allowed: boolean;
  readonly from: Stage;
  readonly to: Stage;
  readonly reason: StateTransitionReason;
}

const transitionMatrix: Record<Stage, readonly Stage[]> = {
  attraction: ["attraction", "upsell", "downsell"],
  upsell: ["upsell", "continuity", "downsell"],
  downsell: ["downsell", "continuity"],
  continuity: ["continuity"],
};

export function transitionStage(
  current: Stage,
  signals: SalesSignals,
  facts: VerifiedFacts,
): StateTransition {
  if (signals.complianceFlag) {
    return { allowed: false, from: current, to: current, reason: "INVALID_TRANSITION" };
  }

  let target: Stage = current;

  if (current === "attraction" && signals.intentScore >= 0.75) {
    target = facts.purchaseVerified ? "upsell" : "attraction";
  }

  if (current === "upsell" && facts.paymentVerified) {
    target = "continuity";
  }

  if (
    current === "attraction" &&
    (signals.objectionType === "price" || signals.objectionType === "liquidity")
  ) {
    target = "downsell";
  }

  const allowed = transitionMatrix[current].includes(target);

  if (!allowed) {
    return { allowed: false, from: current, to: current, reason: "INVALID_TRANSITION" };
  }

  if (target !== current && target === "upsell") {
    return { allowed: true, from: current, to: target, reason: "PURCHASE_VERIFIED" };
  }

  if (target !== current && target === "downsell") {
    return { allowed: true, from: current, to: target, reason: "OBJECTION_DETECTED" };
  }

  if (target !== current && target === "continuity") {
    return { allowed: true, from: current, to: target, reason: "PAYMENT_VERIFIED" };
  }

  return {
    allowed: true,
    from: current,
    to: current,
    reason: facts.purchaseVerified || facts.paymentVerified
      ? "PURCHASE_VERIFIED"
      : "NO_VERIFIED_EVENT",
  };
}

export function applyVerifiedFacts(
  state: CustomerState,
  facts: VerifiedFacts,
): CustomerState {
  return Object.freeze({
    ...state,
    verifiedPurchase: facts.purchaseVerified,
    verifiedPayment: facts.paymentVerified,
  });
}
