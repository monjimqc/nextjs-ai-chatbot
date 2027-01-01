import postgres from "postgres";

export type InboxResult = "ACQUIRED" | "DUPLICATE";

export interface DurableWebhookInput {
  readonly provider: string;
  readonly externalEventId: string;
  readonly payloadHash: string;
  readonly receivedAt?: Date;
}

export interface DurableWebhookHandle {
  readonly result: InboxResult;
  readonly inboxId: string | null;
}

export interface DurableWebhookStore {
  withWebhookIdempotency<T>(
    input: DurableWebhookInput,
    effect: (tx: postgres.TransactionSql) => Promise<T>,
  ): Promise<{ readonly handle: DurableWebhookHandle; readonly value: T | null }>;
}

/**
 * Production adapter.
 *
 * The inbox row and the business effect must commit in the same PostgreSQL
 * transaction. The UNIQUE(provider, external_event_id) constraint is the
 * concurrency boundary; application-level "check then insert" is forbidden.
 */
export function createPostgresWebhookStore(
  sql: postgres.Sql,
): DurableWebhookStore {
  return {
    async withWebhookIdempotency(input, effect) {
      if (!input.provider || !input.externalEventId || !input.payloadHash) {
        throw new Error("WEBHOOK_IDENTITY_REQUIRED");
      }

      return sql.begin(async (tx) => {
        const rows = await tx<
          { id: string }[]
        >`
          INSERT INTO mqc_sales_webhook_inbox
            (provider, external_event_id, payload_hash, received_at)
          VALUES
            (${input.provider}, ${input.externalEventId}, ${input.payloadHash}, ${input.receivedAt ?? new Date()})
          ON CONFLICT (provider, external_event_id) DO NOTHING
          RETURNING id
        `;

        if (rows.length === 0) {
          return {
            handle: { result: "DUPLICATE" as const, inboxId: null },
            value: null,
          };
        }

        const value = await effect(tx);
        return {
          handle: { result: "ACQUIRED" as const, inboxId: rows[0].id },
          value,
        };
      });
    },
  };
}
