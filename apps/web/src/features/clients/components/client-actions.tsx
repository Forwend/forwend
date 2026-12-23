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
import { useDeleteClientMutation } from "@/features/clients/api/clients-api";
import { CLIENTS_COPY as COPY } from "@/features/clients/constants/clients-copy";
import type { Client } from "@/features/clients/types/clients";
import { MoreLabel } from "@/shared/components/detail-header";
import { APP_ROUTES } from "@/shared/config/routes";

export interface ClientActionsProps {
  profileId: string;
  client: Client;
  onDeleted: () => void;
}

// Invoices keep their copy of the client, so deleting one changes nothing else.
export function ClientActions({ profileId, client, onDeleted }: ClientActionsProps) {
  const [remove, { isLoading, isError }] = useDeleteClientMutation();
  const toast = useToast();
  const router = useRouter();
  // The dialog opens once the menu has closed, so the menu doesn't hand focus back over it.
  const chosen = useRef(false);

  const confirm = async () => {
    try {
      await remove({ profileId, clientId: client.clientId }).unwrap();
      onDeleted();
      toast({ tone: TONES.success, title: COPY.deleted(client.name) });
      router.push(APP_ROUTES.clients);
    } catch {
      // The dialog shows the error.
    }
  };

  return (
    <Dialog
      triggerLabel={COPY.delete}
      title={COPY.deleteTitle(client.name)}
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
      {isError ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {COPY.deleteFailed}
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
