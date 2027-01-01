import { createHash } from "node:crypto";

export type VerifiedEventType =
  | "PURCHASE_CONFIRMED"
  | "PAYMENT_AUTHORIZED"
  | "PAYMENT_SETTLED"
  | "REFUND_CONFIRMED"
  | "CHARGEBACK_CONFIRMED"
  | "CONTRACT_SIGNED"
  | "BOOKING_CONFIRMED";

export interface VerifiedEvent {
  readonly eventId: string;
  readonly provider: string;
  readonly eventType: VerifiedEventType;
  readonly externalEventId: string;
  readonly conversationId: string | null;
  readonly occurredAt: string;
  readonly receivedAt: string;
  readonly payloadHash: string;
  readonly previousHash: string | null;
  readonly eventHash: string;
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
  return createHash("sha256").update(JSON.stringify(canonicalize(value))).digest("hex");
}

export function hashEventPayload(payload: unknown): string {
  return hash(payload);
}

export function createVerifiedEvent(
  input: Omit<VerifiedEvent, "eventHash">,
): VerifiedEvent {
  if (!input.eventId || !input.provider || !input.externalEventId) {
    throw new Error("VERIFIED_EVENT_IDENTITY_REQUIRED");
  }
  if (!input.eventType) throw new Error("VERIFIED_EVENT_TYPE_REQUIRED");
  const eventHash = hash({
    eventId: input.eventId,
    provider: input.provider,
    eventType: input.eventType,
    externalEventId: input.externalEventId,
    conversationId: input.conversationId,
    occurredAt: input.occurredAt,
    receivedAt: input.receivedAt,
    payloadHash: input.payloadHash,
    previousHash: input.previousHash,
  });
  return Object.freeze({ ...input, eventHash });
}

export function eventIdempotencyKey(event: Pick<VerifiedEvent, "provider" | "externalEventId">): string {
  return `${event.provider}:${event.externalEventId}`;
}

export function verifyVerifiedEventChain(events: readonly VerifiedEvent[]): boolean {
  let previous: string | null = null;
  for (const event of events) {
    if (event.previousHash !== previous) return false;
    const expected = createVerifiedEvent({
      eventId: event.eventId,
      provider: event.provider,
      eventType: event.eventType,
      externalEventId: event.externalEventId,
      conversationId: event.conversationId,
      occurredAt: event.occurredAt,
      receivedAt: event.receivedAt,
      payloadHash: event.payloadHash,
      previousHash: event.previousHash,
    });
    if (expected.eventHash !== event.eventHash) return false;
    previous = event.eventHash;
  }
  return true;
}

export function rejectDuplicateExternalEvent(
  existing: readonly VerifiedEvent[],
  incoming: Pick<VerifiedEvent, "provider" | "externalEventId">,
): boolean {
  const key = eventIdempotencyKey(incoming);
  return existing.some((event) => eventIdempotencyKey(event) === key);
}
