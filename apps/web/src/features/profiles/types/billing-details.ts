import type { z } from "zod";
import type { billingDetailsBodySchema } from "@/features/profiles/schemas/profiles";

export type BillingDetailsBody = z.infer<typeof billingDetailsBodySchema>;
