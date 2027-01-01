import { z } from "zod";

export const objectionSchema = z.enum([
  "none",
  "price",
  "liquidity",
  "trust",
  "authority",
  "timing",
]);

export const channelTypeSchema = z.enum([
  "high_touch_call",
  "async_chat",
]);

export const signalSchema = z.object({
  intentScore: z.number().min(0).max(1),
  objectionType: objectionSchema,
  channelType: channelTypeSchema,
  complianceFlag: z.boolean(),
  requestedAction: z.enum([
    "information",
    "purchase",
    "lower_initial_payment",
    "discount",
    "refund",
    "continuity",
    "human_help",
  ]),
  evidenceSpans: z.array(z.string().min(1)).max(20),
}).strict();

export type SalesSignals = z.infer<typeof signalSchema>;

export function parseSalesSignals(input: unknown): SalesSignals {
  return signalSchema.parse(input);
}
