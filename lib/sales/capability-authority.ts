import { createHmac, timingSafeEqual } from "node:crypto";

export type CapabilityScope =
  | "SEND_MESSAGE"
  | "CREATE_PAYMENT_INTENT"
  | "CREATE_BOOKING"
  | "UPDATE_CRM"
  | "OFFER_CONTINUITY";

export interface CapabilityClaims {
  readonly tokenVersion: "cap-v1";
  readonly capabilityId: string;
  readonly decisionId: string;
  readonly conversationId: string;
  readonly agentId: string;
  readonly policyVersion: string;
  readonly scope: CapabilityScope;
  readonly offerId: string | null;
  readonly maxDiscountRatio: number;
  readonly issuedAt: string;
  readonly expiresAt: string;
}

export interface CapabilityVerification {
  readonly valid: boolean;
  readonly reason:
    | "VALID"
    | "MALFORMED"
    | "SIGNATURE_MISMATCH"
    | "EXPIRED"
    | "NOT_YET_VALID"
    | "SCOPE_MISMATCH"
    | "CONVERSATION_MISMATCH"
    | "OFFER_MISMATCH";
  readonly claims: CapabilityClaims | null;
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

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(canonicalize(value))).toString("base64url");
}

function signature(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function issueCapability(
  claims: Omit<CapabilityClaims, "tokenVersion">,
  secret: string,
): string {
  if (!secret) throw new Error("CAPABILITY_SECRET_REQUIRED");
  if (!claims.capabilityId || !claims.decisionId || !claims.conversationId) {
    throw new Error("CAPABILITY_IDENTITY_REQUIRED");
  }
  if (!Number.isFinite(claims.maxDiscountRatio) || claims.maxDiscountRatio < 0 || claims.maxDiscountRatio > 1) {
    throw new Error("CAPABILITY_DISCOUNT_OUT_OF_RANGE");
  }
  const payload = encode({ tokenVersion: "cap-v1", ...claims });
  return `cap-v1.${payload}.${signature(payload, secret)}`;
}

export function verifyCapability(
  token: string,
  secret: string,
  expected: {
    scope?: CapabilityScope;
    conversationId?: string;
    offerId?: string | null;
    now?: Date;
  } = {},
): CapabilityVerification {
  if (!secret) return { valid: false, reason: "MALFORMED", claims: null };

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "cap-v1") {
    return { valid: false, reason: "MALFORMED", claims: null };
  }

  const [version, payload, provided] = parts;
  const expectedSignature = signature(payload, secret);
  const a = Buffer.from(provided);
  const b = Buffer.from(expectedSignature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { valid: false, reason: "SIGNATURE_MISMATCH", claims: null };
  }

  let claims: CapabilityClaims;
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as CapabilityClaims;
    if (parsed.tokenVersion !== version || parsed.tokenVersion !== "cap-v1") {
      return { valid: false, reason: "MALFORMED", claims: null };
    }
    if (
      !parsed.capabilityId ||
      !parsed.decisionId ||
      !parsed.conversationId ||
      !parsed.agentId ||
      !parsed.policyVersion ||
      !["SEND_MESSAGE","CREATE_PAYMENT_INTENT","CREATE_BOOKING","UPDATE_CRM","OFFER_CONTINUITY"].includes(parsed.scope) ||
      !Number.isFinite(parsed.maxDiscountRatio) ||
      parsed.maxDiscountRatio < 0 ||
      parsed.maxDiscountRatio > 1
    ) {
      return { valid: false, reason: "MALFORMED", claims: null };
    }
    claims = parsed;
  } catch {
    return { valid: false, reason: "MALFORMED", claims: null };
  }

  const now = (expected.now ?? new Date()).getTime();
  const issuedAt = Date.parse(claims.issuedAt);
  const expiresAt = Date.parse(claims.expiresAt);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || expiresAt <= issuedAt) {
    return { valid: false, reason: "MALFORMED", claims: null };
  }
  if (now < issuedAt) return { valid: false, reason: "NOT_YET_VALID", claims: null };
  if (now >= expiresAt) return { valid: false, reason: "EXPIRED", claims: null };

  if (expected.scope && claims.scope !== expected.scope) {
    return { valid: false, reason: "SCOPE_MISMATCH", claims: null };
  }
  if (expected.conversationId && claims.conversationId !== expected.conversationId) {
    return { valid: false, reason: "CONVERSATION_MISMATCH", claims: null };
  }
  if (expected.offerId !== undefined && claims.offerId !== expected.offerId) {
    return { valid: false, reason: "OFFER_MISMATCH", claims: null };
  }

  return { valid: true, reason: "VALID", claims };
}
