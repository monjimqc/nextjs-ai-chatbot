import assert from "node:assert/strict";
import test from "node:test";
import { createPostgresWebhookStore } from "../lib/sales/durable-idempotency";

test("durable webhook adapter requires identity", async () => {
  const fakeSql = {
    begin: async () => {
      throw new Error("SHOULD_NOT_BEGIN");
    },
  } as never;

  const store = createPostgresWebhookStore(fakeSql);
  await assert.rejects(
    store.withWebhookIdempotency(
      { provider: "", externalEventId: "evt", payloadHash: "hash" },
      async () => true,
    ),
    /WEBHOOK_IDENTITY_REQUIRED/,
  );
});
