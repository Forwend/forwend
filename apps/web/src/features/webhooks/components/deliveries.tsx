"use client";

import { BUTTON_VARIANTS, Button, cx, EmptyState, SelectField, Skeleton } from "@forwend/ui-web";
import { ChevronRight, Send } from "lucide-react";
import { useState } from "react";
import { invoiceNumber } from "@/features/invoices/lib/invoices";
import {
  useListDeliveriesQuery,
  useResendDeliveryMutation,
  useResendFailedMutation,
  useSendTestMutation,
} from "@/features/webhooks/api/webhooks-api";
import { DeliveryStatusBadge } from "@/features/webhooks/components/delivery-status-badge";
import {
  DEFAULT_FAILED_SINCE_HOURS,
  FAILED_SINCE_HOURS,
  TEST_EVENT,
} from "@/features/webhooks/constants/webhooks";
import { WEBHOOKS_COPY as COPY } from "@/features/webhooks/constants/webhooks-copy";
import type { Delivery, WebhookEndpoint } from "@/features/webhooks/types/webhooks";
import { failureText } from "@/shared/api/api-error";
import { LoadError } from "@/shared/components/load-error";
import { RecordLink } from "@/shared/components/record-link";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { LIVE_QUERY } from "@/shared/config/refresh";
import { APP_ROUTES } from "@/shared/config/routes";

export interface DeliveriesProps {
  profileId: string;
  endpoint: WebhookEndpoint;
}

const WHEN = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });
const HOUR = 60 * 60 * 1000;

type Said = { failed: boolean; text: string } | null;

export function Deliveries({ profileId, endpoint }: DeliveriesProps) {
  const arg = { profileId, endpointId: endpoint.endpointId };
  const deliveries = useListDeliveriesQuery(arg, LIVE_QUERY);
  const [sendTest, testing] = useSendTestMutation();
  const [resendFailed, resending] = useResendFailedMutation();
  const [hours, setHours] = useState(String(DEFAULT_FAILED_SINCE_HOURS));
  const [said, setSaid] = useState<Said>(null);
  const failed = (error: unknown) =>
    setSaid({ failed: true, text: failureText(error, COPY.errors.action) });
  const test = async () => {
    setSaid(null);
    try {
      await sendTest(arg).unwrap();
      setSaid({ failed: false, text: COPY.testSent });
    } catch (error) {
      failed(error);
    }
  };
  const recover = async () => {
    setSaid(null);
    try {
      const since = new Date(Date.now() - Number(hours) * HOUR).toISOString();
      const n = await resendFailed({ ...arg, since }).unwrap();
      setSaid({ failed: false, text: COPY.resentCount(n) });
    } catch (error) {
      failed(error);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {endpoint.enabled ? null : (
        <p role="status" className="rounded-md bg-surface-2 px-3 py-2 text-sm text-muted">
          {COPY.offNotice}
        </p>
      )}
      <div className="flex flex-col gap-3">
        <Button
          variant={BUTTON_VARIANTS.secondary}
          loading={testing.isLoading}
          onClick={() => void test()}
          className="self-start max-sm:self-stretch"
        >
          <Send aria-hidden className="size-[var(--fw-icon-sm)]" />
          {COPY.sendTest}
        </Button>
        <div className="flex items-end gap-2 phone:flex-col phone:items-stretch">
          <div className="min-w-0 flex-1">
            <SelectField
              label={COPY.since}
              value={hours}
              onValueChange={setHours}
              options={FAILED_SINCE_HOURS.map((h) => ({
                value: String(h),
                label: COPY.sinceLabels[h],
              }))}
            />
          </div>
          <Button
            variant={BUTTON_VARIANTS.secondary}
            loading={resending.isLoading}
            onClick={() => void recover()}
          >
            {COPY.resendFailed}
          </Button>
        </div>
        <p
          role="status"
          className={cx("min-h-5 text-sm", said?.failed ? "text-danger" : "text-ink")}
        >
          {said?.text}
        </p>
      </div>
      {deliveries.isError && !deliveries.currentData ? (
        <LoadError
          message={COPY.deliveriesFailed}
          retrying={deliveries.isFetching}
          onRetry={() => void deliveries.refetch()}
        />
      ) : !deliveries.currentData ? (
        <ul
          aria-hidden
          className="divide-y divide-line rounded-lg border border-line phone:border-0"
        >
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex flex-col gap-2 px-4 py-3 phone:px-0">
              <div className="flex items-center gap-3 phone:flex-wrap phone:justify-between phone:gap-y-2">
                <span className="flex-1 phone:basis-full">
                  <LineSkeleton size="text-sm phone:text-base" className="w-36" />
                  <LineSkeleton size="text-xs phone:text-sm" className="w-28" />
                </span>
                <Skeleton className="h-6 w-16" />
                <Skeleton className="h-8 w-16 phone:h-9" />
              </div>
              <LineSkeleton size="text-xs phone:py-3.5 phone:text-sm" className="w-20" />
            </li>
          ))}
        </ul>
      ) : deliveries.currentData.length === 0 ? (
        <EmptyState
          compact
          icon={Send}
          title={COPY.noDeliveries}
          description={COPY.noDeliveriesBody}
        />
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line phone:border-0">
          {deliveries.currentData.map((d) => (
            <DeliveryRow
              key={d.eventId}
              profileId={profileId}
              endpointId={endpoint.endpointId}
              delivery={d}
              onSaid={setSaid}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function DeliveryRow({
  profileId,
  endpointId,
  delivery: d,
  onSaid,
}: {
  profileId: string;
  endpointId: string;
  delivery: Delivery;
  onSaid: (said: Said) => void;
}) {
  const [resend, resending] = useResendDeliveryMutation();
  const name = d.type === TEST_EVENT ? COPY.testEvent : COPY.eventLabels[d.type];
  const again = async () => {
    onSaid(null);
    try {
      await resend({ profileId, endpointId, eventId: d.eventId }).unwrap();
      onSaid({ failed: false, text: COPY.resent });
    } catch (error) {
      onSaid({ failed: true, text: failureText(error, COPY.errors.action) });
    }
  };
  return (
    <li className="flex flex-col gap-2 px-4 py-3 phone:px-0">
      <div className="flex items-center gap-3 phone:flex-wrap phone:justify-between phone:gap-y-2">
        <span className="min-w-0 flex-1 phone:basis-full">
          <span className="block truncate text-sm font-medium text-ink phone:text-base">
            {name}{" "}
            {d.invoiceId && d.number !== null ? (
              <span className="ml-1">
                <RecordLink href={`${APP_ROUTES.invoices}/${d.invoiceId}`}>
                  {invoiceNumber(d.number)}
                </RecordLink>
              </span>
            ) : null}
          </span>
          <span className="block text-xs text-muted tabular-nums phone:text-sm">
            {WHEN.format(new Date(d.createdAt))}
            {d.nextAttemptAt ? (
              <span className="ml-2"> {COPY.nextTry(WHEN.format(new Date(d.nextAttemptAt)))}</span>
            ) : null}
          </span>
        </span>
        <DeliveryStatusBadge status={d.status} />
        <Button
          size="sm"
          variant={BUTTON_VARIANTS.secondary}
          loading={resending.isLoading}
          aria-label={COPY.resendOne(
            d.number === null ? name : `${name} ${invoiceNumber(d.number)}`,
            WHEN.format(new Date(d.createdAt)),
          )}
          onClick={() => void again()}
        >
          {COPY.resend}
        </Button>
      </div>
      {d.attempts.length > 0 ? (
        <details className="group text-xs phone:text-sm">
          <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-sm text-muted phone:min-h-11 hover:text-ink [&::-webkit-details-marker]:hidden">
            <ChevronRight
              aria-hidden
              className="size-[var(--fw-icon-sm)] transition-transform duration-[var(--fw-duration-fast)] group-open:rotate-90"
            />
            {COPY.attempts(d.attempts.length)}
          </summary>
          <ol className="mt-2 flex flex-col gap-1 border-l border-line pl-3">
            {d.attempts.map((a, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: attempts only append, so the position names one
              <li key={i} className="flex flex-wrap gap-x-3 text-muted tabular-nums">
                <span>{WHEN.format(new Date(a.at))}</span>
                <span className="font-mono text-ink">{a.statusCode ?? COPY.noAnswer}</span>
                {a.error ? <span className="break-words">{a.error}</span> : null}
                <span>{COPY.took(a.durationMs)}</span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </li>
  );
}
