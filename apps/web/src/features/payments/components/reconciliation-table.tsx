"use client";

import {
  cx,
  IconButton,
  Money,
  Skeleton,
  TABLE_HEAD_CLASSES,
  TABLE_ROW_COMPACT_CLASSES,
} from "@forwend/ui-web";
import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { ReconciliationSum } from "@/features/payments/components/reconciliation-sum";
import { RECONCILIATION_COPY as COPY } from "@/features/payments/constants/payments-copy";
import {
  ASSET_STATES,
  type AssetState,
  assetState,
  moneyFlow,
} from "@/features/payments/lib/reconciliation";
import type { ReconciliationAsset } from "@/features/payments/types/payments";
import { TokenMark } from "@/shared/components/chains/token-mark";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { chainName } from "@/shared/lib/chains";
import { amountText, exactDigits, shortDigits } from "@/shared/lib/money";

const ROW = cx(TABLE_ROW_COMPACT_CLASSES, "h-14");
const PHONE_HIDDEN = "max-md:hidden";
const COLUMNS = ["received", "fees", "moving", "held", "sent"] as const;
type Column = (typeof COLUMNS)[number];
// A narrow row keeps what was sent, then what came in; the rest is in its details.
const COLUMN_CLASSES: Record<Column, string> = {
  received: PHONE_HIDDEN,
  fees: "max-xl:hidden",
  moving: "max-xl:hidden",
  held: "max-xl:hidden",
  sent: "",
};
const LOADING: readonly Column[] = ["received", "fees", "sent"];

export interface ReconciliationTableProps {
  assets: readonly ReconciliationAsset[];
  showStore: boolean;
}

export function ReconciliationTable({ assets, showStore }: ReconciliationTableProps) {
  // A column shows only when some row has something to say in it.
  const flows = assets.map(moneyFlow);
  const columns = COLUMNS.filter(
    (part) => LOADING.includes(part) || flows.some((flow) => flow[part] !== 0n),
  );
  const showState = assets.some((a) => assetState(a) !== ASSET_STATES.clear);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{COPY.title}</caption>
        <Head columns={columns} showStore={showStore} showState={showState} />
        {assets.map((asset) => (
          <AssetRow
            key={`${asset.storeId}:${asset.chainId}:${asset.token}`}
            asset={asset}
            columns={columns}
            showStore={showStore}
            showState={showState}
          />
        ))}
      </table>
    </div>
  );
}

interface Shown {
  columns: readonly Column[];
  showStore: boolean;
  showState: boolean;
}

function Head({ columns, showStore, showState }: Shown) {
  return (
    <thead>
      <tr className={TABLE_HEAD_CLASSES}>
        <th scope="col">{COPY.columns.asset}</th>
        {showStore ? (
          <th scope="col" className="max-xl:hidden">
            {COPY.columns.store}
          </th>
        ) : null}
        {showState ? (
          <th scope="col" className={PHONE_HIDDEN}>
            {COPY.columns.status}
          </th>
        ) : null}
        {columns.map((part) => (
          <th
            key={part}
            scope="col"
            className={cx("text-right phone:px-1! phone:whitespace-normal!", COLUMN_CLASSES[part])}
          >
            {COPY.flow[part]}
          </th>
        ))}
        <th scope="col" className="w-12 phone:pl-1!">
          <span className="sr-only">{COPY.expand}</span>
        </th>
      </tr>
    </thead>
  );
}

function AssetRow({
  asset,
  columns,
  showStore,
  showState,
}: Shown & { asset: ReconciliationAsset }) {
  const state = assetState(asset);
  const flow = moneyFlow(asset);
  const [open, setOpen] = useState(false);
  const id = useId();
  const said = notes(asset).length > 0;
  return (
    <tbody className="border-line phone:border-0 [tbody+&]:border-t phone:[tbody+&]:border-0">
      <tr className={ROW}>
        <td className="phone:pr-1!">
          <TokenMark chainId={asset.chainId} symbol={asset.symbol} />
          {state === ASSET_STATES.clear ? null : (
            <span className="mt-1 block text-xs phone:mt-0 phone:pl-12 phone:text-sm md:hidden">
              <State state={state} />
            </span>
          )}
        </td>
        {showStore ? (
          <td className="text-muted max-xl:hidden">{asset.storeName ?? COPY.profilePayments}</td>
        ) : null}
        {showState ? (
          <td className={PHONE_HIDDEN}>
            <State state={state} />
          </td>
        ) : null}
        {columns.map((part) => (
          <td
            key={part}
            className={cx(
              "text-right whitespace-nowrap tabular-nums phone:px-1!",
              flow[part] === 0n ? "text-subtle" : "text-ink",
              COLUMN_CLASSES[part],
            )}
          >
            <Money
              baseUnits={flow[part]}
              decimals={asset.decimals}
              fractionDigits={shortDigits(flow[part], asset.decimals)}
              title={amountText(flow[part], asset)}
              nowrap
            />
          </td>
        ))}
        <td className="text-right phone:pl-1!">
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
        <td colSpan={columns.length + 4} className="p-0">
          <div
            className={cx(
              "grid transition-[grid-template-rows] duration-[var(--fw-duration-base)] ease-[var(--fw-ease-out)] motion-reduce:transition-none",
              open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
            )}
          >
            <div className="min-h-0 overflow-hidden">
              <div className="border-t border-line">
                <AssetSum asset={asset} />
                {said || showStore ? (
                  <div
                    className={cx(
                      "flex flex-col gap-1 border-line px-4 py-3 sm:px-5 xl:border-t",
                      !said && "xl:hidden",
                    )}
                  >
                    {showStore ? (
                      <p className="text-sm text-ink xl:hidden">
                        {asset.storeName ?? COPY.profilePayments}
                      </p>
                    ) : null}
                    <AssetNotes asset={asset} />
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
    <span className="inline-flex items-center gap-2 text-ink">
      <span aria-hidden className={cx("size-2 shrink-0 rounded-pill", DOTS[state])} />
      {COPY.states[state]}
    </span>
  );
}

/** One token's sum: one digit count for every figure, or cut amounts would not add up on screen. */
export function AssetSum({
  asset,
  hero,
  settled,
}: {
  asset: ReconciliationAsset;
  hero?: boolean;
  settled?: boolean;
}) {
  const flow = moneyFlow(asset);
  const digits = Math.max(
    ...Object.values(flow).map((units) => exactDigits(units < 0n ? -units : units, asset.decimals)),
  );
  return (
    <ReconciliationSum
      flow={flow}
      hero={hero}
      settled={settled}
      amount={(units, className) => (
        <Money
          className={className}
          baseUnits={units}
          decimals={asset.decimals}
          fractionDigits={digits}
          token={asset.symbol}
        />
      )}
    />
  );
}

/** What is still open on a token, in sentences. */
export function AssetNotes({ asset }: { asset: ReconciliationAsset }) {
  return notes(asset).map((note) => (
    <p key={note} className="max-w-prose text-sm text-muted">
      {note}
    </p>
  ));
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
      <Head columns={LOADING} showStore={false} showState={false} />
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
            {LOADING.map((part) => (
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
