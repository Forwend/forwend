"use client";

import { Button } from "@forwend/ui-web";
import { INVOICE_COPY as COPY } from "@/features/invoices/constants/invoices-copy";
import {
  type CheckStatusInput,
  type CheckStatusState,
  useCheckStatus,
} from "@/features/invoices/hooks/use-check-status";

export interface CheckStatusProps extends Omit<CheckStatusInput, "payToken"> {
  payToken: string;
  className?: string;
  messageClassName?: string;
}

export function CheckStatus({
  className = "flex flex-wrap items-center gap-x-3 gap-y-2",
  messageClassName = "",
  ...input
}: CheckStatusProps) {
  const status = useCheckStatus(input);
  return (
    <div className={className}>
      <Button
        size="sm"
        variant="secondary"
        loading={status.busy}
        disabled={status.resting}
        onClick={status.check}
        className="tabular-nums"
      >
        {status.resting && status.waitLabel
          ? COPY.checkWaiting(status.waitLabel)
          : COPY.checkStatus}
      </Button>
      <CheckStatusNote status={status} quiet className={messageClassName} />
    </div>
  );
}

/** Always rendered, so the live region exists before the first answer. */
export function CheckStatusNote({
  status,
  quiet = false,
  className = "",
}: {
  status: CheckStatusState;
  quiet?: boolean; // on /pay, cooldown sits on the button and empty checks stay screen-reader only
  className?: string;
}) {
  const visible = quiet ? status.notice : status.found;
  const showNext = !quiet && Boolean(status.next);
  return (
    <p className={`text-sm text-muted ${visible || showNext ? className : "sr-only"}`}>
      <span role="status">{visible || status.found}</span>
      {/* The countdown sits outside the live region, so screen readers are not told each second. */}
      {showNext ? <span className="block">{status.next}</span> : null}
    </p>
  );
}
