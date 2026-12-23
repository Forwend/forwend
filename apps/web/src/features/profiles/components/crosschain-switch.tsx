"use client";

import { Skeleton, SwitchCard, TONES, useToast } from "@forwend/ui-web";
import {
  useGetCrossChainSwitchQuery,
  useSaveCrossChainSwitchMutation,
} from "@/features/profiles/api/profiles-api";
import { TOKENS_COPY as COPY } from "@/features/profiles/constants/profiles-copy";
import { LineSkeleton } from "@/shared/components/rows-skeleton";

export interface CrossChainSwitchProps {
  profileId: string;
}

export function CrossChainSwitch({ profileId }: CrossChainSwitchProps) {
  const { currentData: on } = useGetCrossChainSwitchQuery(profileId);
  const [save, { isError }] = useSaveCrossChainSwitchMutation();
  const toast = useToast();
  if (on === undefined)
    return (
      <div
        aria-hidden
        className="flex items-center justify-between gap-3 rounded-lg border border-line px-4 py-3 phone:-mx-4 phone:border-0"
      >
        <span>
          <LineSkeleton size="text-sm phone:text-base" className="w-36" />
          <LineSkeleton size="text-sm" className="w-52" />
          <LineSkeleton size="text-sm sm:hidden" className="w-44" />
        </span>
        <Skeleton className="h-6 w-11 rounded-pill" />
      </div>
    );
  const change = async (checked: boolean) => {
    try {
      await save({ profileId, on: checked }).unwrap();
      toast({ tone: TONES.success, title: COPY.saved });
    } catch {
      // Shown below.
    }
  };
  return (
    <div className="flex flex-col gap-2">
      <SwitchCard
        title={COPY.crossChain}
        description={COPY.crossChainHint}
        checked={on}
        onCheckedChange={(checked) => void change(checked)}
      />
      {isError ? (
        <p role="alert" className="text-sm text-danger">
          {COPY.saveFailed}
        </p>
      ) : null}
    </div>
  );
}
