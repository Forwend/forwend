"use client";

import { RowButton, Sheet } from "@forwend/ui-web";
import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect } from "react";
import { ProfileAvatar } from "@/features/profiles/components/profile-avatar";
import { PROFILES_COPY } from "@/features/profiles/constants/profiles-copy";
import { profileLabel } from "@/features/profiles/lib/profile";
import type { Profile } from "@/features/profiles/types/profile";
import { APP_ROUTES } from "@/shared/config/routes";
import { useDesktop } from "@/shared/hooks/use-desktop";

export interface ProfileSheetProps {
  profiles: Profile[];
  active: Profile;
  onSwitch: (profileId: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children?: ReactNode; // the account's own rows, under the profiles
}

export function ProfileSheet({
  profiles,
  active,
  onSwitch,
  open,
  onOpenChange,
  children,
}: ProfileSheetProps) {
  const desktop = useDesktop();
  // Close when the window turns desktop-wide, or the sheet stays over the page.
  useEffect(() => {
    if (desktop && open) onOpenChange(false);
  }, [desktop, open, onOpenChange]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={PROFILES_COPY.profiles}>
      <ul className="flex flex-col gap-1">
        {profiles.map((p) => {
          const current = p.profileId === active.profileId;
          return (
            <li key={p.profileId}>
              <RowButton
                aria-current={current || undefined}
                onClick={() => {
                  onSwitch(p.profileId);
                  onOpenChange(false);
                }}
              >
                <ProfileAvatar kind={p.kind} />
                <span className="min-w-0 flex-1 truncate">{profileLabel(p)}</span>
                {current ? <Check aria-hidden className="size-[var(--fw-icon-md)]" /> : null}
              </RowButton>
            </li>
          );
        })}
      </ul>
      <div className="mt-2 border-t border-line pt-2 phone:mt-1 phone:border-0 phone:pt-0">
        <Link
          href={APP_ROUTES.newProfile}
          onClick={() => onOpenChange(false)}
          className="flex min-h-14 items-center gap-3 rounded-md px-2 text-ink phone:min-h-16 phone:gap-3.5 phone:font-medium outline-none hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus"
        >
          <span className="grid size-9 place-items-center rounded-md border border-dashed border-line-strong text-muted phone:size-11">
            <Plus aria-hidden className="size-[var(--fw-icon-md)]" />
          </span>
          {PROFILES_COPY.newProfile}
        </Link>
      </div>
      {children}
    </Sheet>
  );
}
