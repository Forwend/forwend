"use client";

import { Button, buttonClasses, EmptyState } from "@forwend/ui-web";
import { ArrowLeftRight, SearchX } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useFindRecordQuery,
  useSaveProfileModeMutation,
} from "@/features/profiles/api/profiles-api";
import { PERMISSIONS, PROFILE_KINDS } from "@/features/profiles/constants/profile";
import {
  RECORD_MISSING_COPY as COPY,
  DEVELOPER_MODE_COPY,
} from "@/features/profiles/constants/profiles-copy";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { can } from "@/features/profiles/lib/profile";
import type { Profile, RecordKind } from "@/features/profiles/types/profile";
import { invalidValue, notFound } from "@/shared/api/api-error";
import { LoadError } from "@/shared/components/load-error";
import { APP_ROUTES } from "@/shared/config/routes";

export interface RecordMissingProps {
  kind: RecordKind;
  recordId: string;
}

/** A record page whose record the open profile can't show: it offers the profile and the mode that can. */
export function RecordMissing({ kind, recordId }: RecordMissingProps) {
  const { profile, profiles, chooseProfile } = useAppSession();
  const pathname = usePathname();
  const place = useFindRecordQuery({ kind, recordId });
  const [saveMode, saving] = useSaveProfileModeMutation();
  // A lookup that fails keeps the last answer in currentData.
  const found = place.isError ? undefined : place.currentData;
  const holder = profiles.find((p) => p.profileId === found?.profileId);

  if (place.isError && !notFound(place.error)) {
    return (
      <LoadError
        page
        message={COPY.failed(nounOf(kind, profile))}
        onRetry={() => void place.refetch()}
      />
    );
  }
  // Once the mode is saved, the page reads the record again.
  if (place.isFetching || (holder && saving.isSuccess)) {
    return <div data-page-empty="" aria-busy="true" className="min-h-64" />;
  }
  const elsewhere = holder?.profileId !== profile.profileId;
  // The open profile's own 404 means the other mode, also when its mode was changed in another tab.
  const livemode =
    found && holder && !(elsewhere && found.livemode === holder.livemode) ? found.livemode : null;
  if (!holder || (!elsewhere && livemode === null)) {
    const noun = nounOf(kind, profile);
    return (
      <EmptyState
        page
        icon={SearchX}
        title={COPY.missing(noun)}
        description={COPY.missingHint}
        action={<BackToList kind={kind} noun={noun} />}
      />
    );
  }
  const noun = nounOf(kind, holder);
  const allowed = livemode === null || can(holder, PERMISSIONS.tokensWrite);
  async function open(at: Profile) {
    if (livemode !== null) {
      const saved = await saveMode({ profileId: at.profileId, livemode });
      if (saved.error) return;
    }
    // A slow save must not pull back someone who has left the page.
    if (elsewhere && window.location.pathname === pathname) chooseProfile(at.profileId, pathname);
  }
  return (
    <EmptyState
      page
      icon={ArrowLeftRight}
      title={elsewhere ? COPY.inProfile(noun, holder.name, livemode) : COPY.inMode(noun, livemode)}
      description={
        livemode === null
          ? undefined
          : allowed
            ? COPY.modeHint(livemode)
            : `${COPY.modeHint(livemode)} ${DEVELOPER_MODE_COPY.ownersOnly}`
      }
      action={
        allowed ? (
          <div className="flex flex-col items-center gap-3">
            <Button size="sm" loading={saving.isLoading} onClick={() => void open(holder)}>
              {COPY.open(elsewhere, livemode)}
            </Button>
            {saving.isError ? (
              <p role="alert" className="text-sm text-danger">
                {invalidValue(saving.error)
                  ? DEVELOPER_MODE_COPY.noLive
                  : DEVELOPER_MODE_COPY.saveFailed}
              </p>
            ) : null}
          </div>
        ) : (
          <BackToList kind={kind} noun={nounOf(kind, profile)} />
        )
      }
    />
  );
}

function BackToList({ kind, noun }: { kind: RecordKind; noun: string }) {
  return (
    <Link href={APP_ROUTES[kind]} className={buttonClasses({ size: "sm", variant: "secondary" })}>
      {COPY.back(noun)}
    </Link>
  );
}

/** A personal profile's invoices are its requests. */
function nounOf(kind: RecordKind, profile: Profile): string {
  return kind === "invoices" && profile.kind === PROFILE_KINDS.personal
    ? COPY.request
    : COPY.nouns[kind];
}
