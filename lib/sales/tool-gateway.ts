import type { CapabilityScope } from "./capability-authority";
import { authorizeExecution } from "./execution-guard";
import { authorizeBudget, type ExecutionBudgetPolicy, type ExecutionBudgetSnapshot } from "./execution-budget";

export type GatewayMode = "FAIL_CLOSED" | "SHADOW" | "LIVE";

export interface ToolExecutionContext {
  readonly capabilityToken: string;
  readonly requiredScope: CapabilityScope;
  readonly conversationId: string;
  readonly offerId: string | null;
  readonly requestedDiscountRatio: number;
  readonly idempotencyKey: string;
  readonly now?: Date;
  readonly budgetPolicy: ExecutionBudgetPolicy;
  readonly budgetSnapshot: ExecutionBudgetSnapshot;
}

export interface ToolAdapter<TRequest, TResult> {
  execute(request: TRequest, idempotencyKey: string): Promise<TResult>;
}

export interface GatewayResult<TResult> {
  readonly executed: boolean;
  readonly reason:
    | "AUTHORIZED"
    | "SHADOW_ONLY"
    | "FAIL_CLOSED"
    | "CAPABILITY_INVALID"
    | "DISCOUNT_EXCEEDS_CAP"
    | "INVALID_DISCOUNT"
    | "BUDGET_BLOCKED"
    | "IDEMPOTENCY_KEY_REQUIRED";
  readonly result: TResult | null;
}

export async function executeThroughGateway<TRequest, TResult>(
  mode: GatewayMode,
  context: ToolExecutionContext,
  secret: string,
  adapter: ToolAdapter<TRequest, TResult>,
  request: TRequest,
): Promise<GatewayResult<TResult>> {
  if (!context.idempotencyKey.trim()) {
    return { executed: false, reason: "IDEMPOTENCY_KEY_REQUIRED", result: null };
  }

  const authorization = authorizeExecution({
    capabilityToken: context.capabilityToken,
    requiredScope: context.requiredScope,
    conversationId: context.conversationId,
    offerId: context.offerId,
    requestedDiscountRatio: context.requestedDiscountRatio,
    now: context.now,
  }, secret);

  if (!authorization.allowed) {
    return { executed: false, reason: authorization.reason, result: null };
  }

  const budget = authorizeBudget(context.budgetPolicy, context.budgetSnapshot, {
    discountRatio: context.requestedDiscountRatio,
    paymentIntentCents: 0,
  });
  if (!budget.allowed) {
    return { executed: false, reason: "BUDGET_BLOCKED", result: null };
  }

  if (mode === "FAIL_CLOSED") {
    return { executed: false, reason: "FAIL_CLOSED", result: null };
  }
  if (mode === "SHADOW") {
    return { executed: false, reason: "SHADOW_ONLY", result: null };
  }

  const result = await adapter.execute(request, context.idempotencyKey);
  return { executed: true, reason: "AUTHORIZED", result };
}
