"use client";

import { SwitchCard, TONES, useToast } from "@forwend/ui-web";
import {
  useGetCrossChainSwitchQuery,
  useSaveCrossChainSwitchMutation,
} from "@/features/profiles/api/profiles-api";
import { TOKENS_COPY as COPY } from "@/features/profiles/constants/profiles-copy";

export interface CrossChainSwitchProps {
  profileId: string;
}

export function CrossChainSwitch({ profileId }: CrossChainSwitchProps) {
  const on = useGetCrossChainSwitchQuery(profileId);
  const [save, { isError }] = useSaveCrossChainSwitchMutation();
  const toast = useToast();
  if (on.currentData === undefined) return null;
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
        checked={on.currentData}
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
