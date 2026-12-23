import {
  Button,
  COPY_STATUS,
  formatTokenAmount,
  IconButton,
  Money,
  QrCode,
  ReceiveAddress,
  TruncatedAddress,
  useCopy,
} from "@forwend/ui-web";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { CopyRow } from "@/features/pay/components/copy-row";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";
import type { PayToken } from "@/features/pay/types/pay";
import { PHONE_ACTION } from "@/shared/constants/phone-action";
import { exactDigits } from "@/shared/lib/money";

export interface SendAddressProps {
  address: string;
  amount: bigint;
  token: PayToken;
  network: string;
  lookalike?: string | null; // a bridged token that does not pay
}

export function SendAddress(props: SendAddressProps) {
  const { address, amount, token, network, lookalike } = props;
  return (
    <>
      <PhoneSend {...props} />
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 phone:hidden sm:gap-4">
        <QrCode value={address} label={COPY.qr} className="w-26 border border-line p-1 sm:w-32" />
        <div className="flex min-w-0 flex-col gap-2">
          <ExactAmount amount={amount} token={token} />
          <p role="note" className="flex flex-col gap-0.5 text-xs font-medium text-warning">
            <span className="flex items-start gap-1.5">
              <TriangleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
              {COPY.sendOnly(token.symbol, network)}
            </span>
            {/* The space keeps the two sentences apart when read aloud; the flex column drops it on screen. */}
            {lookalike ? " " : null}
            {lookalike ? (
              <span className="pl-5">{COPY.notLookalike(token.symbol, lookalike)}</span>
            ) : null}
          </p>
        </div>
      </div>
      <div className="phone:hidden">
        <ReceiveAddress address={address} label={COPY.sendTo(token.symbol, network)} />
      </div>
    </>
  );
}

const AMOUNT_LABELS = {
  idle: COPY.copyAmount,
  copied: COPY.amountCopied,
  failed: COPY.copyAmountFailed,
} as const;
const ADDRESS_LABELS = {
  idle: COPY.copyAddress,
  copied: COPY.addressCopied,
  failed: COPY.copyAddressFailed,
} as const;

/** Phones: the code to scan, then one line each for the amount and the address, then the one warning. */
function PhoneSend({ address, amount, token, network, lookalike }: SendAddressProps) {
  const [status, copy] = useCopy(address);
  return (
    <div className="hidden phone:flex phone:flex-col phone:gap-4">
      <QrCode value={address} label={COPY.qr} className="-my-2 mx-auto w-52 p-2" />
      <dl className="flex flex-col">
        <CopyRow term={COPY.exactAmount} copied={plainAmount(amount, token)} labels={AMOUNT_LABELS}>
          <Money
            baseUnits={amount}
            decimals={token.decimals}
            fractionDigits={exactDigits(amount, token.decimals)}
            token={token.symbol}
            className="min-w-0 text-right font-semibold break-all text-ink"
          />
        </CopyRow>
        <CopyRow term={COPY.address} copied={address} labels={ADDRESS_LABELS}>
          <TruncatedAddress
            mono={false}
            address={address}
            className="min-h-11 font-medium text-ink tabular-nums"
          />
        </CopyRow>
      </dl>
      <p
        role="note"
        className="flex items-start justify-center gap-2 text-center text-sm font-medium text-balance text-warning"
      >
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
        <span>
          {COPY.sendOnly(token.symbol, network)}
          {lookalike ? ` ${COPY.notLookalike(token.symbol, lookalike)}` : null}
        </span>
      </p>
      <div data-phone-action className={PHONE_ACTION}>
        <Button size="lg" onClick={() => void copy()}>
          {status === COPY_STATUS.copied ? (
            <Check aria-hidden className="size-[var(--fw-icon-sm)]" />
          ) : (
            <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
          )}
          {ADDRESS_LABELS[status]}
        </Button>
      </div>
    </div>
  );
}

// Wallets and exchanges reject "1,250.50": the copy is the plain decimal, exact to the base unit.
const plainAmount = (amount: bigint, token: PayToken) =>
  formatTokenAmount({
    baseUnits: amount,
    decimals: token.decimals,
    fractionDigits: exactDigits(amount, token.decimals),
  }).replaceAll(",", "");

function ExactAmount({ amount, token }: { amount: bigint; token: PayToken }) {
  const fractionDigits = exactDigits(amount, token.decimals);
  const [status, copy] = useCopy(plainAmount(amount, token));
  const label =
    status === COPY_STATUS.copied
      ? COPY.amountCopied
      : status === COPY_STATUS.failed
        ? COPY.copyAmountFailed
        : COPY.copyAmount;
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-xs text-muted">{COPY.exactAmount}</span>
      <div className="flex items-center justify-between gap-2 rounded-md border border-field bg-surface py-1 pr-1 pl-3">
        <Money
          baseUnits={amount}
          decimals={token.decimals}
          fractionDigits={fractionDigits}
          token={token.symbol}
          className="min-w-0 text-base font-semibold break-all text-ink"
        />
        <IconButton label={label} title={label} onClick={copy}>
          {status === COPY_STATUS.copied ? (
            <Check aria-hidden className="size-[var(--fw-icon-sm)] text-success" />
          ) : (
            <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
          )}
        </IconButton>
      </div>
      <span role="status" className="sr-only">
        {status === COPY_STATUS.idle ? "" : label}
      </span>
    </div>
  );
}
