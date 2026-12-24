"use client";

import {
  BrandIcon,
  type BrandIconName,
  formatTokenAmount,
  RowButton,
  SearchField,
  Sheet,
  Skeleton,
} from "@forwend/ui-web";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { PAY_COPY } from "@/features/pay/constants/pay-copy";
import { orderBlockchains, sendUnits } from "@/features/pay/lib/crosschain";
import type { CrossToken } from "@/features/pay/types/crosschain";
import { PoweredByNearIntents } from "@/shared/components/chains/near-intents";
import { StoredLogo } from "@/shared/components/chains/stored-logo";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import {
  BLOCKCHAIN_ICONS,
  CROSS_CHAIN_TARGET,
  CROSS_CHAIN_TOKEN_ICONS,
} from "@/shared/constants/chains";
import { STEP_IN } from "@/shared/constants/motion";
import { blockchainName, chainLogo, iconOf, tokenLogo } from "@/shared/lib/chains";
import { amountText } from "@/shared/lib/money";

const COPY = PAY_COPY.crossChain;

export interface CrossChainPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tokens: readonly CrossToken[] | undefined;
  due: bigint | undefined;
  dueDecimals: number;
  onPick: (token: CrossToken) => void;
}

const matches = (query: string, ...texts: string[]) =>
  texts.some((text) => text.toLowerCase().includes(query.trim().toLowerCase()));

const STEPS = { chains: "chains", tokens: "tokens" } as const;

export function CrossChainPicker({
  open,
  onOpenChange,
  tokens,
  due,
  dueDecimals,
  onPick,
}: CrossChainPickerProps) {
  const chains = useMemo(() => orderBlockchains((tokens ?? []).map((t) => t.blockchain)), [tokens]);
  const [chosen, setChosen] = useState<string>();
  const [step, setStep] = useState<(typeof STEPS)[keyof typeof STEPS]>(STEPS.chains);
  const back = useRef<HTMLButtonElement>(null);
  const chainList = useRef<HTMLUListElement>(null);
  const stepped = useRef(false);
  useEffect(() => {
    if (!stepped.current) return;
    stepped.current = false;
    const next =
      step === STEPS.tokens
        ? back.current
        : chainList.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!next?.offsetParent) return; // from 640px both lists show, so nothing was replaced
    // After a tap no ring may show: the list itself takes the focus.
    (byKeyboard.current ? next : next.closest("section"))?.focus({ preventScroll: true });
  }, [step]);
  const byKeyboard = useRef(false);
  const go = (next: typeof step, event: MouseEvent) => {
    stepped.current = true;
    byKeyboard.current = event.detail === 0;
    setStep(next);
  };
  const [chainQuery, setChainQuery] = useState("");
  const [tokenQuery, setTokenQuery] = useState("");
  const chain = chosen && chains.includes(chosen) ? chosen : chains[0];
  const shownChains = chains.filter((c) => matches(chainQuery, c, blockchainName(c)));
  const counts = useMemo(() => {
    const byChain = new Map<string, number>();
    for (const t of tokens ?? []) byChain.set(t.blockchain, (byChain.get(t.blockchain) ?? 0) + 1);
    return byChain;
  }, [tokens]);
  const minimumOver = (t: CrossToken) =>
    due !== undefined && t.minimum != null && BigInt(t.minimum) > due ? BigInt(t.minimum) : null;
  // A minimum shown short would invite too small a payment: it rounds up to the cent.
  const cent = 10n ** BigInt(Math.max(dueDecimals - 2, 0));
  const centsUp = (units: bigint) => ((units + cent - 1n) / cent) * cent;
  const usdc = (units: bigint) =>
    `${formatTokenAmount({ baseUnits: units, decimals: dueDecimals, fractionDigits: 2 })} ${CROSS_CHAIN_TARGET.symbol}`;
  const shownTokens = (tokens ?? [])
    .filter((t) =>
      tokenQuery
        ? matches(tokenQuery, t.symbol, blockchainName(t.blockchain))
        : t.blockchain === chain,
    )
    .sort((a, b) => Number(minimumOver(a) !== null) - Number(minimumOver(b) !== null));
  const tokensOnPhone = step === STEPS.tokens || tokenQuery !== "";
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={COPY.pickerTitle} size="lg">
      {tokens === undefined ? (
        <div aria-busy="true" className="pb-5">
          <span className="sr-only">{COPY.loadingTokens}</span>
          <div aria-hidden className="grid gap-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-5">
            <div className="flex flex-col gap-2">
              <Skeleton className="h-10 max-sm:hidden" />
              <div className="flex flex-col gap-0.5">
                {LOADING_ROWS.map((row) => (
                  <span
                    key={row}
                    className="flex min-h-12 items-center gap-3 px-2 py-2 sm:min-h-0 sm:gap-2"
                  >
                    <Skeleton className="size-6 rounded-pill" />
                    <LineSkeleton size="text-sm" className="w-28" />
                    <Skeleton className="ml-auto h-3 w-16 sm:hidden" />
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-col gap-2 max-sm:order-first">
              <Skeleton className="h-10 phone:h-11 phone:rounded-field" />
              <div className="max-sm:hidden">
                {LOADING_ROWS.map((row) => (
                  <span key={row} className="flex min-h-14 items-center gap-3 px-2">
                    <Skeleton className="size-6 rounded-pill" />
                    <span>
                      <LineSkeleton className="w-16" />
                      <LineSkeleton size="text-xs" className="w-24" />
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : tokens.length === 0 ? (
        <p className="pb-5 text-sm text-muted">{COPY.noTokens}</p>
      ) : (
        <div className="flex min-h-0 flex-col gap-3 pb-5">
          <div className="grid min-h-0 gap-3 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-5">
            <section
              aria-label={COPY.chains}
              tabIndex={-1}
              className={`flex min-w-0 flex-col gap-2 outline-none ${tokensOnPhone ? "max-sm:hidden" : ""}`}
            >
              <SearchField
                label={PAY_COPY.searchNetworks}
                placeholder={PAY_COPY.searchNetworks}
                value={chainQuery}
                onValueChange={setChainQuery}
                className="max-sm:hidden"
              />
              <ul
                ref={chainList}
                className={`flex flex-col gap-0.5 sm:max-h-80 sm:overflow-y-auto ${STEP_IN}`}
              >
                {shownChains.map((c) => (
                  <li key={c}>
                    <button
                      type="button"
                      aria-pressed={c === chain && !tokenQuery}
                      onClick={(event) => {
                        setChosen(c);
                        setTokenQuery("");
                        go(STEPS.tokens, event);
                      }}
                      className="flex min-h-12 w-full items-center gap-3 rounded-md px-2 py-2 text-left text-sm text-ink outline-none transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus sm:min-h-0 sm:gap-2 sm:aria-pressed:bg-surface-2"
                    >
                      <Mark
                        text={blockchainName(c)}
                        icon={iconOf(BLOCKCHAIN_ICONS, c)}
                        logo={chainLogo(c)}
                      />
                      <span className="min-w-0 flex-1 truncate">{blockchainName(c)}</span>
                      {/* A hint for the eye: the button's name stays the network's alone. */}
                      <span
                        aria-hidden
                        className="flex shrink-0 items-center gap-1 text-xs text-muted sm:hidden"
                      >
                        {COPY.tokenCount(counts.get(c) ?? 0)}
                        <ChevronRight aria-hidden className="size-[var(--fw-icon-sm)]" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section
              aria-label={
                tokenQuery ? PAY_COPY.searchTokens : COPY.tokensOn(blockchainName(chain ?? ""))
              }
              tabIndex={-1}
              className="flex min-w-0 flex-col gap-2 outline-none max-sm:order-first"
            >
              {step === STEPS.tokens && !tokenQuery ? (
                <button
                  ref={back}
                  type="button"
                  onClick={(event) => go(STEPS.chains, event)}
                  className="-ml-1 flex min-h-11 items-center gap-1.5 self-start rounded-sm pr-2 text-sm font-medium text-ink outline-none hover:text-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus sm:hidden"
                >
                  <ChevronLeft aria-hidden className="size-[var(--fw-icon-sm)] text-muted" />
                  <span className="sr-only">{COPY.backToChains}: </span>
                  <Mark
                    text={blockchainName(chain ?? "")}
                    icon={iconOf(BLOCKCHAIN_ICONS, chain ?? "")}
                    logo={chainLogo(chain ?? "")}
                  />
                  {blockchainName(chain ?? "")}
                </button>
              ) : null}
              <SearchField
                label={PAY_COPY.searchTokens}
                placeholder={PAY_COPY.searchTokens}
                value={tokenQuery}
                onValueChange={setTokenQuery}
              />
              {shownTokens.length === 0 ? (
                <p
                  className={`px-2 py-3 text-sm text-muted ${tokensOnPhone ? "" : "max-sm:hidden"}`}
                >
                  {PAY_COPY.noMatch}
                </p>
              ) : (
                <ul
                  key={tokenQuery ? "search" : chain}
                  className={`flex flex-col sm:max-h-80 sm:overflow-y-auto ${STEP_IN} ${tokensOnPhone ? "" : "max-sm:hidden"}`}
                >
                  {shownTokens.map((t) => {
                    const minimum = minimumOver(t);
                    return (
                      <li key={t.assetId}>
                        <RowButton
                          disabled={minimum !== null}
                          className="disabled:cursor-not-allowed disabled:text-muted disabled:hover:bg-transparent"
                          onClick={() => {
                            onPick(t);
                            onOpenChange(false);
                            setStep(STEPS.chains);
                            setTokenQuery("");
                            setChainQuery("");
                          }}
                        >
                          <Mark
                            text={t.symbol}
                            icon={iconOf(CROSS_CHAIN_TOKEN_ICONS, t.symbol)}
                            logo={tokenLogo(t.coingeckoId, t.symbol)}
                            greyed={minimum !== null}
                          />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate font-medium">{t.symbol}</span>
                            <span className="text-xs font-normal text-muted">
                              {blockchainName(t.blockchain)}
                            </span>
                            {minimum === null ? null : (
                              <span className="text-xs font-normal text-muted">
                                {COPY.needsAtLeast(usdc(centsUp(minimum)))}
                              </span>
                            )}
                          </span>
                          {minimum === null && t.estimate ? (
                            <span className="shrink-0 text-sm font-normal text-muted tabular-nums">
                              {COPY.estimate(
                                amountText(
                                  sendUnits(BigInt(t.estimate), t.decimals, Number(t.priceUsd)),
                                  t,
                                ),
                              )}
                            </span>
                          ) : null}
                        </RowButton>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
      <PoweredByNearIntents />
    </Sheet>
  );
}

const LOADING_ROWS = ["a", "b", "c", "d", "e", "f"] as const;

function Mark({
  text,
  icon,
  logo,
  greyed = false,
}: {
  text: string;
  icon: BrandIconName | undefined;
  logo?: string | null;
  greyed?: boolean;
}) {
  const dim = greyed ? "opacity-50 grayscale" : "";
  // Boxed: a RowButton puts a tile around a bare icon on phones, and a stored logo beside it has none.
  if (icon)
    return (
      <span className="shrink-0">
        <BrandIcon name={icon} className={`size-6 ${dim}`} />
      </span>
    );
  if (logo) return <StoredLogo src={logo} letter={text.slice(0, 1)} className={`size-6 ${dim}`} />;
  return (
    <span
      aria-hidden
      className="grid size-6 shrink-0 place-items-center rounded-pill bg-surface-2 text-xs font-medium text-muted"
    >
      {text.slice(0, 1)}
    </span>
  );
}
