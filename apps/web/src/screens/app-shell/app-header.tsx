"use client";

import { Button, IconButton, Skeleton } from "@forwend/ui-web";
import { skipToken } from "@reduxjs/toolkit/query";
import { ChevronRight, PanelLeftClose, PanelLeftOpen, QrCode, Search, Send } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import {
  AccountInitial,
  AccountMenu,
  AccountMenuSkeleton,
} from "@/features/auth/components/account-menu";
import { AUTH_COPY } from "@/features/auth/constants/auth-copy";
import { BALANCES_COPY } from "@/features/balances/constants/balances-copy";
import { useGetProfileInvoiceQuery } from "@/features/invoices/api/invoices-api";
import { invoiceNumber } from "@/features/invoices/lib/invoices";
import { DeveloperModeBadge } from "@/features/profiles/components/developer-mode-badge";
import { PERMISSIONS, PROFILE_KINDS } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can, profileLabel } from "@/features/profiles/lib/profile";
import type { Profile } from "@/features/profiles/types/profile";
import { NotificationsMenu } from "@/features/transactions/components/notifications-menu";
import { breadcrumb, pageAllowed } from "@/screens/app-shell/lib/app-nav";
import type { Crumb } from "@/screens/app-shell/types/app-nav";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { APP_ROUTES } from "@/shared/config/routes";

const SEARCH_TRIGGER =
  "relative h-10 items-center gap-2 rounded-md bg-surface-2 px-3.5 text-sm text-muted outline-none pointer-coarse:h-11 transition-colors duration-[var(--fw-duration-fast)] hover:text-ink active:bg-[color-mix(in_oklab,var(--fw-ink)_6%,var(--fw-surface-2))] focus-visible:outline-2 focus-visible:outline-focus";

const CRUMB =
  "block truncate rounded-sm text-muted outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-focus aria-[current=page]:font-medium aria-[current=page]:text-ink";

const HEADER_COPY = {
  breadcrumb: "Breadcrumb",
  search: "Search",
  searchOrJump: "Search or jump to",
  searchShortcut: "⌘K",
  collapse: "Collapse sidebar",
  expand: "Expand sidebar",
} as const;

export interface AppHeaderProps {
  pathname: string;
  email: string;
  onSearch: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  pending: boolean; // the profiles are loading: the session is a placeholder, so its actions wait (inert)
}

export function AppHeader({
  pathname,
  email,
  onSearch,
  collapsed,
  onToggleCollapsed,
  pending,
}: AppHeaderProps) {
  const { profile: active, signOut, openReceive, openSend } = useAppSession();
  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const money = can(active, PERMISSIONS.moneyRead);
  const viewAll =
    active.kind !== PROFILE_KINDS.personal && pageAllowed(active, APP_ROUTES.payments)
      ? APP_ROUTES.payments
      : APP_ROUTES.transactions;
  return (
    <header className="max-sm:[body:has([data-phone-flow])_&]:hidden lg:[body:has([data-editor])_&]:hidden sticky top-0 z-[var(--fw-z-nav)] flex min-h-16 items-center gap-2 border-b border-line bg-[color-mix(in_oklab,var(--fw-bg)_88%,transparent)] fw-safe-x pt-[env(safe-area-inset-top)] backdrop-blur-md sm:gap-3">
      <div className="lg:hidden">
        {pending ? (
          <AccountMenuSkeleton compact />
        ) : (
          <AccountMenu
            email={email}
            onSignOut={signOut}
            side="bottom"
            trigger={
              <IconButton label={`${AUTH_COPY.account}: ${email}`} size="md">
                <AccountInitial email={email} />
              </IconButton>
            }
          />
        )}
      </div>
      <button
        type="button"
        inert={pending}
        onClick={onSearch}
        className={`${SEARCH_TRIGGER} flex min-w-0 flex-1 lg:hidden`}
      >
        <Search aria-hidden className="size-[var(--fw-icon-sm)]" />
        {HEADER_COPY.search}
      </button>

      <div className="-ml-2 hidden lg:block">
        <IconButton
          label={collapsed ? HEADER_COPY.expand : HEADER_COPY.collapse}
          aria-expanded={!collapsed}
          size="md"
          onClick={onToggleCollapsed}
        >
          <CollapseIcon aria-hidden className="size-[var(--fw-icon-md)]" />
        </IconButton>
      </div>
      {pending ? (
        <div aria-hidden className="hidden min-w-0 flex-1 lg:block">
          <LineSkeleton size="text-sm" className="w-56" />
        </div>
      ) : (
        <Breadcrumb active={active} pathname={pathname} />
      )}
      <DeveloperModeBadge />
      <button
        type="button"
        inert={pending}
        onClick={onSearch}
        className={`${SEARCH_TRIGGER} hidden w-72 lg:flex`}
      >
        <Search aria-hidden className="size-[var(--fw-icon-sm)]" />
        <span className="flex-1 text-left">{HEADER_COPY.searchOrJump}</span>
        <kbd className="rounded-sm border border-line bg-surface px-1.5 font-mono text-2xs text-muted">
          {HEADER_COPY.searchShortcut}
        </kbd>
      </button>

      <div inert={pending} className="contents">
        <NotificationsMenu profileId={active.profileId} transfers={money} viewAllHref={viewAll} />
      </div>

      <div inert={pending} className="hidden items-center gap-2 lg:flex">
        {openSend ? (
          <Button variant="secondary" onClick={openSend}>
            <Send aria-hidden className="size-[var(--fw-icon-sm)]" />
            {BALANCES_COPY.send}
          </Button>
        ) : null}
        {money ? (
          <Button onClick={openReceive}>
            <QrCode aria-hidden className="size-[var(--fw-icon-sm)]" />
            {BALANCES_COPY.receive}
          </Button>
        ) : null}
      </div>
    </header>
  );
}

function Breadcrumb({ active, pathname }: { active: Profile; pathname: string }) {
  const { trail, invoiceId } = breadcrumb(pathname, active.kind);
  const invoice = useGetProfileInvoiceQuery(
    invoiceId ? { profileId: active.profileId, invoiceId, summary: true } : skipToken,
  );
  const number: Crumb | null = invoice.data
    ? { label: invoiceNumber(invoice.data.number), href: pathname }
    : null;
  const crumbs = [
    { label: profileLabel(active), href: APP_ROUTES.home },
    ...trail,
    ...(invoiceId && !invoice.isError ? [number] : []),
  ];
  return (
    <nav aria-label={HEADER_COPY.breadcrumb} className="hidden min-w-0 flex-1 lg:block">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {crumbs.map((crumb, i) => (
          <Fragment key={crumb?.label ?? "loading"}>
            {i > 0 ? (
              <li aria-hidden>
                <ChevronRight className="size-[var(--fw-icon-sm)] text-subtle" />
              </li>
            ) : null}
            <li className="min-w-0">
              {crumb ? (
                <Link
                  href={crumb.href}
                  aria-current={i === crumbs.length - 1 ? "page" : undefined}
                  className={CRUMB}
                >
                  {crumb.label}
                </Link>
              ) : (
                <Skeleton className="h-4 w-16" />
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
