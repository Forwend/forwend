"use client";
import { Button, type DateRange, DateRangePicker, Dialog, IconButton } from "@forwend/ui-web";
import { Download } from "lucide-react";
import { useRef, useState } from "react";
import { useLazyExportPaymentsQuery } from "@/features/payments/api/payments-api";
import { PAYMENTS_COPY, RECONCILIATION_COPY } from "@/features/payments/constants/payments-copy";
import type { PaymentFilters } from "@/features/payments/types/payments";
import { apiError } from "@/shared/api/api-error";

const COPY = PAYMENTS_COPY.export;

export interface ExportPaymentsProps {
  disabled?: boolean;
  profileId: string;
  filters?: PaymentFilters;
  filtered?: boolean; // the reader set these filters, so the dialog names them
  paymentId?: string;
  period?: DateRange; // the one the page shows; the export starts with it
  compact?: boolean; // an icon, as in the phone's top bar
}
export function ExportPayments({
  profileId,
  filters,
  filtered = false,
  paymentId,
  period,
  disabled = false,
  compact = false,
}: ExportPaymentsProps) {
  const [download, state] = useLazyExportPaymentsQuery();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const save = async () => {
    if (disabled) return;
    if (from && to && from > to) {
      setError(COPY.badRange);
      return;
    }
    setError("");
    try {
      const csv = await download({
        profileId,
        filters,
        paymentId,
        from: from || undefined,
        to: to || undefined,
      }).unwrap();
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      Object.assign(document.createElement("a"), {
        href: url,
        download: "forwend-payment-movements.csv",
      }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      form.current?.closest("dialog")?.close();
    } catch (failure) {
      setError(apiError(failure).code === "too_many_movements" ? COPY.tooMany : COPY.failed);
    }
  };
  return (
    <Dialog
      title={COPY.title}
      triggerLabel={COPY.trigger}
      trigger={(open) => {
        const start = () => {
          setError("");
          if (period) {
            setFrom(period.from ?? "");
            setTo(period.to ?? "");
          }
          open();
        };
        return compact ? (
          <IconButton label={COPY.short} size="md" onClick={start} disabled={disabled}>
            <Download aria-hidden className="size-[var(--fw-icon-md)]" />
          </IconButton>
        ) : (
          <Button
            disabled={disabled}
            variant="secondary"
            aria-label={COPY.short}
            onClick={start}
            className={
              paymentId
                ? undefined
                : "max-sm:w-10 max-sm:px-0 max-sm:pointer-coarse:before:left-1/2 max-sm:pointer-coarse:before:w-11 max-sm:pointer-coarse:before:-translate-x-1/2"
            }
          >
            <Download aria-hidden className="size-[var(--fw-icon-sm)]" />
            <span className={paymentId ? undefined : "max-sm:sr-only"}>{COPY.short}</span>
          </Button>
        );
      }}
    >
      <form
        ref={form}
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
        className="flex flex-col gap-5"
      >
        <DateRangePicker
          label={RECONCILIATION_COPY.period}
          value={{ from: from || null, to: to || null }}
          note={RECONCILIATION_COPY.periodNote}
          clearLabel={RECONCILIATION_COPY.clearPeriod}
          onChange={(range) => {
            setFrom(range.from ?? "");
            setTo(range.to ?? "");
          }}
        />
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
        {filtered ? <p className="text-sm text-muted">{COPY.filtered}</p> : null}
        <Button
          type="submit"
          loading={state.isFetching}
          disabled={disabled}
          className="self-end phone:self-stretch"
        >
          {COPY.download}
        </Button>
      </form>
    </Dialog>
  );
}
