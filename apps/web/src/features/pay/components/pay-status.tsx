import { EmptyState } from "@forwend/ui-web";
import { Ban, Clock, ExternalLink, LoaderCircle } from "lucide-react";
import { CheckStatus } from "@/features/invoices/components/check-status";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import { GetItBack } from "@/features/pay/components/held-note";
import { PAY_STATES, PAY_TOKENS } from "@/features/pay/constants/pay";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";
import { useFoundCheck } from "@/features/pay/hooks/use-found";
import { stateLine } from "@/features/pay/lib/pay";
import type { PayStatus, PayToken } from "@/features/pay/types/pay";
import { addressLink, tokenKey } from "@/shared/lib/chains";
import { amountText } from "@/shared/lib/money";

const ICON = "size-[var(--fw-icon-md)] shrink-0";

/** Phones: the icon, the words and the way out stand one under the other. */
const PHONE_STACK =
  "phone:flex phone:flex-col phone:py-6 phone:text-center phone:[&_[role=status]]:flex-col phone:[&_[role=status]>svg]:size-9 phone:[&_[role=status]]:text-base phone:[&_[role=status]]:text-balance";

export interface PayStatusLineProps {
  invoice: PublicInvoice;
  linkToken: string;
  pay: PayStatus;
  token: PayToken;
  network: string;
  bordered: boolean;
  choosable: boolean;
}

export function PayStatusLine({
  invoice,
  linkToken,
  pay,
  token,
  network,
  bordered,
  choosable,
}: PayStatusLineProps) {
  const { missing, optionId: foundOptionId } = useFoundCheck(linkToken, pay);
  const foundOption =
    (foundOptionId ? invoice.options.find((o) => o.optionId === foundOptionId) : undefined) ??
    invoice;
  const foundToken = PAY_TOKENS[tokenKey(foundOption)] ?? token;
  const money = (units: bigint) => amountText(units, token);
  // Never "Waiting for payment" beside what a check found.
  const found = missing > 0n;
  // Unrecorded funds have no tx hash yet; link to the receive address on the explorer rather than any older deposit.
  const foundLink = found ? addressLink(foundOption.chainId, foundOption.receiveAddress) : null;
  const pending = pay.state === PAY_STATES.waiting && !found;
  const shut =
    !choosable && (pay.state === PAY_STATES.canceled || pay.state === PAY_STATES.closed)
      ? pay.state
      : null;
  return (
    <div
      className={`${shut ? "" : `grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 p-4 sm:p-5 ${pay.state === PAY_STATES.closedPartial ? PHONE_STACK : ""}`} ${bordered ? "border-t border-line" : ""}`}
    >
      {/* One live region in every state, so a payer watching hears the payment close. */}
      <div
        role="status"
        className={shut ? undefined : "flex items-center gap-2.5 text-sm font-medium text-ink"}
      >
        {shut ? (
          <EmptyState
            compact
            icon={shut === PAY_STATES.canceled ? Ban : Clock}
            title={COPY.closedTitles[shut]}
            description={stateLine(invoice, pay, token)}
          />
        ) : found ? (
          <LoaderCircle
            aria-hidden
            data-motion="essential"
            className={`${ICON} text-muted animate-[fw-spin_var(--fw-duration-slower)_linear_infinite]`}
          />
        ) : pending ? (
          <span aria-hidden className="relative flex size-2 shrink-0">
            <span className="absolute inset-0 rounded-pill bg-accent opacity-60 motion-safe:animate-ping" />
            <span className="relative size-2 rounded-pill bg-accent" />
          </span>
        ) : pay.closed ? (
          <Clock aria-hidden className={`${ICON} text-muted`} />
        ) : null}
        {shut ? null : found ? (
          <span className="flex flex-col gap-0.5">
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>{COPY.foundLine(amountText(missing, foundToken))}</span>
              {foundLink ? (
                <>
                  <span aria-hidden className="text-muted phone:hidden">
                    /
                  </span>
                  <a
                    href={foundLink.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-normal text-muted underline decoration-line-strong underline-offset-4 hover:text-ink"
                  >
                    {COPY.foundExplorer(foundLink.name)}
                    <ExternalLink aria-hidden className="size-3.5" />
                    <span className="sr-only">{COPY.newTab}</span>
                  </a>
                </>
              ) : null}
            </span>
            <span className="text-xs font-normal text-muted">{COPY.foundNote}</span>
          </span>
        ) : (
          <span>{stateLine(invoice, pay, token)}</span>
        )}
      </div>
      {pay.state === PAY_STATES.closedPartial ? (
        <div className="col-start-2 row-start-1">
          <GetItBack />
        </div>
      ) : null}
      {pending ? (
        <CheckStatus
          payToken={linkToken}
          network={network}
          money={money}
          nextCheckAt={invoice.nextCheckAt}
          className="contents"
          messageClassName="col-span-2"
        />
      ) : null}
    </div>
  );
}
