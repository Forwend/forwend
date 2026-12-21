import {
  BLOCKCHAIN_EXPLORERS,
  BLOCKCHAIN_NAMES,
  CHAINS,
  CROSS_CHAIN_STATUSES,
  CROSS_CHAIN_TARGET,
} from "@/shared/constants/chains";
import { CHAIN_LOGOS, TOKEN_LOGOS } from "@/shared/constants/logos";
import { matchesWords } from "@/shared/lib/search";

export function chainName(chainId: number): string {
  return CHAINS[chainId]?.name ?? `Chain ${chainId}`;
}

/** A token's identity: its chain and contract, in any letter case. */
export function tokenKey(t: { chainId: number; token: string }): string {
  return `${t.chainId}:${t.token.toLowerCase()}`;
}

/** An empty result stays empty: disabled tokens never come back. */
export function tokensOn<T extends { chainId: number; token: string }>(
  tokens: readonly T[],
  off: readonly { chainId: number; token: string }[],
): readonly T[] {
  return tokens.filter(
    (t) => !off.some((o) => o.chainId === t.chainId && o.token === t.token.toLowerCase()),
  );
}

/** Token lists get a search past a handful: a profile can have hundreds of tokens on. */
export const TOKEN_SEARCH_FROM = 10;

/** A token search matches its symbol or its network's name, so "usdc base" finds USDC on Base. */
export function tokenMatches(t: { symbol: string; chainId: number }, query: string): boolean {
  return matchesWords(`${t.symbol} ${chainName(t.chainId)}`, query);
}

export function lookalikeOf(chainId: number, symbol: string): string | undefined {
  return CHAINS[chainId]?.lookalikes?.[symbol];
}

const TX_HASH = /^0x[0-9a-fA-F]{64}$/;

export function addressLink(
  chainId: number,
  address: string,
): { name: string; href: string } | null {
  const explorer = CHAINS[chainId]?.explorer;
  if (!explorer || !/^0x[0-9a-fA-F]{40}$/.test(address)) return null;
  return { name: explorer.name, href: `${explorer.url}/address/${address}` };
}

export function txLink(chainId: number, txHash: string): { name: string; href: string } | null {
  const explorer = CHAINS[chainId]?.explorer;
  if (!explorer || !TX_HASH.test(txHash)) return null;
  return { name: explorer.name, href: `${explorer.url}/tx/${txHash}` };
}

/** NEAR Intents 1Click's name of a chain as payers know it: "tron" is Tron. */
export function blockchainName(blockchain: string): string {
  return BLOCKCHAIN_NAMES[blockchain] ?? blockchain.toUpperCase();
}

/** 1Click returned the money, or will, so the invoice can be paid again; a short deposit has not ended. */
export function crossChainEnded(c: { status: string }): boolean {
  return c.status === CROSS_CHAIN_STATUSES.refunded || c.status === CROSS_CHAIN_STATUSES.failed;
}

const CROSS_CHAIN_ACTIVE: ReadonlySet<string> = new Set([
  CROSS_CHAIN_STATUSES.pending,
  CROSS_CHAIN_STATUSES.knownDeposit,
  CROSS_CHAIN_STATUSES.incomplete,
  CROSS_CHAIN_STATUSES.processing,
]);

/** 1Click has not finished converting or returning this quote yet. */
export function crossChainActive(c?: { status: string } | null): boolean {
  return Boolean(c && CROSS_CHAIN_ACTIVE.has(c.status));
}

/** 1Click is active or reported SUCCESS (USDC may still be arriving on Base). */
export function crossChainMoving(c?: { status: string } | null): boolean {
  return crossChainActive(c) || c?.status === CROSS_CHAIN_STATUSES.success;
}

const CROSS_CHAIN_REFUND_WINDOW_MS = 60 * 60_000;

/** Overpaid SUCCESS quote still waiting for 1Click to report the origin-chain refund (matches backend 1h trackAfter). */
export function crossChainRefundPending(
  c:
    | {
        status: string;
        deposited: string | null;
        amountIn: string;
        refunded: string | null;
        convertedAt: string | null;
      }
    | null
    | undefined,
  now = Date.now(),
): boolean {
  if (!c || c.status !== CROSS_CHAIN_STATUSES.success || !c.convertedAt) return false;
  if (BigInt(c.refunded ?? "0") > 0n) return false;
  if (BigInt(c.deposited ?? "0") <= BigInt(c.amountIn)) return false;
  const converted = Date.parse(c.convertedAt);
  return Number.isFinite(converted) && now - converted < CROSS_CHAIN_REFUND_WINDOW_MS;
}

/** The option a cross-chain payment delivers to. */
export function isCrossChainTarget(o: { chainId: number; token: string } | undefined): boolean {
  return (
    o?.chainId === CROSS_CHAIN_TARGET.chainId && o.token.toLowerCase() === CROSS_CHAIN_TARGET.token
  );
}

/** No money recorded yet, or recorded on 1Click's option; otherwise 1Click's USDC is held for the customer. */
export function crossChainOptionRecorded(x: {
  optionLocked: boolean;
  optionId: string;
  options: readonly { optionId: string; chainId: number; token: string }[];
}): boolean {
  return !x.optionLocked || isCrossChainTarget(x.options.find((o) => o.optionId === x.optionId));
}

/** A transaction on a chain 1Click names: a known explorer's link, else 1Click's own https one; null for neither. */
export function blockchainTxLink(
  blockchain: string,
  tx: { hash: string; explorerUrl?: string },
): { name: string; href: string } | null {
  const explorer = Object.hasOwn(BLOCKCHAIN_EXPLORERS, blockchain)
    ? BLOCKCHAIN_EXPLORERS[blockchain]
    : undefined;
  if (explorer && /^[0-9A-Za-z]{16,128}$/.test(tx.hash))
    return { name: explorer.name, href: explorer.url + tx.hash };
  return tx.explorerUrl?.startsWith("https://")
    ? { name: blockchainName(blockchain), href: tx.explorerUrl }
    : null;
}

interface CrossChainTx {
  hash: string;
  explorerUrl?: string;
}

/** Lowercased tx hashes already observed on Base for an invoice or payment. */
export function baseDepositHashes(deposits: readonly { txHash: string }[]): Set<string> {
  return new Set(deposits.map((d) => d.txHash.toLowerCase()));
}

/** The Base delivery tx from 1Click's destinationTxs, never mislinking an origin-chain refund tx on Basescan. */
export function crossChainDeliveryTx(
  crossChain: { status: string; destinationTxs: readonly CrossChainTx[] },
  baseHashes: ReadonlySet<string>,
): CrossChainTx | undefined {
  if (crossChain.status !== CROSS_CHAIN_STATUSES.success) return undefined;
  const matched = crossChain.destinationTxs.find((t) => baseHashes.has(t.hash.toLowerCase()));
  if (matched) return matched;
  const baseExplorer = CHAINS[CROSS_CHAIN_TARGET.chainId]?.explorer?.url;
  if (baseExplorer) {
    const byUrl = crossChain.destinationTxs.find((t) => t.explorerUrl?.startsWith(baseExplorer));
    if (byUrl && TX_HASH.test(byUrl.hash)) return byUrl;
  }
  const evmTxs = crossChain.destinationTxs.filter((t) => TX_HASH.test(t.hash));
  return evmTxs.length === 1 ? evmTxs[0] : undefined;
}

/**
 * The origin-chain refund tx 1Click reports in destinationTxs, when unambiguously identifiable.
 * On SUCCESS with a partial refund, 1Click lists the origin-chain refund alongside the Base delivery tx;
 * only return it once the Base tx is matched and leaves exactly one other tx.
 */
export function crossChainRefundTx(
  crossChain: {
    status: string;
    refunded: string | null;
    destinationTxs: readonly CrossChainTx[];
  },
  baseHashes: ReadonlySet<string>,
): CrossChainTx | null {
  if (!crossChain.refunded || BigInt(crossChain.refunded) <= 0n) return null;
  if (crossChain.status === CROSS_CHAIN_STATUSES.refunded) {
    return crossChain.destinationTxs.length === 1 && baseHashes.size === 0
      ? (crossChain.destinationTxs[0] ?? null)
      : null;
  }
  if (crossChain.status === CROSS_CHAIN_STATUSES.success) {
    if (baseHashes.size === 0) return null;
    const other = crossChain.destinationTxs.filter((t) => !baseHashes.has(t.hash.toLowerCase()));
    return other.length === 1 && other.length < crossChain.destinationTxs.length
      ? (other[0] ?? null)
      : null;
  }
  return null;
}

/** A map's own entry for a name from outside data: "constructor" must not find Object's own property. */
export function iconOf<T>(icons: Readonly<Record<string, T>>, name: string): T | undefined {
  return Object.hasOwn(icons, name) ? icons[name] : undefined;
}

const TOKEN_LOGO_BY_SYMBOL: Readonly<Record<string, string>> = {
  usdt0: "usdt0",
  "usd₮0": "usdt0",
  usdt: "tether",
  usdc: "usd-coin",
  "usdc.e": "usd-coin",
  usdce: "usd-coin",
  usde: "ethena-usde",
  usd1: "usd1-wlfi",
  usdg: "global-dollar",
  weth: "ethereum",
  wbtc: "wrapped-bitcoin",
  cbbtc: "coinbase-wrapped-btc",
  wsteth: "wrapped-steth",
  wnear: "wrapped-near",
  stnear: "staked-near",
  xaut: "tether-gold",
  link: "chainlink",
  uni: "uniswap",
  xrp: "ripple",
  ton: "the-open-network",
  doge: "dogecoin",
  ltc: "litecoin",
  ada: "cardano",
  bch: "bitcoin-cash",
  xlm: "stellar",
  zec: "zcash",
  apt: "aptos",
  strk: "starknet",
  shib: "shiba-inu",
  gno: "gnosis",
  bera: "berachain-bera",
  eure: "monerium-eur-money-2",
  gbpe: "monerium-gbp-emoney",
  pengu: "pudgy-penguins",
  trump: "official-trump",
  brett: "based-brett",
  wif: "dogwifcoin",
  bome: "book-of-meme",
  spx: "spx6900",
  knc: "kyber-network-crystal",
  cow: "cow-protocol",
  vvv: "venice-token",
  sweat: "sweatcoin",
};

/** The logo file the web ships for a token, by CoinGecko id or symbol fallback; null without one. */
export function tokenLogo(
  coingeckoId: string | null | undefined,
  symbol?: string | null,
): string | null {
  if (coingeckoId && TOKEN_LOGOS.has(coingeckoId)) return `/logos/tokens/${coingeckoId}.webp`;
  if (!symbol) return null;
  const key = symbol.trim().toLowerCase();
  const id = Object.hasOwn(TOKEN_LOGO_BY_SYMBOL, key) ? TOKEN_LOGO_BY_SYMBOL[key] : key;
  return id && TOKEN_LOGOS.has(id) ? `/logos/tokens/${id}.webp` : null;
}

/** The logo file the web ships for a network 1Click names, where Forwend draws none itself; null without one. */
export function chainLogo(blockchain: string): string | null {
  return CHAIN_LOGOS.has(blockchain) ? `/logos/chains/${blockchain}.webp` : null;
}
