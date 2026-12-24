import { hasChainBadge } from "@/shared/components/chains/chain-badge";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { chainName } from "@/shared/lib/chains";

/** A row's network after its name: only read aloud where the icon carries the logo. None means any network. */
export function NetworkWords({ chainId }: { chainId: number | undefined }) {
  if (chainId === undefined) return <span className="sr-only">, {MONEY_COPY.anyNetwork}</span>;
  return hasChainBadge(chainId) ? (
    <span className="sr-only">, {chainName(chainId)}</span>
  ) : (
    <span className="ml-1 font-normal text-muted"> {chainName(chainId)}</span>
  );
}
