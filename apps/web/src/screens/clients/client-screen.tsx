"use client";

import { buttonClasses, DetailList, DetailRow, Skeleton } from "@forwend/ui-web";
import { FilePlus2, Pencil, UserRound } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useGetClientQuery } from "@/features/clients/api/clients-api";
import { ClientActions } from "@/features/clients/components/client-actions";
import { CLIENTS_COPY as COPY } from "@/features/clients/constants/clients-copy";
import { RESTART_PARAMS } from "@/features/invoices/constants/invoices";
import { PERMISSIONS } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can } from "@/features/profiles/lib/profile";
import { ClientInvoices } from "@/screens/clients/client-invoices";
import { notFound } from "@/shared/api/api-error";
import { DataTableSkeleton } from "@/shared/components/data-table";
import {
  DetailHeader,
  DetailHeaderSkeleton,
  DetailsPanelSkeleton,
  RECORD_COLUMNS,
} from "@/shared/components/detail-header";
import { initials } from "@/shared/components/initials-avatar";
import { LoadError } from "@/shared/components/load-error";
import { RecordLink } from "@/shared/components/record-link";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { APP_ROUTES } from "@/shared/config/routes";
import { PANEL_TITLE } from "@/shared/constants/panel";
import { countryName } from "@/shared/lib/countries";
import { shortDate } from "@/shared/lib/dates";

export interface ClientScreenProps {
  clientId: string;
}

export function ClientScreen({ clientId }: ClientScreenProps) {
  const { profile } = useAppSession();
  const read = useGetClientQuery({ profileId: profile.profileId, clientId });
  // Once deleted, the page waits to leave instead of saying the client is gone.
  const [deleted, setDeleted] = useState(false);
  const client = read.currentData;

  if (!client || deleted) {
    return notFound(read.error) && !deleted ? (
      <p className="text-muted">
        {COPY.gone} <RecordLink href={APP_ROUTES.clients}>{COPY.backToList}</RecordLink>
      </p>
    ) : read.isError && !deleted ? (
      <LoadError
        message={COPY.failed}
        onRetry={() => void read.refetch()}
        retrying={read.isFetching}
      />
    ) : (
      <div className="flex flex-col gap-6">
        <DetailHeaderSkeleton
          back={{ href: APP_ROUTES.clients, label: COPY.title }}
          icon={<UserRound aria-hidden />}
          actions={
            <>
              <Skeleton className="h-10 w-32" />
              <Skeleton className="h-10 w-20" />
              <Skeleton className="size-10" />
            </>
          }
        />
        <div aria-hidden className={RECORD_COLUMNS}>
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex items-start justify-between gap-3 phone:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-base font-semibold text-ink">{COPY.invoices}</p>
                <LineSkeleton size="text-xs phone:hidden" className="w-48 max-w-full" />
              </div>
              <Skeleton className="h-8 w-28 shrink-0 phone:h-9" />
            </div>
            <DataTableSkeleton leading={false} status="end" count={3} className="fw-panel" />
          </div>
          <DetailsPanelSkeleton title={COPY.details} rows={7} />
        </div>
      </div>
    );
  }

  const none = <span className="text-subtle">{COPY.none}</span>;
  const letters = initials(client.name);
  return (
    <div className="flex flex-col gap-6">
      <DetailHeader
        back={{ href: APP_ROUTES.clients, label: COPY.title }}
        icon={
          letters ? (
            <span aria-hidden className="text-sm font-medium">
              {letters}
            </span>
          ) : (
            <UserRound aria-hidden />
          )
        }
        title={client.name}
        meta={
          client.email || client.country ? (
            <>
              {client.email ? <span>{client.email}</span> : null}
              {client.country ? <span>{countryName(client.country)}</span> : null}
            </>
          ) : null
        }
        actions={
          <>
            {can(profile, PERMISSIONS.invoicesWrite) ? (
              <Link
                href={`${APP_ROUTES.newInvoice}?${RESTART_PARAMS.client}=${encodeURIComponent(client.clientId)}`}
                data-main=""
                className={buttonClasses({ variant: "primary" })}
              >
                <FilePlus2 aria-hidden className="size-[var(--fw-icon-sm)]" />
                {COPY.newInvoice}
              </Link>
            ) : null}
            <Link
              href={`${APP_ROUTES.clients}/${client.clientId}/edit`}
              className={buttonClasses({ variant: "secondary" })}
            >
              <Pencil aria-hidden className="size-[var(--fw-icon-sm)]" />
              {COPY.edit}
            </Link>
            <ClientActions
              profileId={profile.profileId}
              client={client}
              onDeleted={() => setDeleted(true)}
            />
          </>
        }
      />
      <div className={RECORD_COLUMNS}>
        <ClientInvoices profileId={profile.profileId} client={client} />
        <section aria-labelledby="client-details" className="fw-panel min-w-0 xl:sticky xl:top-20">
          <h2 id="client-details" className={PANEL_TITLE}>
            {COPY.details}
          </h2>
          <DetailList>
            <DetailRow term={COPY.columns.email}>{client.email ?? none}</DetailRow>
            <DetailRow term={COPY.addressRow} stacked={Boolean(client.address)}>
              {client.address ?? none}
            </DetailRow>
            <DetailRow term={COPY.countryRow}>{countryName(client.country) ?? none}</DetailRow>
            <DetailRow term={COPY.taxIdRow}>{client.taxId ?? none}</DetailRow>
            <DetailRow term={COPY.referenceRow}>{client.reference ?? none}</DetailRow>
            <DetailRow term={COPY.remindersRow}>
              {client.reminders ? COPY.remindersOn : COPY.remindersOff}
            </DetailRow>
            <DetailRow term={COPY.updated}>{shortDate(client.updatedAt)}</DetailRow>
          </DetailList>
        </section>
      </div>
    </div>
  );
}
