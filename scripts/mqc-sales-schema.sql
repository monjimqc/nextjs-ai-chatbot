CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- MQC Sales Control Plane Ω durable side-effect boundary.
-- Apply once to the production PostgreSQL database before enabling LIVE mode.
-- Do NOT substitute an application-level check-then-insert for these constraints.

CREATE TABLE IF NOT EXISTS mqc_sales_webhook_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  external_event_id text NOT NULL,
  payload_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  UNIQUE (provider, external_event_id)
);

CREATE TABLE IF NOT EXISTS mqc_sales_tool_idempotency (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL UNIQUE,
  conversation_id uuid,
  capability_id text,
  request_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('STARTED', 'SUCCEEDED', 'FAILED')),
  response_json jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE IF NOT EXISTS mqc_sales_financial_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  external_event_id text NOT NULL,
  event_type text NOT NULL CHECK (
    event_type IN (
      'AUTHORIZED',
      'CAPTURED',
      'SETTLED',
      'REFUNDED',
      'CHARGEBACK'
    )
  ),
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0),
  currency text NOT NULL,
  payload_hash text NOT NULL,
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, external_event_id)
);

CREATE INDEX IF NOT EXISTS idx_mqc_sales_webhook_inbox_received
  ON mqc_sales_webhook_inbox (received_at);

CREATE INDEX IF NOT EXISTS idx_mqc_sales_financial_ledger_occurred
  ON mqc_sales_financial_ledger (occurred_at);
