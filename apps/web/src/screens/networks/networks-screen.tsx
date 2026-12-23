"use client";

import { Skeleton } from "@forwend/ui-web";
import { useGetProfileTokensQuery } from "@/features/profiles/api/profiles-api";
import { CrossChainSwitch } from "@/features/profiles/components/crosschain-switch";
import { TokenSwitches } from "@/features/profiles/components/token-switches";
import { TOKENS_COPY as COPY } from "@/features/profiles/constants/profiles-copy";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import { LoadError } from "@/shared/components/load-error";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { SETTINGS_TITLE } from "@/shared/components/settings-group";

export function NetworksScreen() {
  const { profile } = useAppSession();
  const tokens = useGetProfileTokensQuery(profile.profileId);
  return (
    <div className="flex flex-col gap-6">
      <h1 className={SETTINGS_TITLE}>{COPY.title}</h1>
      {tokens.isError ? (
        <LoadError
          message={COPY.loadFailed}
          retrying={tokens.isFetching}
          onRetry={() => void tokens.refetch()}
        />
      ) : (
        <>
          {tokens.currentData === undefined ? (
            <div aria-hidden className="fw-panel">
              <div className="border-b border-line px-4 py-3 sm:px-5">
                <LineSkeleton size="text-sm" className="w-48" />
              </div>
              <ul className="divide-y divide-line">
                {[0, 1].map((i) => (
                  <li key={i} className="flex min-h-14 items-center gap-3 px-4 sm:px-5">
                    <Skeleton className="size-5 rounded-sm" />
                    <Skeleton className="size-8 rounded-pill" />
                    <span>
                      <LineSkeleton size="text-sm" className="w-14" />
                      <LineSkeleton size="text-xs" className="w-24" />
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <TokenSwitches
              key={profile.profileId}
              profileId={profile.profileId}
              saved={tokens.currentData}
            />
          )}
          <CrossChainSwitch profileId={profile.profileId} />
        </>
      )}
    </div>
  );
}
