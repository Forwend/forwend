import { useRecheckInvoiceMutation } from "@/features/invoices/api/invoices-api";
import { recheckKey } from "@/features/invoices/hooks/use-check-status";
import { PAY_STATES } from "@/features/pay/constants/pay";
import type { PayStatus } from "@/features/pay/types/pay";

export function useFoundCheck(
  linkToken: string,
  pay: PayStatus,
): { missing: bigint; optionId: string | null } {
  const [, { data: recheck }] = useRecheckInvoiceMutation({ fixedCacheKey: recheckKey(linkToken) });
  const missing = BigInt(recheck?.onChain ?? "0") - BigInt(recheck?.recorded ?? "0");
  if (pay.state === PAY_STATES.waiting && recheck?.rescanning && missing > 0n) {
    return { missing, optionId: recheck.optionId ?? null };
  }
  return { missing: 0n, optionId: null };
}

export function useFound(linkToken: string, pay: PayStatus): bigint {
  return useFoundCheck(linkToken, pay).missing;
}
