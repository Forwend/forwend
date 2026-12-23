"use client";

import { type ButtonSize, buttonClasses } from "@forwend/ui-web";
import { Plus, Store as StoreIcon } from "lucide-react";
import Link from "next/link";
import { useListStoresQuery } from "@/features/stores/api/stores-api";
import { STORES_COPY as COPY } from "@/features/stores/constants/stores-copy";
import type { Store } from "@/features/stores/types/stores";
import { DataTable, DataTableSkeleton } from "@/shared/components/data-table";
import { LoadError } from "@/shared/components/load-error";
import { PageTitle } from "@/shared/components/page-title";
import { PhoneBarCreate } from "@/shared/components/phone-bar";
import { RowTile } from "@/shared/components/row-tile";
import { APP_ROUTES } from "@/shared/config/routes";

const storeHref = (store: Store) => `${APP_ROUTES.stores}/${store.storeId}`;

function AddStoreLink({ className = "", size = "md" }: { className?: string; size?: ButtonSize }) {
  return (
    <Link href={APP_ROUTES.newStore} className={`${buttonClasses({ size })} ${className}`}>
      <Plus aria-hidden className="size-[var(--fw-icon-sm)]" />
      {COPY.add}
    </Link>
  );
}

export interface StoresTableProps {
  profileId: string;
  closeLabel: (seconds: number) => string;
  canAdd: boolean;
}

export function StoresTable({ profileId, closeLabel, canAdd }: StoresTableProps) {
  const list = useListStoresQuery(profileId);
  const stores = list.currentData ?? [];
  const origins = (store: Store) =>
    store.allowedOrigins.length === 0
      ? COPY.noOrigins
      : store.allowedOrigins.length === 1
        ? store.allowedOrigins[0]
        : COPY.originCount(store.allowedOrigins.length);

  return (
    <section
      aria-labelledby="stores-title"
      aria-busy={!list.currentData && !list.isError}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-3 max-sm:contents lg:contents">
        <PageTitle id="stores-title">{COPY.title}</PageTitle>
        {canAdd ? (
          <>
            <AddStoreLink size="sm" className="max-sm:hidden lg:hidden" />
            <PhoneBarCreate href={APP_ROUTES.newStore} label={COPY.add} />
          </>
        ) : null}
      </div>
      {canAdd ? <AddStoreLink className="self-end max-lg:hidden" /> : null}

      {list.isError && !list.currentData ? (
        <LoadError
          page
          message={COPY.failed}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : !list.currentData ? (
        <DataTableSkeleton status="phone" count={2} className="fw-panel" />
      ) : (
        <DataTable
          label={COPY.title}
          rows={stores}
          rowKey={(store) => store.storeId}
          rowHref={storeHref}
          rowLabel={(store) => store.name}
          columns={[
            {
              key: "store",
              header: COPY.columns.store,
              className: "w-[30%]",
              cell: (store) => <span className="font-medium text-ink">{store.name}</span>,
            },
            {
              key: "closes",
              header: COPY.columns.closes,
              cell: (store) => (
                <span className="text-muted">{closeLabel(store.defaultExpiresIn)}</span>
              ),
            },
            {
              key: "origins",
              header: COPY.columns.origins,
              from: "md",
              cell: (store) => (
                <span title={store.allowedOrigins.join(", ")} className="text-muted">
                  {origins(store)}
                </span>
              ),
            },
            {
              key: "project",
              header: COPY.columns.projectId,
              from: "xl",
              cell: (store) => (
                <span title={store.storeId} className="font-mono text-xs text-muted">
                  {store.storeId}
                </span>
              ),
            },
          ]}
          phone={(store) => ({
            leading: <RowTile icon={StoreIcon} />,
            title: store.name,
            detail: origins(store),
            value: (
              <span className="text-muted phone:hidden">{closeLabel(store.defaultExpiresIn)}</span>
            ),
            meta: (
              <span className="hidden phone:inline">
                {COPY.closesIn(closeLabel(store.defaultExpiresIn))}
              </span>
            ),
          })}
        />
      )}
    </section>
  );
}
