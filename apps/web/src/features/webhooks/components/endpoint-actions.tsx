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
  RowText,
  Sheet,
  TONES,
  useToast,
} from "@forwend/ui-web";
import { Ellipsis, KeyRound, ListChecks, Pencil, Power, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useFreshSignIn } from "@/features/auth/hooks/use-fresh-sign-in";
import type { Store } from "@/features/stores/types/stores";
import {
  useDeleteEndpointMutation,
  useRevealSecretsMutation,
  useRotateSecretMutation,
  useSaveEndpointMutation,
} from "@/features/webhooks/api/webhooks-api";
import { Deliveries } from "@/features/webhooks/components/deliveries";
import { EndpointDialog } from "@/features/webhooks/components/endpoint-dialog";
import { EndpointSecrets } from "@/features/webhooks/components/endpoint-secrets";
import { WEBHOOKS_COPY as COPY } from "@/features/webhooks/constants/webhooks-copy";
import { endpointPlace } from "@/features/webhooks/lib/webhooks";
import type { WebhookEndpoint, WebhookSecret } from "@/features/webhooks/types/webhooks";
import { failureText } from "@/shared/api/api-error";

export interface EndpointActionsProps {
  profileId: string;
  stores: readonly Store[] | null;
  endpoint: WebhookEndpoint;
}

type Chosen = "deliveries" | "edit" | "toggle" | "secret" | "rotate" | "delete";

export function EndpointActions({ profileId, stores, endpoint }: EndpointActionsProps) {
  const arg = { profileId, endpointId: endpoint.endpointId };
  const where = endpointPlace(endpoint.url);
  const [save] = useSaveEndpointMutation();
  const [reveal] = useRevealSecretsMutation();
  const [rotate, rotating] = useRotateSecretMutation();
  const [remove, removing] = useDeleteEndpointMutation();
  const toast = useToast();
  // What opens once the menu has closed and handed focus back.
  const chosen = useRef<Chosen | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const open = useRef<
    Partial<Record<"edit" | "secret" | "rotate" | "delete" | "toggle", () => void>>
  >({});
  // One per action, so each confirms in its own dialog and the user sees what they confirm.
  const secretFresh = useFreshSignIn();
  const rotateFresh = useFreshSignIn();
  const toggleFresh = useFreshSignIn();
  // These have no form of their own: their dialog opens to show the step.
  useEffect(() => {
    if (secretFresh.pending) open.current.secret?.();
  }, [secretFresh.pending]);
  useEffect(() => {
    if (toggleFresh.pending) open.current.toggle?.();
  }, [toggleFresh.pending]);
  const toggleBody = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(false);
  const [secrets, setSecrets] = useState<WebhookSecret[] | null>(null);
  const secretBody = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const failedToast = (error: unknown) =>
    toast({ tone: TONES.danger, title: failureText(error, COPY.errors.action) });

  const showSecrets = (list: WebhookSecret[]) => {
    setSecrets(list);
    // Already open when it asked for a fresh sign-in; opening an open dialog throws.
    if (!secretBody.current?.closest("dialog")?.open) open.current.secret?.();
  };
  const revealSecrets = async () => {
    try {
      const pending = reveal(arg);
      showSecrets(await secretFresh.run(() => pending.unwrap()));
      // Drop the secrets from the store.
      pending.reset();
    } catch (error) {
      secretBody.current?.closest("dialog")?.close();
      if (!secretFresh.cancelled(error)) failedToast(error);
    }
  };
  const toggle = async () => {
    const { url, description, storeId, events, enabled } = endpoint;
    try {
      await toggleFresh.run(() =>
        save({
          ...arg,
          body: { url, description, ...(storeId ? { storeId } : {}), events, enabled: !enabled },
        }).unwrap(),
      );
      toast({ tone: TONES.success, title: enabled ? COPY.turnedOff(where) : COPY.turnedOn(where) });
    } catch (error) {
      if (!toggleFresh.cancelled(error)) failedToast(error);
    } finally {
      toggleBody.current?.closest("dialog")?.close();
    }
  };
  const confirmRotate = async (event: { currentTarget: HTMLElement }) => {
    const dialog = event.currentTarget.closest("dialog");
    setFailed(null);
    try {
      const pending = rotate(arg);
      const list = await rotateFresh.run(() => pending.unwrap());
      pending.reset();
      dialog?.close();
      showSecrets(list);
    } catch (error) {
      setFailed(rotateFresh.cancelled(error) ? null : failureText(error, COPY.errors.action));
    }
  };
  const confirmDelete = async () => {
    setFailed(null);
    try {
      await remove(arg).unwrap();
      toast({ tone: TONES.success, title: COPY.deleted(where) });
    } catch (error) {
      setFailed(failureText(error, COPY.errors.action));
    }
  };
  const item = (
    choice: Chosen,
    Icon: typeof Pencil,
    label: string,
    hint: string,
    danger = false,
  ) => (
    <MenuItem
      danger={danger}
      onSelect={() => {
        chosen.current = choice;
      }}
    >
      <Icon aria-hidden className="size-[var(--fw-icon-sm)]" />
      <RowText label={label} hint={hint} />
    </MenuItem>
  );
  const keepTrigger = (key: keyof typeof open.current) => (fn: () => void) => {
    open.current[key] = fn;
    return null;
  };

  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <IconButton ref={trigger} label={COPY.actions(where)} title={COPY.actions(where)}>
            <Ellipsis aria-hidden className="size-[var(--fw-icon-sm)]" />
          </IconButton>
        </MenuTrigger>
        <MenuContent
          align="end"
          sheetTitle={endpoint.description || where}
          className="w-56"
          onCloseAutoFocus={(event) => {
            const choice = chosen.current;
            if (!choice) return;
            chosen.current = null;
            // These open nothing at once, so focus goes back to the menu button.
            if (choice === "toggle") return void toggle();
            if (choice === "secret") return void revealSecrets();
            event.preventDefault();
            // The dialog hands focus back to what held it as it opened.
            trigger.current?.focus();
            if (choice === "deliveries") return setSheet(true);
            open.current[choice]?.();
          }}
        >
          {item("deliveries", ListChecks, COPY.deliveries, COPY.hints.deliveries)}
          {item("edit", Pencil, COPY.edit, COPY.hints.edit)}
          {endpoint.enabled
            ? item("toggle", Power, COPY.turnOff, COPY.hints.turnOff)
            : item("toggle", Power, COPY.turnOn, COPY.hints.turnOn)}
          {item("secret", KeyRound, COPY.secret, COPY.hints.secret)}
          {item("rotate", RefreshCw, COPY.rotate, COPY.hints.rotate)}
          {item("delete", Trash2, COPY.delete, COPY.hints.delete, true)}
        </MenuContent>
      </Menu>
      <EndpointDialog
        profileId={profileId}
        stores={stores}
        endpoint={endpoint}
        trigger={keepTrigger("edit")}
      />
      <Dialog
        triggerLabel={COPY.secretTitle}
        title={COPY.secretTitle}
        onClose={() => {
          setSecrets(null);
          secretFresh.cancel();
        }}
        trigger={keepTrigger("secret")}
      >
        <div ref={secretBody}>
          {secretFresh.step ??
            (secrets ? (
              <EndpointSecrets
                secrets={secrets}
                onDone={() => secretBody.current?.closest("dialog")?.close()}
              />
            ) : null)}
        </div>
      </Dialog>
      <Dialog
        triggerLabel={endpoint.enabled ? COPY.turnOff : COPY.turnOn}
        title={endpoint.enabled ? COPY.turnOffTitle(where) : COPY.turnOnTitle(where)}
        onClose={toggleFresh.cancel}
        trigger={keepTrigger("toggle")}
      >
        <div ref={toggleBody}>{toggleFresh.step}</div>
      </Dialog>
      <Dialog
        triggerLabel={COPY.rotate}
        title={COPY.rotateTitle(where)}
        onClose={() => {
          setFailed(null);
          rotateFresh.cancel();
        }}
        trigger={keepTrigger("rotate")}
      >
        <p>{COPY.rotateBody}</p>
        {failed ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {failed}
          </p>
        ) : null}
        {rotateFresh.step ? (
          <div className="mt-5">{rotateFresh.step}</div>
        ) : (
          <form
            method="dialog"
            className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
          >
            <Button type="submit" variant={BUTTON_VARIANTS.secondary}>
              {COPY.keep}
            </Button>
            <Button
              type="button"
              loading={rotating.isLoading}
              onClick={(e) => void confirmRotate(e)}
            >
              {COPY.rotateSubmit}
            </Button>
          </form>
        )}
      </Dialog>
      <Dialog
        triggerLabel={COPY.delete}
        title={COPY.deleteTitle(where)}
        onClose={() => setFailed(null)}
        trigger={keepTrigger("delete")}
      >
        <p>{COPY.deleteBody}</p>
        {failed ? (
          <p role="alert" className="mt-3 text-sm text-danger">
            {failed}
          </p>
        ) : null}
        <form
          method="dialog"
          className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"
        >
          <Button type="submit" variant={BUTTON_VARIANTS.secondary}>
            {COPY.keep}
          </Button>
          <Button
            type="button"
            variant={BUTTON_VARIANTS.danger}
            loading={removing.isLoading}
            onClick={() => void confirmDelete()}
          >
            {COPY.delete}
          </Button>
        </form>
      </Dialog>
      <Sheet open={sheet} onOpenChange={setSheet} title={COPY.deliveriesTitle(where)}>
        {sheet ? <Deliveries profileId={profileId} endpoint={endpoint} /> : null}
      </Sheet>
    </>
  );
}
