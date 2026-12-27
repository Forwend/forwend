"use client";

import { Badge, Button, type ButtonSize, buttonClasses, EmptyState, TONES } from "@forwend/ui-web";
import { AlertTriangle, Ban, Check, Clock, Link2, type LucideIcon, Plus } from "lucide-react";
import Link from "next/link";
import { useListLinksInfiniteQuery } from "@/features/links/api/links-api";
import { LINK_STATES } from "@/features/links/constants/links";
import { LINKS_COPY as COPY } from "@/features/links/constants/links-copy";
import { amountLabel, linkState } from "@/features/links/lib/links";
import type { LinkRow as PaymentLink } from "@/features/links/types/links";
import { DataTable, DataTableSkeleton } from "@/shared/components/data-table";
import { LoadError } from "@/shared/components/load-error";
import { PageTitle } from "@/shared/components/page-title";
import { PhoneBarCreate } from "@/shared/components/phone-bar";
import { RowName, RowTile } from "@/shared/components/row-tile";
import { APP_ROUTES } from "@/shared/config/routes";
import { MONEY_COPY } from "@/shared/constants/money-copy";

const linkHref = (link: PaymentLink) => `${APP_ROUTES.links}/${link.linkId}`;

function NewLinkLink({ className = "", size = "md" }: { className?: string; size?: ButtonSize }) {
  return (
    <Link href={APP_ROUTES.newLink} className={`${buttonClasses({ size })} ${className}`}>
      <Plus aria-hidden className="size-[var(--fw-icon-sm)]" />
      {COPY.add}
    </Link>
  );
}

const STATE_ICONS: Record<ReturnType<typeof linkState>, LucideIcon> = {
  [LINK_STATES.on]: Check,
  [LINK_STATES.off]: Ban,
  [LINK_STATES.ended]: Clock,
  [LINK_STATES.full]: Ban,
  [LINK_STATES.notReady]: AlertTriangle,
};

function StateBadge({ link }: { link: PaymentLink }) {
  const state = linkState(link, Date.now());
  const Icon = STATE_ICONS[state];
  return (
    <span
      data-status
      className="inline-flex flex-wrap gap-2 phone:*:h-5 phone:*:bg-transparent phone:*:px-0"
    >
      <Badge tone={state === LINK_STATES.on ? TONES.success : TONES.neutral}>
        <Icon aria-hidden className="size-3.5" />
        {COPY.states[state]}
      </Badge>
      {link.livemode ? null : <Badge tone={TONES.neutral}>{COPY.testMode}</Badge>}
    </span>
  );
}

/** The amount or its range with a small unit, as Money draws one. */
function LinkAmount({ link }: { link: PaymentLink }) {
  const label = amountLabel(link);
  const unit = label.endsWith(MONEY_COPY.usd) ? MONEY_COPY.usd : "";
  return (
    <span className="whitespace-nowrap">
      <span data-figures className="font-medium tabular-nums">
        {label.slice(0, label.length - unit.length)}
      </span>
      <span className="text-unit text-muted">{unit}</span>
    </span>
  );
}

export interface LinksTableProps {
  profileId: string;
  canWrite: boolean;
}

export function LinksTable({ profileId, canWrite }: LinksTableProps) {
  const list = useListLinksInfiniteQuery(profileId);
  const links = list.currentData?.pages.flatMap((page) => page.links) ?? [];
  const noLinks = Boolean(list.currentData) && links.length === 0;
  return (
    <section
      aria-labelledby="links-title"
      aria-busy={!list.currentData && !list.isError}
      className="flex flex-col gap-4"
    >
      <div className="flex items-center justify-between gap-3 max-sm:contents lg:contents">
        <PageTitle id="links-title">{COPY.title}</PageTitle>
        {canWrite && !noLinks ? (
          <>
            <NewLinkLink size="sm" className="max-sm:hidden lg:hidden" />
            <PhoneBarCreate href={APP_ROUTES.newLink} label={COPY.add} />
          </>
        ) : null}
      </div>
      {canWrite && !noLinks ? <NewLinkLink className="self-end max-lg:hidden" /> : null}

      {list.isError && !list.currentData ? (
        <LoadError
          page
          message={COPY.failed}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : !list.currentData ? (
        <DataTableSkeleton status count={2} className="fw-panel" />
      ) : links.length === 0 ? (
        <EmptyState
          page
          icon={Link2}
          title={COPY.empty}
          description={COPY.emptyBody}
          action={canWrite ? <NewLinkLink /> : undefined}
        />
      ) : (
        <DataTable
          label={COPY.title}
          rows={links}
          rowKey={(link) => link.linkId}
          rowHref={linkHref}
          rowLabel={(link) => link.title}
          columns={[
            {
              key: "link",
              header: COPY.columns.link,
              className: "w-[30%]",
              cell: (link) => <RowName icon={Link2}>{link.title}</RowName>,
            },
            {
              key: "address",
              header: COPY.columns.address,
              from: "md",
              cell: (link) => (
                <span className="block truncate font-mono text-xs text-muted">/l/{link.slug}</span>
              ),
            },
            {
              key: "amount",
              header: COPY.columns.amount,
              cell: (link) => <LinkAmount link={link} />,
            },
            {
              key: "status",
              header: COPY.columns.status,
              cell: (link) => <StateBadge link={link} />,
            },
            {
              key: "activity",
              header: COPY.columns.activity,
              from: "lg",
              cell: (link) => (
                <span className="text-muted">
                  {COPY.activity(link.visits, link.paid, link.reserved)}
                </span>
              ),
            },
          ]}
          phone={(link) => ({
            leading: <RowTile icon={Link2} />,
            title: link.title,
            detail: COPY.activity(link.visits, link.paid, link.reserved),
            value: <LinkAmount link={link} />,
            meta: <StateBadge link={link} />,
          })}
          footer={
            list.hasNextPage ? (
              <Button
                variant="secondary"
                size="sm"
                className="phone:w-full"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {COPY.loadMore}
              </Button>
            ) : undefined
          }
        />
      )}
      {list.error && list.currentData ? (
        <LoadError
          inline
          message={COPY.updateFailed}
          onRetry={() => void list.refetch()}
          retrying={list.isFetching}
        />
      ) : null}
    </section>
  );
}
