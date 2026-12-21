"use client";

import { TONES, useToast } from "@forwend/ui-web";
import { useEffect, useRef, useState } from "react";
import { ACTIVITY_COPY } from "@/features/activity/constants/activity-copy";
import { newPaymentEvents } from "@/features/activity/lib/payment-events";
import { useGetInvoiceEventsQuery } from "@/features/invoices/api/invoices-api";
import { INVOICE_EVENTS } from "@/features/invoices/constants/invoices";
import { invoiceNumber } from "@/features/invoices/lib/invoices";
import { LIVE_QUERY } from "@/shared/config/refresh";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { amountText } from "@/shared/lib/money";

export interface PaymentToastsProps {
  profileId: string;
  livemode: boolean;
}

export function PaymentToasts({ profileId, livemode }: PaymentToastsProps) {
  return <ProfileToasts key={`${profileId}:${livemode}`} profileId={profileId} />;
}

// Keyed by profile and mode: older payments from another profile or mode are not news.
function ProfileToasts({ profileId }: { profileId: string }) {
  const toast = useToast();
  const [openedAt] = useState(Date.now);
  const list = useGetInvoiceEventsQuery(profileId, {
    ...LIVE_QUERY,
    refetchOnMountOrArgChange: true,
  });
  const seen = useRef<Set<string>>(undefined);
  // Never take the baseline from an earlier visit's cached answer.
  const fresh = (list.fulfilledTimeStamp ?? 0) >= openedAt;
  const items = fresh ? list.currentData : undefined;

  useEffect(() => {
    if (!items) return;
    const { seen: known, events } = newPaymentEvents(seen.current, items);
    seen.current = known;
    for (const item of events) {
      const units = BigInt(item.amount);
      const amount = amountText(units, item);
      const payment = item.number
        ? invoiceNumber(item.number)
        : (item.title ?? MONEY_COPY.checkout(item.invoiceId));
      toast({
        tone: TONES.success,
        ...(item.kind === INVOICE_EVENTS.settled
          ? ACTIVITY_COPY.toasts.settled(amount, payment)
          : ACTIVITY_COPY.toasts.paid(amount, payment)),
      });
    }
  }, [items, toast]);

  return null;
}
