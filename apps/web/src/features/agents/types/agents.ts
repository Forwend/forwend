import type { z } from "zod";
import type {
  agentPaymentSchema,
  agentPaymentsPageSchema,
  agentSummarySchema,
  x402RequiredSchema,
  x402RequirementsSchema,
} from "@/features/agents/schemas/agents";

export type X402Requirements = z.infer<typeof x402RequirementsSchema>;
export type X402Required = z.infer<typeof x402RequiredSchema>;
export type AgentPayment = z.infer<typeof agentPaymentSchema>;
export type AgentPaymentsPage = z.infer<typeof agentPaymentsPageSchema>;
export type AgentSummary = z.infer<typeof agentSummarySchema>;
export type AgentTotals = AgentSummary["periods"][number]["amounts"];
