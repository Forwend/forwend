"use client";

import { BUTTON_VARIANTS, Button, Dialog, TONES, useToast } from "@forwend/ui-web";
import { RotateCcw } from "lucide-react";
import { useReopenInvoiceMutation } from "@/features/invoices/api/invoices-api";
import { INVOICE_COPY } from "@/features/invoices/constants/invoices-copy";
import { errorStatus, failureText, HTTP_STATUS } from "@/shared/api/api-error";
import { dateTime } from "@/shared/lib/dates";

const COPY = INVOICE_COPY.reopen;

export interface ReopenInvoiceProps {
  profileId: string;
  invoiceId: string;
  number: string;
  noun: string;
  until: string; // the close a reopen gives
  onReopened: () => void;
  className?: string;
}

// An invoice that closed partly paid takes payments again, once.
export function ReopenInvoice({
  profileId,
  invoiceId,
  number,
  noun,
  until,
  onReopened,
  className,
}: ReopenInvoiceProps) {
  const [reopen, { isLoading, error }] = useReopenInvoiceMutation();
  const toast = useToast();
  const status = errorStatus(error);
  const day = dateTime(until);
  const confirm = async () => {
    try {
      await reopen({ profileId, invoiceId }).unwrap();
      toast({ tone: TONES.success, title: COPY.done(number, day) });
      onReopened();
    } catch (failure) {
      // Too late: the refetch that follows ends the reopen, and the dialog with it; the toast stays.
      if (errorStatus(failure) === HTTP_STATUS.conflict) {
        toast({ tone: TONES.warning, title: COPY.tooLate });
      }
    }
  };

  return (
    <Dialog
      triggerLabel={COPY.trigger}
      title={COPY.title(number)}
      trigger={(open) => (
        <Button variant={BUTTON_VARIANTS.primary} onClick={open} className={className}>
          <RotateCcw aria-hidden className="size-[var(--fw-icon-sm)] sm:hidden" />
          {COPY.trigger}
        </Button>
      )}
    >
      <p>{COPY.body(day, noun)}</p>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {status === HTTP_STATUS.conflict ? COPY.tooLate : failureText(error, COPY.failed)}
        </p>
      ) : null}
      <form method="dialog" className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="submit" variant={BUTTON_VARIANTS.secondary}>
          {COPY.keep}
        </Button>
        <Button
          type="button"
          variant={BUTTON_VARIANTS.primary}
          loading={isLoading}
          onClick={confirm}
        >
          {COPY.confirm}
        </Button>
      </form>
    </Dialog>
  );
}
