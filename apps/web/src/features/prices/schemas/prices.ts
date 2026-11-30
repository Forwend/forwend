import { z } from "zod";
import { count, evmAddress, usdAmount } from "@/shared/schemas/api";

export const tokenPriceSchema = z.object({
  chainId: count,
  token: evmAddress,
  usd: usdAmount.nullable(), // exact decimal text; null without a price
});

export const pricesSchema = z.object({ prices: z.array(tokenPriceSchema) });
