"use client";

import { THEMES } from "@forwend/design-tokens";
import {
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
  RowButton,
  rowButtonClasses,
  Skeleton,
  useTheme,
} from "@forwend/ui-web";
import { ChevronsUpDown, LogOut, Moon, Settings } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { AUTH_COPY } from "@/features/auth/constants/auth-copy";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { APP_ROUTES } from "@/shared/config/routes";

export interface AccountMenuProps {
  email: string;
  onSignOut: () => void;
  settings?: boolean;
  trigger?: ReactNode;
  side?: "top" | "bottom" | "right";
}

export function AccountMenu({
  email,
  onSignOut,
  settings = false,
  trigger,
  side = "top",
}: AccountMenuProps) {
  const [theme, setTheme] = useTheme();
  return (
    <Menu>
      <MenuTrigger asChild>
        {trigger ?? (
          <RowButton size="md">
            <AccountInitial email={email} />
            <span className="min-w-0 flex-1">
              <span className="sr-only">{AUTH_COPY.account}: </span>
              <span className="block truncate text-sm font-medium text-ink">{email}</span>
            </span>
            <ChevronsUpDown aria-hidden className="size-[var(--fw-icon-md)] shrink-0 text-muted" />
          </RowButton>
        )}
      </MenuTrigger>
      <MenuContent side={side} className="w-64">
        <MenuLabel className="truncate">{email}</MenuLabel>
        <MenuCheckboxItem
          checked={theme === THEMES.dark}
          onCheckedChange={(dark) => setTheme(dark ? THEMES.dark : THEMES.light)}
        >
          <Moon aria-hidden className="size-[var(--fw-icon-md)]" />
          {AUTH_COPY.darkMode}
        </MenuCheckboxItem>
        {settings ? (
          <MenuItem asChild>
            <Link href={APP_ROUTES.account}>
              <Settings aria-hidden className="size-[var(--fw-icon-md)]" />
              {AUTH_COPY.settings}
            </Link>
          </MenuItem>
        ) : null}
        <MenuSeparator />
        <MenuItem onSelect={onSignOut}>
          <LogOut aria-hidden className="size-[var(--fw-icon-md)]" />
          {AUTH_COPY.signOut}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

export interface AccountInitialProps {
  email: string;
}

export function AccountInitial({ email }: AccountInitialProps) {
  return (
    <span
      aria-hidden
      className="grid size-8 shrink-0 place-items-center rounded-pill bg-surface-2 text-sm font-semibold text-ink ring-1 ring-line"
    >
      {email.charAt(0).toUpperCase() || "?"}
    </span>
  );
}

export interface AccountMenuSkeletonProps {
  compact?: boolean;
}

/** The account menu's place while the profiles load: the row, or with compact the round button. */
export function AccountMenuSkeleton({ compact = false }: AccountMenuSkeletonProps) {
  return compact ? (
    <span aria-hidden className="grid size-10 place-items-center">
      <Skeleton className="size-8 rounded-pill" />
    </span>
  ) : (
    <div aria-hidden className={rowButtonClasses("md")}>
      <Skeleton className="size-8 shrink-0 rounded-pill" />
      <span className="min-w-0 flex-1">
        <LineSkeleton size="text-sm" className="w-36" />
      </span>
      <ChevronsUpDown className="size-[var(--fw-icon-md)] shrink-0 text-muted" />
    </div>
  );
}
