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

const ROW =
  "flex min-h-9 items-center gap-3 rounded-md text-sm outline-none pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-focus";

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
      className={`fixed inset-y-0 left-0 hidden flex-col border-r border-line bg-surface lg:flex lg:[body:has([data-editor])_&]:hidden ${collapsed ? "w-16" : "w-64"}`}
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

      <nav
        aria-label={SIDEBAR_COPY.nav}
        className={`flex flex-1 flex-col overflow-y-auto overscroll-contain py-3 ${collapsed ? "gap-3 px-2" : "gap-4 px-3"}`}
      >
        {(menu ? navFor(active) : []).map((group) => (
          <div key={group.label}>
            <h2 className={collapsed ? "sr-only" : "px-3 pb-2 text-xs font-medium text-subtle"}>
              {group.label}
            </h2>
            <ul className="flex flex-col gap-0.5">
              {group.items.map(({ href, label, icon: Icon }) => (
                <li key={label} className={collapsed ? "grid justify-center" : ""}>
                  {href
                    ? named(
                        label,
                        <Link
                          href={href}
                          aria-current={isCurrentPage(pathname, href) ? "page" : undefined}
                          className={`${ROW} text-muted hover:transition-colors hover:bg-surface-2 active:bg-[color-mix(in_oklab,var(--fw-ink)_6%,var(--fw-surface-2))] hover:text-ink aria-[current=page]:bg-surface-2 aria-[current=page]:font-medium aria-[current=page]:text-ink ${collapsed ? "w-9 justify-center" : "px-3"}`}
                        >
                          <Icon aria-hidden className="size-[var(--fw-icon-sm)] shrink-0" />
                          <span className={collapsed ? "sr-only" : ""}>{label}</span>
                        </Link>,
                      )
                    : named(
                        AUTH_COPY.comingSoon(label),
                        <span
                          tabIndex={collapsed ? 0 : undefined}
                          className={`${ROW} text-subtle ${collapsed ? "w-9 justify-center" : "px-3"}`}
                        >
                          <Icon aria-hidden className="size-[var(--fw-icon-sm)] shrink-0" />
                          <span className={collapsed ? "sr-only" : ""}>{label}</span>
                          <span className={collapsed ? "sr-only" : "ml-auto text-xs"}>
                            {AUTH_COPY.soon}
                          </span>
                        </span>,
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
