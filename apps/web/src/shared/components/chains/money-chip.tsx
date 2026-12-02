import { BrandIcon } from "@forwend/ui-web";
import { AssetIcon } from "@/shared/components/chains/asset-icon";
import { TOKEN_ICONS } from "@/shared/constants/chains";
import { chainName } from "@/shared/lib/chains";

export interface MoneyChipProps {
  chainId: number;
  symbol: string;
  /** The network's mark on the token's corner too, where several networks show side by side (AI agents). */
  chainBadge?: boolean;
}

/** What is sent or received, in one line: the token's mark, its symbol and its network (Send, Receive). */
export function MoneyChip({ chainId, symbol, chainBadge = false }: MoneyChipProps) {
  const icon = TOKEN_ICONS[symbol];
  return (
    <span className="inline-flex items-center gap-2 rounded-pill border border-line py-1 pr-3 pl-1 text-sm">
      {chainBadge ? (
        <span className="grid size-6 place-items-center">
          <AssetIcon chainId={chainId} symbol={symbol} />
        </span>
      ) : icon ? (
        <BrandIcon name={icon} className="size-6" />
      ) : (
        <span aria-hidden className="size-6 rounded-pill bg-surface-2" />
      )}
      <span className="font-medium text-ink">{symbol}</span>
      <span className="text-muted">{chainName(chainId)}</span>
    </span>
  );
}
