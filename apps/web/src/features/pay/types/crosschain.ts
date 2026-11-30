import type { z } from "zod";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import type {
  crossPriceSchema,
  crossQuoteSchema,
  crossTokenSchema,
  crossTokensSchema,
} from "@/features/pay/schemas/crosschain";

export type CrossToken = z.infer<typeof crossTokenSchema>;
export type CrossTokens = z.infer<typeof crossTokensSchema>;
export type CrossPrice = z.infer<typeof crossPriceSchema>;
export type CrossQuote = z.infer<typeof crossQuoteSchema>;

export type CrossChain = NonNullable<PublicInvoice["crossChain"]>;
