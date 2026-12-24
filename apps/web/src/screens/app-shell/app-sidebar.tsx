"use client";

import { IconButton, LogoMark, Tooltip } from "@forwend/ui-web";
import Link from "next/link";
import type { ReactElement } from "react";
import {
  AccountInitial,
  AccountMenu,
  AccountMenuSkeleton,
} from "@/features/auth/components/account-menu";
import { AUTH_COPY } from "@/features/auth/constants/auth-copy";
import { SetupGuide } from "@/features/onboarding/components/setup-guide";
import {
  ProfileSwitcher,
  ProfileSwitcherSkeleton,
} from "@/features/profiles/components/profile-switcher";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { isCurrentPage, navFor, pageAllowed } from "@/screens/app-shell/lib/app-nav";
import { APP_ROUTES } from "@/shared/config/routes";

const SIDEBAR_COPY = {
  home: "Forwend overview",
  nav: "Main",
} as const;

const ITEM = "flex min-h-6.5 shrink basis-9 pointer-coarse:min-h-11";

export interface AppSidebarProps {
  pathname: string;
  email: string;
  collapsed: boolean;
  pending: boolean; // the profiles are loading: the session is a placeholder
  menu: boolean; // false while the profile's kind and role are not known yet
}

export function AppSidebar({ pathname, email, collapsed, pending, menu }: AppSidebarProps) {
  const { profile: active, profiles, chooseProfile, signOut } = useAppSession();
  const named = (label: string, node: ReactElement) =>
    collapsed ? (
      <Tooltip content={label} side="right">
        {node}
      </Tooltip>
    ) : (
      node
    );

  return (
    <aside
      className={`fixed inset-y-0 left-0 hidden flex-col border-r border-line bg-surface lg:flex lg:[body:has([data-editor])_&]:hidden ${collapsed ? "w-16" : "w-64 xl:w-72"}`}
    >
      <div
        className={`flex h-16 shrink-0 items-center gap-2 border-b border-line ${collapsed ? "justify-center" : "px-3"}`}
      >
        {collapsed ? null : (
          <>
            <Link
              href={APP_ROUTES.home}
              aria-label={SIDEBAR_COPY.home}
              className="grid size-8 shrink-0 place-items-center rounded-sm text-ink outline-none focus-visible:outline-2 focus-visible:outline-focus"
            >
              <LogoMark className="size-6" />
            </Link>
            <span aria-hidden className="text-line-strong">
              /
            </span>
          </>
        )}
        <div className={collapsed ? "" : "min-w-0 flex-1"}>
          {pending ? (
            <ProfileSwitcherSkeleton compact={collapsed} />
          ) : (
            <ProfileSwitcher
              profiles={profiles}
              active={active}
              onSwitch={chooseProfile}
              compact={collapsed}
            />
          )}
        </div>
      </div>

      {/* The groups are no boxes of their own, so every row shrinks alike and the pages fit a short window.
          Shorter still, the foot's fade says that more follows. */}
      <nav
        aria-label={SIDEBAR_COPY.nav}
        className={`flex min-h-0 flex-1 flex-col gap-0.5 scroll-py-4 overflow-y-auto overscroll-contain pt-3 [scrollbar-width:none] after:pointer-events-none after:sticky after:bottom-0 after:h-4 after:shrink-0 after:bg-linear-to-t after:from-surface after:to-transparent ${collapsed ? "px-2" : "px-3"}`}
      >
        {(menu ? navFor(active) : []).map((group, index) => (
          <div key={group.label} className="contents">
            <h2
              className={
                collapsed
                  ? "sr-only"
                  : `shrink-0 px-3 pb-1 text-xs font-medium text-subtle ${index > 0 ? "pt-3" : ""}`
              }
            >
              {group.label}
            </h2>
            <ul className="contents">
              {group.items.map(({ href, label, icon: Icon }, row) => (
                <li
                  key={label}
                  className={`${ITEM} ${collapsed ? "justify-center" : ""} ${collapsed && index > 0 && row === 0 ? "mt-3" : ""}`}
                >
                  {named(
                    label,
                    <Link
                      href={href}
                      aria-current={isCurrentPage(pathname, href) ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-md text-sm outline-none focus-visible:outline-2 focus-visible:outline-focus text-muted hover:transition-colors hover:bg-surface-2 active:bg-[color-mix(in_oklab,var(--fw-ink)_6%,var(--fw-surface-2))] hover:text-ink aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium aria-[current=page]:text-ink ${collapsed ? "w-9 justify-center" : "min-w-0 flex-1 px-3"}`}
                    >
                      <Icon aria-hidden className="size-[var(--fw-icon-sm)] shrink-0" />
                      <span className={collapsed ? "sr-only" : ""}>{label}</span>
                    </Link>,
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      {collapsed || pending ? null : (
        <div className="px-3 pb-3 empty:hidden">
          <SetupGuide key={`${active.profileId}:${active.livemode}`} />
        </div>
      )}
      <div className={`border-t border-line ${collapsed ? "grid place-items-center py-3" : "p-3"}`}>
        {pending ? (
          <AccountMenuSkeleton compact={collapsed} />
        ) : collapsed ? (
          <AccountMenu
            email={email}
            onSignOut={signOut}
            settings={pageAllowed(active, APP_ROUTES.settings)}
            side="right"
            trigger={
              <IconButton label={`${AUTH_COPY.account}: ${email}`} size="md">
                <AccountInitial email={email} />
              </IconButton>
            }
          />
        ) : (
          <AccountMenu
            email={email}
            onSignOut={signOut}
            settings={pageAllowed(active, APP_ROUTES.settings)}
          />
        )}
      </div>
    </aside>
  );
}
