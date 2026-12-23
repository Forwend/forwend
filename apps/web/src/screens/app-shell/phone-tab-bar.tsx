"use client";

import { Sheet } from "@forwend/ui-web";
import { ChevronRight, ChevronsUpDown, Home, Menu, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AUTH_COPY } from "@/features/auth/constants/auth-copy";
import { SetupGuide } from "@/features/onboarding/components/setup-guide";
import { ProfileAvatar } from "@/features/profiles/components/profile-avatar";
import { PROFILES_COPY } from "@/features/profiles/constants/profiles-copy";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { profileLabel } from "@/features/profiles/lib/profile";
import { NAV } from "@/screens/app-shell/constants/app-nav";
import {
  isCurrentPage,
  navFor,
  pageAllowed,
  SETTINGS_PATHS,
} from "@/screens/app-shell/lib/app-nav";
import { APP_ROUTES } from "@/shared/config/routes";
import { useDesktop } from "@/shared/hooks/use-desktop";

const TAB_COPY = { home: "Home", nav: "Main", more: "More" } as const;
const TABS = [
  { ...NAV.overview, label: TAB_COPY.home, icon: Home },
  NAV.transactions,
  NAV.balances,
] as const;
const TAB =
  "flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-1 text-xs font-medium text-muted outline-none hover:transition-colors hover:bg-surface-2 active:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus data-[active=true]:bg-surface-2 data-[active=true]:text-ink phone:min-h-13 phone:bg-transparent phone:text-2xs phone:data-[active=true]:bg-transparent phone:data-[active=true]:font-semibold";
const CARD =
  "overflow-hidden rounded-md border border-line bg-surface divide-y divide-line phone:-mx-4 phone:rounded-none phone:border-0 phone:bg-transparent";
const ROW =
  "group flex min-h-14 w-full items-center gap-3 px-3 text-left text-sm font-medium text-ink outline-none hover:bg-surface-2 active:bg-surface-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus phone:px-4";
const ROW_ICON =
  "grid size-9 shrink-0 place-items-center rounded-sm bg-surface-2 text-muted group-aria-[current=page]:text-accent";
const HEADING = "px-1 pb-2 text-xs font-medium text-muted phone:px-0 phone:text-note";
// Phones: every place at once as tiles, like the overview's actions. They wrap to three columns on a narrow phone.
const PLACES = `${CARD} phone:mx-0 phone:grid phone:grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] phone:gap-x-2 phone:gap-y-3 phone:divide-y-0`;
const PLACE =
  "phone:min-h-0 phone:flex-col phone:gap-1.75 phone:px-0 phone:text-xs phone:whitespace-nowrap phone:hover:bg-transparent phone:active:bg-transparent";
const PLACE_ICON =
  "phone:h-12.5 phone:w-full phone:rounded-tile phone:text-ink phone:group-active:bg-segment phone:group-aria-[current=page]:bg-primary phone:group-aria-[current=page]:text-on-primary";

export interface PhoneTabBarProps {
  pathname: string;
  onProfiles: () => void;
  pending: boolean; // the profiles are loading: More waits for them
}

export function PhoneTabBar({ pathname, onProfiles, pending }: PhoneTabBarProps) {
  const { profile: active } = useAppSession();
  const [open, setOpen] = useState(false);
  const tabs = TABS.filter(({ href }) => pageAllowed(active, href));
  const primary = tabs.some(({ href }) => isCurrentPage(pathname, href));
  const groups = navFor(active)
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !TABS.some((tab) => tab.href === item.href)),
    }))
    .filter((group) => group.items.length > 0);
  const pageLink = (href: string) => ({
    href,
    onClick: () => setOpen(false),
    "aria-current": isCurrentPage(pathname, href) ? ("page" as const) : undefined,
    className: ROW,
  });

  const desktop = useDesktop();
  useEffect(() => {
    if (desktop) setOpen(false);
  }, [desktop]);

  return (
    <>
      <nav
        aria-label={TAB_COPY.nav}
        className="max-sm:[body:has([data-phone-flow])_&]:hidden fixed inset-x-0 bottom-0 z-[var(--fw-z-nav)] border-t border-line bg-surface phone:border-0 phone:bg-bg phone:fw-fade-up max-sm:[body:has([data-phone-action])_&]:before:hidden phone:pt-1 phone:pb-[calc(.25rem+env(safe-area-inset-bottom,0px))] pl-[max(.5rem,env(safe-area-inset-left))] pr-[max(.5rem,env(safe-area-inset-right))] pt-2 pb-[calc(.5rem+env(safe-area-inset-bottom,0px))] lg:hidden"
      >
        <ul className="mx-auto grid max-w-lg grid-flow-col auto-cols-fr gap-1">
          {tabs.map(({ href, label, icon: Icon }) => {
            const current = isCurrentPage(pathname, href);
            return (
              <li key={href} className="grid min-w-0">
                <Link
                  href={href}
                  aria-current={current ? "page" : undefined}
                  data-active={current}
                  className={TAB}
                >
                  <Icon aria-hidden className="size-6" />
                  {label}
                </Link>
              </li>
            );
          })}
          <li className="grid min-w-0">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={open}
              aria-current={!primary ? "true" : undefined}
              data-active={!primary || open}
              disabled={pending}
              onClick={() => setOpen(true)}
              className={TAB}
            >
              <Menu aria-hidden className="size-6" />
              {TAB_COPY.more}
            </button>
          </li>
        </ul>
      </nav>
      <Sheet open={open} onOpenChange={setOpen} title={TAB_COPY.more}>
        <div className="flex flex-col gap-6">
          {open && !pending ? <SetupGuide key={`${active.profileId}:${active.livemode}`} /> : null}
          <div className={CARD}>
            <button
              type="button"
              aria-haspopup="dialog"
              onClick={() => {
                setOpen(false);
                onProfiles();
              }}
              className={`${ROW} min-h-16`}
            >
              <ProfileAvatar kind={active.kind} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-base">{profileLabel(active)}</span>{" "}
                <span className="block text-sm font-normal text-muted">
                  {PROFILES_COPY.switchProfile}
                </span>
              </span>
              <ChevronsUpDown aria-hidden className="size-5 shrink-0 text-muted" />
            </button>
            {pageAllowed(active, APP_ROUTES.settings) ? (
              <Link
                {...pageLink(APP_ROUTES.settings)}
                aria-current={SETTINGS_PATHS.includes(pathname) ? "page" : undefined}
              >
                <span className={`${ROW_ICON} phone:size-11`}>
                  <Settings aria-hidden className="size-5" />
                </span>
                {AUTH_COPY.settings}
                <ChevronRight aria-hidden className="ml-auto size-4 text-muted" />
              </Link>
            ) : null}
          </div>
          <nav aria-label={TAB_COPY.more} className="flex flex-col gap-6">
            {groups.map((group) => (
              <div key={group.label}>
                <h3 className={HEADING}>{group.label}</h3>
                <ul className={PLACES}>
                  {group.items.map(({ href, label, icon: Icon }) => (
                    <li key={label}>
                      <Link {...pageLink(href)} className={`${ROW} ${PLACE}`}>
                        <span className={`${ROW_ICON} ${PLACE_ICON}`}>
                          <Icon aria-hidden className="size-5" />
                        </span>
                        {label}
                        <ChevronRight
                          aria-hidden
                          className="ml-auto size-4 text-muted phone:hidden"
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
      </Sheet>
    </>
  );
}
