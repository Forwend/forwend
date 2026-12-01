"use client";

import { BUTTON_VARIANTS, Button, Dialog, TONES, useToast } from "@forwend/ui-web";
import { useRouter } from "next/navigation";
import { useLeaveTeamMutation } from "@/features/team/api/team-api";
import { TEAM_COPY as COPY } from "@/features/team/constants/team-copy";
import { failureText } from "@/shared/api/api-error";
import { APP_ROUTES } from "@/shared/config/routes";

export interface LeaveTeamProps {
  profileId: string;
  team: string;
}

export function LeaveTeam({ profileId, team }: LeaveTeamProps) {
  const [leave, { isLoading, error, reset }] = useLeaveTeamMutation();
  const toast = useToast();
  const router = useRouter();
  const confirm = async () => {
    try {
      await leave(profileId).unwrap();
      toast({ tone: TONES.success, title: COPY.left(team) });
      router.push(APP_ROUTES.home);
    } catch {
      // Shown by the dialog.
    }
  };
  return (
    <Dialog
      triggerLabel={COPY.leave}
      title={COPY.leaveTitle(team)}
      triggerVariant={BUTTON_VARIANTS.secondary}
      triggerClassName="shrink-0 max-sm:w-full"
      onClose={reset}
    >
      <p>{COPY.leaveBody}</p>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {failureText(error, COPY.leaveFailed)}
        </p>
      ) : null}
      <form method="dialog" className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="submit" variant={BUTTON_VARIANTS.secondary}>
          {COPY.stay}
        </Button>
        <Button
          type="button"
          variant={BUTTON_VARIANTS.danger}
          loading={isLoading}
          onClick={() => void confirm()}
        >
          {COPY.leave}
        </Button>
      </form>
    </Dialog>
  );
}
