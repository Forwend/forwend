"use client";

import {
  BUTTON_VARIANTS,
  Button,
  Dialog,
  IconButton,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  TONES,
  useToast,
} from "@forwend/ui-web";
import { Ellipsis, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { useDeleteJobMutation } from "@/features/jobs/api/jobs-api";
import { JOBS_COPY } from "@/features/jobs/constants/jobs-copy";
import type { Job } from "@/features/jobs/types/jobs";
import { errorStatus, failureText, HTTP_STATUS } from "@/shared/api/api-error";
import { MoreLabel } from "@/shared/components/detail-header";
import { APP_ROUTES } from "@/shared/config/routes";

const COPY = JOBS_COPY.detail;

export interface JobActionsProps {
  profileId: string;
  job: Job;
  onDeleted: () => void;
  onTooLate: () => void;
}

export function JobActions({ profileId, job, onDeleted, onTooLate }: JobActionsProps) {
  const [remove, { isLoading, error }] = useDeleteJobMutation();
  const toast = useToast();
  const router = useRouter();
  const status = errorStatus(error);
  // Open the dialog after the menu closes, or the menu returns focus over it.
  const chosen = useRef(false);

  const confirm = async () => {
    try {
      await remove({ profileId, jobId: job.jobId }).unwrap();
      onDeleted();
      toast({ tone: TONES.success, title: COPY.deleted(job.title) });
      router.push(APP_ROUTES.jobs);
    } catch (failure) {
      if (errorStatus(failure) === HTTP_STATUS.conflict) {
        toast({ tone: TONES.warning, title: COPY.deleteTooLate });
        onTooLate();
      }
    }
  };

  return (
    <Dialog
      triggerLabel={COPY.delete}
      title={COPY.deleteTitle(job.title)}
      trigger={(openDelete) => (
        <Menu>
          <MenuTrigger asChild>
            <IconButton label={COPY.moreActions} title={COPY.moreActions} size="md">
              <Ellipsis aria-hidden className="size-[var(--fw-icon-md)]" />
              <MoreLabel />
            </IconButton>
          </MenuTrigger>
          <MenuContent
            align="end"
            className="w-56"
            onCloseAutoFocus={(event) => {
              if (!chosen.current) return;
              chosen.current = false;
              event.preventDefault();
              openDelete();
            }}
          >
            <MenuItem
              danger
              onSelect={() => {
                chosen.current = true;
              }}
            >
              <Trash2 aria-hidden className="size-[var(--fw-icon-sm)]" />
              {COPY.delete}
            </MenuItem>
          </MenuContent>
        </Menu>
      )}
    >
      <p>{COPY.deleteBody}</p>
      {error && status !== HTTP_STATUS.conflict ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {failureText(error, COPY.deleteFailed)}
        </p>
      ) : null}
      <form method="dialog" className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="submit" variant={BUTTON_VARIANTS.secondary}>
          {COPY.deleteKeep}
        </Button>
        <Button
          type="button"
          variant={BUTTON_VARIANTS.danger}
          loading={isLoading}
          onClick={confirm}
        >
          {COPY.delete}
        </Button>
      </form>
    </Dialog>
  );
}
