import { createHmac, timingSafeEqual } from "node:crypto";

export type WebhookVerificationReason =
  | "VALID"
  | "MALFORMED"
  | "MISSING_SIGNATURE"
  | "INVALID_TIMESTAMP"
  | "REPLAY_WINDOW_EXCEEDED"
  | "SIGNATURE_MISMATCH";

export interface WebhookVerification {
  readonly valid: boolean;
  readonly reason: WebhookVerificationReason;
  readonly timestamp: number | null;
}

function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signWebhook(rawBody: string, timestamp: number, secret: string): string {
  if (!secret) throw new Error("WEBHOOK_SECRET_REQUIRED");
  if (!Number.isInteger(timestamp) || timestamp <= 0) throw new Error("INVALID_TIMESTAMP");
  return createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
}

export function verifyWebhook(
  rawBody: string,
  signature: string | null | undefined,
  secret: string,
  options: { readonly now?: number; readonly toleranceSeconds?: number } = {},
): WebhookVerification {
  if (!secret) return { valid: false, reason: "MALFORMED", timestamp: null };
  if (!signature) return { valid: false, reason: "MISSING_SIGNATURE", timestamp: null };

  const match = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(signature.trim());
  if (!match) return { valid: false, reason: "MALFORMED", timestamp: null };

  const timestamp = Number(match[1]);
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const tolerance = options.toleranceSeconds ?? 300;

  if (!Number.isSafeInteger(timestamp) || !Number.isSafeInteger(now)) {
    return { valid: false, reason: "INVALID_TIMESTAMP", timestamp: null };
  }
  if (Math.abs(now - timestamp) > tolerance) {
    return { valid: false, reason: "REPLAY_WINDOW_EXCEEDED", timestamp };
  }

  const expected = signWebhook(rawBody, timestamp, secret);
  if (!safeEqualHex(expected, match[2])) {
    return { valid: false, reason: "SIGNATURE_MISMATCH", timestamp };
  }

  return { valid: true, reason: "VALID", timestamp };
}
