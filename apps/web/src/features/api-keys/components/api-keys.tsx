"use client";

import {
  Badge,
  cx,
  Dialog,
  EmptyState,
  TABLE_CELL_NARROW_CLASSES as NARROW,
  TABLE_ROW_COMPACT_CLASSES as ROW,
  Skeleton,
  TABLE_HEAD_CLASSES,
  TONES,
  TABLE_CELL_WIDE_CLASSES as WIDE,
} from "@forwend/ui-web";
import { KeyRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useListKeysQuery } from "@/features/api-keys/api/api-keys-api";
import { KeyActions } from "@/features/api-keys/components/key-actions";
import { KeySecret } from "@/features/api-keys/components/key-secret";
import { NewKeyDialog } from "@/features/api-keys/components/new-key-dialog";
import { API_KEYS_COPY as COPY } from "@/features/api-keys/constants/api-keys-copy";
import type { ApiKey } from "@/features/api-keys/types/api-keys";
import { useListStoresQuery } from "@/features/stores/api/stores-api";
import { LoadError } from "@/shared/components/load-error";
import { PhoneActionSkeleton } from "@/shared/components/phone-action-skeleton";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { dateTime, shortDate } from "@/shared/lib/dates";

export interface ApiKeysProps {
  profileId: string;
  merchant: boolean;
}

export function ApiKeys({ profileId, merchant }: ApiKeysProps) {
  const keys = useListKeysQuery(profileId);
  const stores = useListStoresQuery(profileId, { skip: !merchant });
  const names = new Map((stores.currentData ?? []).map((s) => [s.storeId, s.name]));
  // Here, not in a row: a roll with no overlap removes the old key's row.
  const [secret, setSecret] = useState<string | null>(null);
  const openSecret = useRef<() => void>(null);
  const secretBody = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!secret) return;
    openSecret.current?.();
    secretBody.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [secret]);

  const storesFailed = merchant && stores.isError && !stores.currentData;
  if ((keys.isError && !keys.currentData) || storesFailed) {
    return (
      <LoadError
        message={COPY.loadFailed}
        retrying={keys.isFetching || stores.isFetching}
        onRetry={() => {
          void keys.refetch();
          if (storesFailed) void stores.refetch();
        }}
      />
    );
  }
  const list = keys.currentData;
  const loading = !list || (merchant && !stores.currentData);
  const allTest = !!list?.length && list.every((k) => !k.livemode);
  const storeName = (key: ApiKey) => (key.storeId ? (names.get(key.storeId) ?? key.storeId) : null);
  const scopes = (key: ApiKey) => key.scopes.map((scope) => COPY.scopeLabels[scope]).join(", ");
  return (
    <section aria-labelledby="api-keys" className="fw-panel @container">
      <div className="fw-panel-head justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <h2 id="api-keys" className="text-base font-semibold text-ink">
            {COPY.keys}
          </h2>
          {allTest ? <Badge tone={TONES.warning}>{COPY.testMode}</Badge> : null}
        </div>
        {loading ? (
          <>
            <Skeleton className="h-8 w-24 phone:hidden" />
            <PhoneActionSkeleton />
          </>
        ) : (
          <NewKeyDialog
            profileId={profileId}
            stores={merchant ? (stores.currentData ?? []) : null}
            onMade={setSecret}
          />
        )}
      </div>
      {loading ? (
        <KeysSkeleton />
      ) : list.length === 0 ? (
        <EmptyState compact icon={KeyRound} title={COPY.empty} description={COPY.emptyBody} />
      ) : (
        <table className="w-full table-fixed text-sm">
          <thead className="hidden @3xl:table-header-group">
            <tr className={TABLE_HEAD_CLASSES}>
              <th scope="col" className="w-[24%]">
                {COPY.columns.name}
              </th>
              <th scope="col" className="w-36">
                {COPY.columns.key}
              </th>
              {merchant ? (
                <th scope="col" className="w-[16%]">
                  {COPY.columns.store}
                </th>
              ) : null}
              <th scope="col">{COPY.columns.access}</th>
              <th scope="col" className="w-28">
                {COPY.columns.lastUsed}
              </th>
              <th scope="col" className="w-14">
                <span className="sr-only">{COPY.columns.actions}</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((key) => (
              <tr key={key.keyId} className={ROW}>
                <td>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium text-ink">{key.name}</span>
                    {!allTest && !key.livemode ? (
                      <Badge tone={TONES.warning}>{COPY.testMode}</Badge>
                    ) : null}
                  </span>
                  <span className={NARROW}>
                    <code className="font-mono">{COPY.keyText(key.last4, key.livemode)}</code>
                    {storeName(key) ? <span className="ml-2"> {storeName(key)}</span> : null}
                    <span className="ml-2 phone:ml-0 phone:block"> {scopes(key)}</span>
                  </span>
                  <span className={NARROW}>
                    {key.lastUsedAt ? COPY.lastUsed(shortDate(key.lastUsedAt)) : COPY.neverUsed}
                  </span>
                  {key.expiresAt ? (
                    <span className="block text-xs text-warning">
                      {COPY.stops(dateTime(key.expiresAt))}
                    </span>
                  ) : null}
                </td>
                <td className={cx(WIDE, "truncate")}>
                  <code className="font-mono text-xs text-muted">
                    {COPY.keyText(key.last4, key.livemode)}
                  </code>
                </td>
                {merchant ? (
                  <td className={cx(WIDE, "truncate text-ink")}>{storeName(key)}</td>
                ) : null}
                <td className={cx(WIDE, "truncate text-muted")} title={scopes(key)}>
                  {scopes(key)}
                </td>
                <td
                  className={cx(WIDE, "whitespace-nowrap text-muted tabular-nums")}
                  title={key.lastUsedAt ? dateTime(key.lastUsedAt) : undefined}
                >
                  {key.lastUsedAt ? shortDate(key.lastUsedAt) : COPY.never}
                </td>
                <td className="w-14">
                  {/* Not text-right: the row's dialogs live in this cell and would inherit it. */}
                  <div className="flex justify-end">
                    <KeyActions profileId={profileId} apiKey={key} onRolled={setSecret} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Dialog
        triggerLabel={COPY.secretTitle}
        title={COPY.secretTitle}
        onClose={() => setSecret(null)}
        trigger={(open) => {
          openSecret.current = open;
          return null;
        }}
      >
        <div ref={secretBody}>
          {secret ? (
            <KeySecret
              secret={secret}
              onDone={() => secretBody.current?.closest("dialog")?.close()}
            />
          ) : null}
        </div>
      </Dialog>
    </section>
  );
}

function KeysSkeleton() {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {[0, 1].map((i) => (
        <li
          key={i}
          className="flex min-h-14 items-center gap-6 px-4 py-1.5 phone:py-2.5 sm:px-5 @3xl:h-14 @3xl:py-0"
        >
          <span>
            <LineSkeleton size="text-sm phone:text-base" className="w-36" />
            <span className="block text-xs phone:text-sm @3xl:hidden">
              <LineSkeleton className="w-48" />
              <LineSkeleton size="sm:hidden" className="w-40" />
              <LineSkeleton className="w-24" />
            </span>
          </span>
          <Skeleton className="hidden h-4 w-28 @3xl:block" />
          <Skeleton className="hidden h-4 flex-1 @3xl:block" />
          <Skeleton className="ml-auto size-8" />
        </li>
      ))}
    </ul>
  );
}
