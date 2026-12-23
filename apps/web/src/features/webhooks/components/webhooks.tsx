"use client";

import {
  Badge,
  cx,
  EmptyState,
  TABLE_CELL_NARROW_CLASSES as NARROW,
  TABLE_ROW_COMPACT_CLASSES as ROW,
  Skeleton,
  TABLE_HEAD_CLASSES,
  TONES,
  TABLE_CELL_WIDE_CLASSES as WIDE,
} from "@forwend/ui-web";
import { Webhook } from "lucide-react";
import { useListStoresQuery } from "@/features/stores/api/stores-api";
import { useListEndpointsQuery } from "@/features/webhooks/api/webhooks-api";
import { DeliveryStatusBadge } from "@/features/webhooks/components/delivery-status-badge";
import { EndpointActions } from "@/features/webhooks/components/endpoint-actions";
import { EndpointDialog } from "@/features/webhooks/components/endpoint-dialog";
import { WEBHOOKS_COPY as COPY } from "@/features/webhooks/constants/webhooks-copy";
import { endpointPlace } from "@/features/webhooks/lib/webhooks";
import type { WebhookEndpoint } from "@/features/webhooks/types/webhooks";
import { LoadError } from "@/shared/components/load-error";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { dateTime, shortDate } from "@/shared/lib/dates";

export interface WebhooksProps {
  profileId: string;
  merchant: boolean;
}

export function Webhooks({ profileId, merchant }: WebhooksProps) {
  const endpoints = useListEndpointsQuery(profileId);
  const stores = useListStoresQuery(profileId, { skip: !merchant });
  const names = new Map((stores.currentData ?? []).map((s) => [s.storeId, s.name]));

  const storesFailed = merchant && stores.isError && !stores.currentData;
  if ((endpoints.isError && !endpoints.currentData) || storesFailed) {
    return (
      <LoadError
        message={COPY.loadFailed}
        retrying={endpoints.isFetching || stores.isFetching}
        onRetry={() => {
          void endpoints.refetch();
          if (storesFailed) void stores.refetch();
        }}
      />
    );
  }
  const list = endpoints.currentData;
  const loading = !list || (merchant && !stores.currentData);
  const storeList = merchant ? (stores.currentData ?? []) : null;
  const allTest = !!list?.length && list.every((e) => !e.livemode);
  const store = (endpoint: WebhookEndpoint) =>
    endpoint.storeId ? (names.get(endpoint.storeId) ?? endpoint.storeId) : COPY.allStores;
  const events = (endpoint: WebhookEndpoint) =>
    endpoint.events.length <= 2
      ? endpoint.events.map((type) => COPY.eventLabels[type]).join(", ")
      : COPY.eventCount(endpoint.events.length);
  return (
    <section aria-labelledby="webhooks" className="fw-panel @container">
      <div className="fw-panel-head flex-wrap justify-between gap-y-1">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id="webhooks" className="text-base font-semibold text-ink">
            {COPY.title}
          </h2>
          {allTest ? <Badge tone={TONES.warning}>{COPY.testMode}</Badge> : null}
        </div>
        {loading ? (
          <Skeleton className="h-8 w-32 phone:h-9" />
        ) : (
          <EndpointDialog profileId={profileId} stores={storeList} />
        )}
        <p className="w-full text-xs text-muted phone:text-sm">{COPY.intro}</p>
      </div>
      {loading ? (
        <EndpointsSkeleton />
      ) : list.length === 0 ? (
        <EmptyState compact icon={Webhook} title={COPY.empty} description={COPY.emptyBody} />
      ) : (
        <table className="w-full table-fixed text-sm">
          <thead className="hidden @3xl:table-header-group">
            <tr className={TABLE_HEAD_CLASSES}>
              <th scope="col">{COPY.columns.endpoint}</th>
              {merchant ? (
                <th scope="col" className="w-[14%]">
                  {COPY.columns.store}
                </th>
              ) : null}
              <th scope="col" className="w-[20%]">
                {COPY.columns.events}
              </th>
              <th scope="col" className="w-20">
                {COPY.columns.status}
              </th>
              <th scope="col" className="w-40">
                {COPY.columns.lastDelivery}
              </th>
              <th scope="col" className="w-14">
                <span className="sr-only">{COPY.columns.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((endpoint) => {
              const where = endpointPlace(endpoint.url);
              return (
                <tr key={endpoint.endpointId} className={ROW}>
                  <td>
                    <span className="flex min-w-0 items-center gap-2">
                      {endpoint.description ? (
                        <span className="truncate font-medium text-ink">
                          {endpoint.description}
                        </span>
                      ) : (
                        <code className="truncate font-mono text-ink">{where}</code>
                      )}
                      <span className="@3xl:hidden">
                        <OnBadge enabled={endpoint.enabled} />
                      </span>
                      {!allTest && !endpoint.livemode ? (
                        <Badge tone={TONES.warning}>{COPY.testMode}</Badge>
                      ) : null}
                    </span>
                    {endpoint.description ? (
                      <code className="block truncate font-mono text-xs text-muted phone:text-sm">
                        {where}
                      </code>
                    ) : null}
                    <span className={NARROW}>
                      {merchant ? (
                        <>
                          {store(endpoint)}
                          <span className="phone:sr-only"> · </span>
                          <span className="hidden phone:inline">, </span>
                        </>
                      ) : null}
                      {events(endpoint)}
                    </span>
                    <span className="mt-1 block @3xl:hidden">
                      <LastDelivery newest={endpoint.lastDelivery} />
                    </span>
                  </td>
                  {merchant ? (
                    <td className={cx(WIDE, "truncate text-ink")}>{store(endpoint)}</td>
                  ) : null}
                  <td className={cx(WIDE, "truncate text-muted")} title={events(endpoint)}>
                    {events(endpoint)}
                  </td>
                  <td className={WIDE}>
                    <OnBadge enabled={endpoint.enabled} />
                  </td>
                  <td className={WIDE}>
                    <LastDelivery newest={endpoint.lastDelivery} />
                  </td>
                  <td className="w-14">
                    {/* Not text-right: the row's dialogs live in this cell and would inherit it. */}
                    <div className="flex justify-end">
                      <EndpointActions
                        profileId={profileId}
                        stores={storeList}
                        endpoint={endpoint}
                      />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function OnBadge({ enabled }: { enabled: boolean }) {
  return (
    <Badge tone={enabled ? TONES.success : TONES.neutral}>{enabled ? COPY.on : COPY.off}</Badge>
  );
}

function LastDelivery({ newest }: { newest: WebhookEndpoint["lastDelivery"] }) {
  if (!newest) return <span className="text-xs text-muted">{COPY.noDeliveries}</span>;
  return (
    <span className="flex min-w-0 items-center gap-2" title={dateTime(newest.createdAt)}>
      <DeliveryStatusBadge status={newest.status} />
      <span className="truncate text-xs text-muted tabular-nums">
        {shortDate(newest.createdAt)}
      </span>
    </span>
  );
}

function EndpointsSkeleton() {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {[0, 1].map((i) => (
        <li
          key={i}
          className="flex min-h-14 items-center gap-6 px-4 py-1.5 phone:py-2.5 sm:px-5 @3xl:h-14 @3xl:py-0"
        >
          <span>
            <LineSkeleton size="text-sm phone:text-base" className="w-32" />
            <LineSkeleton size="text-xs phone:text-sm" className="w-44" />
            <span className="block text-xs phone:text-sm @3xl:hidden">
              <LineSkeleton className="w-40" />
              <Skeleton className="mt-1 h-6 w-32" />
            </span>
          </span>
          <Skeleton className="hidden h-4 w-28 @3xl:block" />
          <Skeleton className="hidden h-5 w-12 @3xl:block" />
          <Skeleton className="ml-auto size-8" />
        </li>
      ))}
    </ul>
  );
}
