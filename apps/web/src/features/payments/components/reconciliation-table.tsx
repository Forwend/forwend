"use client";

import {
  Badge,
  cx,
  IconButton,
  Money,
  Skeleton,
  TABLE_HEAD_CLASSES,
  TABLE_ROW_COMPACT_CLASSES,
  TONES,
} from "@forwend/ui-web";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { PaymentAmount } from "@/features/payments/components/payment-amount";
import { TOTALS } from "@/features/payments/components/reconciliation-summary";
import { RECONCILIATION_COPY as COPY } from "@/features/payments/constants/payments-copy";
import {
  ASSET_STATES,
  type AssetState,
  assetState,
  type MoneyFlow,
  moneyFlow,
} from "@/features/payments/lib/reconciliation";
import type { ReconciliationAsset } from "@/features/payments/types/payments";
import { TokenMark } from "@/shared/components/chains/token-mark";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { chainName } from "@/shared/lib/chains";
import { exactDigits } from "@/shared/lib/money";

const ROW = cx(TABLE_ROW_COMPACT_CLASSES, "h-14");
const PHONE_HIDDEN = "max-md:hidden";
// A narrow row keeps what came in, then what was sent; the rest is in its details.
const COLUMN_CLASSES: Record<(typeof TOTALS)[number], string> = {
  received: "",
  sent: PHONE_HIDDEN,
  moving: "max-xl:hidden",
  held: "max-xl:hidden",
};

export interface ReconciliationTableProps {
  assets: readonly ReconciliationAsset[];
  showStore: boolean;
  openFirst: boolean; // the only row starts open: there is nothing to choose between
}

export function ReconciliationTable({ assets, showStore, openFirst }: ReconciliationTableProps) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{COPY.title}</caption>
        <Head showStore={showStore} />
        {assets.map((asset) => (
          <AssetRow
            key={`${asset.storeId}:${asset.chainId}:${asset.token}`}
            asset={asset}
            showStore={showStore}
            startOpen={openFirst}
          />
        ))}
      </table>
    </div>
  );
}

function Head({ showStore }: { showStore: boolean }) {
  return (
    <thead>
      <tr className={TABLE_HEAD_CLASSES}>
        <th scope="col">{COPY.columns.asset}</th>
        {showStore ? (
          <th scope="col" className="max-xl:hidden">
            {COPY.columns.store}
          </th>
        ) : null}
        <th scope="col" className={PHONE_HIDDEN}>
          {COPY.columns.status}
        </th>
        {TOTALS.map((part) => (
          <th key={part} scope="col" className={cx("text-right", COLUMN_CLASSES[part])}>
            {COPY.flow[part]}
          </th>
        ))}
        <th scope="col" className="w-12">
          <span className="sr-only">{COPY.expand}</span>
        </th>
      </tr>
    </thead>
  );
}

function AssetRow({
  asset,
  showStore,
  startOpen,
}: {
  asset: ReconciliationAsset;
  showStore: boolean;
  startOpen: boolean;
}) {
  const state = assetState(asset);
  const flow = moneyFlow(asset);
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  const said = notes(asset);
  return (
    <tbody className="border-line phone:border-0 [tbody+&]:border-t phone:[tbody+&]:border-0">
      <tr className={ROW}>
        <td>
          <span className="flex min-w-0 items-center gap-2">
            <TokenMark chainId={asset.chainId} symbol={asset.symbol} />
            {asset.livemode ? null : (
              <span className="max-sm:hidden">
                <Badge tone={TONES.neutral}>{COPY.testMode}</Badge>
              </span>
            )}
          </span>
          {state === ASSET_STATES.clear ? null : (
            <span className="mt-1 block text-xs phone:mt-0 phone:pl-12 phone:text-sm md:hidden">
              <State state={state} />
            </span>
          )}
        </td>
        {showStore ? (
          <td className="text-muted max-xl:hidden">{asset.storeName ?? COPY.profilePayments}</td>
        ) : null}
        <td className={PHONE_HIDDEN}>
          <State state={state} />
        </td>
        {TOTALS.map((part) => (
          <td
            key={part}
            className={cx(
              "text-right whitespace-nowrap tabular-nums",
              flow[part] === 0n ? "text-subtle" : "text-ink",
              COLUMN_CLASSES[part],
            )}
          >
            <PaymentAmount {...asset} className="justify-end" amount={flow[part].toString()} />
          </td>
        ))}
        <td className="text-right">
          <IconButton
            label={COPY.details(asset.symbol, chainName(asset.chainId))}
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((value) => !value)}
          >
            <ChevronDown
              aria-hidden
              className={cx(
                "size-[var(--fw-icon-sm)] transition-transform duration-[var(--fw-duration-fast)]",
                open && "rotate-180",
              )}
            />
          </IconButton>
        </td>
      </tr>
      <tr id={id} inert={!open}>
        <td colSpan={8} className="p-0">
          <div
            className={cx(
              "grid transition-[grid-template-rows] duration-[var(--fw-duration-base)] ease-[var(--fw-ease-out)] motion-reduce:transition-none",
              open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="flex flex-col gap-x-12 gap-y-5 border-t border-line bg-surface-2/50 px-4 py-5 phone:bg-transparent phone:pt-1 sm:px-5 lg:flex-row">
                <Statement asset={asset} flow={flow} />
                {said.length > 0 || showStore ? (
                  <div className="flex min-w-0 flex-col gap-2 text-sm lg:flex-1 lg:pt-1.5">
                    {showStore ? (
                      <p className="text-ink xl:hidden">
                        {asset.storeName ?? COPY.profilePayments}
                      </p>
                    ) : null}
                    {said.map((note) => (
                      <p key={note} className="max-w-prose text-muted">
                        {note}
                      </p>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </td>
      </tr>
    </tbody>
  );
}

const DOTS: Record<AssetState, string> = {
  [ASSET_STATES.review]: "bg-warning",
  [ASSET_STATES.delayed]: "bg-warning",
  [ASSET_STATES.checking]: "bg-subtle",
  [ASSET_STATES.confirming]: "bg-subtle",
  [ASSET_STATES.clear]: "bg-success",
};

function State({ state }: { state: AssetState }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink md:whitespace-nowrap">
      <span aria-hidden className={cx("size-2 shrink-0 rounded-pill", DOTS[state])} />
      {COPY.states[state]}
    </span>
  );
}

/** The period as a sum the reader can check: what came in, less what went out, is what is left. */
function Statement({ asset, flow }: { asset: ReconciliationAsset; flow: MoneyFlow }) {
  // One digit count for every line, or cut amounts would not add up on screen.
  const digits = Math.max(
    ...Object.values(flow).map((units) => exactDigits(units < 0n ? -units : units, asset.decimals)),
  );
  const line = (part: keyof MoneyFlow, sign: "" | "+" | "−", className?: string) => (
    <div className={cx("flex items-baseline justify-between gap-6 py-1.5", className)}>
      <dt>{COPY.flow[part]}</dt>
      <dd className="whitespace-nowrap text-ink tabular-nums">
        {sign && flow[part] !== 0n ? `${sign} ` : null}
        <Money
          baseUnits={flow[part]}
          decimals={asset.decimals}
          fractionDigits={digits}
          token={asset.symbol}
        />
      </dd>
    </div>
  );
  return (
    <dl className="w-full text-sm phone:text-base text-muted lg:max-w-md">
      {flow.start === 0n ? null : line("start", "")}
      {line("received", "+")}
      {flow.fees === 0n ? null : line("fees", "−")}
      {flow.returned === 0n ? null : line("returned", "−")}
      {line("sent", "−")}
      {line("left", "", "mt-1.5 border-t border-line-strong pt-3 font-medium text-ink")}
      {flow.moving === 0n ? null : line("moving", "", "pl-4")}
      {flow.held === 0n ? null : line("held", "", "pl-4")}
    </dl>
  );
}

function notes(a: ReconciliationAsset): string[] {
  const NOTES = COPY.notes;
  return [
    a.unbookedDeposits > 0 && NOTES.received(a.unbookedDeposits),
    a.unbookedOutflows > 0 && NOTES.sent(a.unbookedOutflows),
    a.unreconciledReceivers > 0 && NOTES.addresses(a.unreconciledReceivers),
    a.pendingDeposits > 0 && NOTES.pending(a.pendingDeposits),
    a.otherAssetMovements > 0 && NOTES.otherAssets(a.otherAssetMovements),
  ].filter((note) => note !== false);
}

export function ReconciliationSkeleton() {
  return (
    <table aria-hidden className="w-full text-sm">
      <Head showStore={false} />
      <tbody className="divide-y divide-line">
        {[0, 1, 2, 3].map((i) => (
          <tr key={i} className={ROW}>
            <td>
              <span className="flex items-center gap-3">
                <Skeleton className="size-9 shrink-0 rounded-pill" />
                <span>
                  <LineSkeleton className="w-12" />
                  <LineSkeleton size="text-xs" className="w-20" />
                </span>
              </span>
            </td>
            <td className={PHONE_HIDDEN}>
              <LineSkeleton className="w-16" />
            </td>
            {TOTALS.map((part) => (
              <td key={part} className={COLUMN_CLASSES[part]}>
                <LineSkeleton className="ml-auto w-16" />
              </td>
            ))}
            <td>
              <Skeleton className="ml-auto size-8" />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
