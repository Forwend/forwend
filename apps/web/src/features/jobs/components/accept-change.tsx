"use client";

import { Dialog } from "@forwend/ui-web";
import type { ReactNode } from "react";
import { useAcceptChangeMutation } from "@/features/jobs/api/jobs-api";
import { ConsentForm } from "@/features/jobs/components/consent-form";
import { QUOTE_COPY as COPY } from "@/features/jobs/constants/jobs-copy";
import type { JobPayment } from "@/features/jobs/types/jobs";
import { notFound } from "@/shared/api/api-error";
import { usdCents, usdText } from "@/shared/lib/money";

export interface AcceptChangeProps {
  token: string;
  change: JobPayment;
  onAccepted: (position: number) => void;
  onGone: () => void;
  trigger?: (open: () => void) => ReactNode; // phones: the form opens in a sheet
}

export function AcceptChange({ token, change, onAccepted, onGone, trigger }: AcceptChangeProps) {
  const [accept, { isLoading }] = useAcceptChangeMutation();
  const title = COPY.change.title(change.title);
  const form = (
    <ConsentForm
      aria-label={title}
      text={trigger ? COPY.change.sheetText(usdText(usdCents(change.amountUsd))) : COPY.change.text}
      action={COPY.change.action}
      loading={isLoading}
      compact={!trigger}
      className={trigger ? undefined : "mt-2 rounded-md border border-line p-3"}
      onConsent={async (name, email) => {
        if (!change.proposedAt) return;
        try {
          await accept({
            token,
            position: change.position,
            proposedAt: change.proposedAt,
            name,
            email,
          }).unwrap();
        } catch (failure) {
          if (!notFound(failure)) throw failure;
          onGone();
          return;
        }
        onAccepted(change.position);
      }}
    />
  );
  return trigger ? (
    <Dialog triggerLabel={title} title={title} trigger={trigger}>
      {form}
    </Dialog>
  ) : (
    form
  );
}
