"use client";

import { Clock } from "lucide-react";
import type { PublicInvoice } from "@/features/invoices/types/invoices";
import { CLOSING_SOON_MS } from "@/features/pay/constants/pay";
import { PAY_COPY as COPY } from "@/features/pay/constants/pay-copy";
import { checkoutClosesAt, shortDuration } from "@/features/pay/lib/pay";
import { useNow } from "@/shared/hooks/use-now";
import { dateTime } from "@/shared/lib/dates";

export function Closes({ invoice }: { invoice: PublicInvoice }) {
  const closesAt = checkoutClosesAt(invoice);
  const now = useNow(closesAt);
  const iso = new Date(closesAt).toISOString();
  return (
    <p
      className={`flex items-center gap-1.5 self-end text-sm max-lg:self-start phone:self-center ${closesAt - now < CLOSING_SOON_MS ? "text-warning" : "text-muted"}`}
    >
      <Clock aria-hidden className="size-[var(--fw-icon-sm)]" />
      <time dateTime={iso} title={dateTime(iso)}>
        {COPY.closesIn(shortDuration(closesAt - now))}
      </time>
    </p>
  );
}
