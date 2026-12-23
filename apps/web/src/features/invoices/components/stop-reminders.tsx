"use client";

import { BUTTON_VARIANTS, Button } from "@forwend/ui-web";
import { useEffect, useRef } from "react";
import { useStopRemindersMutation } from "@/features/invoices/api/invoices-api";
import { STOP_REMINDERS_COPY as COPY } from "@/features/invoices/constants/invoices-copy";
import { invoiceNumber } from "@/features/invoices/lib/invoices";
import { errorStatus, HTTP_STATUS } from "@/shared/api/api-error";
import { PHONE_ACTION } from "@/shared/constants/phone-action";

// Asks first, since mail scanners open links.
export function StopReminders({ token }: { token: string }) {
  const [stop, { data, error, isLoading }] = useStopRemindersMutation();
  const status = errorStatus(error);
  const heading = useRef<HTMLHeadingElement>(null);
  const stopped = !!data;
  useEffect(() => {
    if (stopped) heading.current?.focus();
  }, [stopped]);
  return (
    <div className="fw-panel flex max-w-md flex-col gap-4 p-6 sm:w-full sm:p-8">
      <h1
        ref={heading}
        tabIndex={-1}
        className="text-2xl font-semibold tracking-tight text-balance text-ink outline-none phone:text-3xl"
      >
        {data ? COPY.doneTitle : COPY.title}
      </h1>
      {data ? (
        <p role="status" className="text-ink">
          {COPY.doneFor} <span className="whitespace-nowrap">{invoiceNumber(data.number)}</span>
          {COPY.doneFrom(data.from)}
        </p>
      ) : (
        <>
          <p className="text-muted">{COPY.body}</p>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {status === HTTP_STATUS.notFound ? COPY.notFound : COPY.failed}
            </p>
          ) : null}
          <div data-phone-action className={`contents ${PHONE_ACTION}`}>
            <Button
              variant={BUTTON_VARIANTS.primary}
              size="lg"
              loading={isLoading}
              onClick={() => void stop(token)}
              className="self-start"
            >
              {COPY.action}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
