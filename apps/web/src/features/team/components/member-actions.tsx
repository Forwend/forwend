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
  TONES,
  useToast,
} from "@forwend/ui-web";
import { Ellipsis, Trash2, UserCog } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { useFreshSignIn } from "@/features/auth/hooks/use-fresh-sign-in";
import { ROLE_LABELS } from "@/features/profiles/constants/profile";
import type { Store } from "@/features/stores/types/stores";
import { useRemoveMemberMutation, useSetMemberMutation } from "@/features/team/api/team-api";
import { GrantFields } from "@/features/team/components/grant-fields";
import { TEAM_COPY as COPY } from "@/features/team/constants/team-copy";
import { grant, grantError, memberRole } from "@/features/team/lib/team";
import type { Member, MemberRole, ToRoll } from "@/features/team/types/team";
import { failureText } from "@/shared/api/api-error";

const hasAnything = (r: ToRoll) => r.keys.length + r.webhooks.length > 0;

export interface MemberActionsProps {
  profileId: string;
  member: Member;
  who: string;
  stores: readonly Store[];
  onToRoll: (toRoll: ToRoll) => void;
}

export function MemberActions({ profileId, member, who, stores, onToRoll }: MemberActionsProps) {
  const [setMember, saving] = useSetMemberMutation();
  const fresh = useFreshSignIn();
  const [remove, removing] = useRemoveMemberMutation();
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  // The dialog opens once the menu has closed and handed focus back.
  const chosen = useRef<"change" | "remove" | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [role, setRole] = useState<MemberRole>(memberRole(member.role));
  const [storeIds, setStoreIds] = useState<string[]>(member.stores);
  const [errors, setErrors] = useState<ReturnType<typeof grantError>>({});
  const resetChange = () => {
    setRole(memberRole(member.role));
    setStoreIds(member.stores);
    setErrors({});
  };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const body = grant(role, storeIds);
    if (!body) return setErrors({ stores: COPY.errors.stores });
    setErrors({});
    try {
      const saved = await fresh.run(() =>
        setMember({ profileId, memberId: member.memberId, body }).unwrap(),
      );
      toast({ tone: TONES.success, title: COPY.changed(who, ROLE_LABELS[role]) });
      form.current?.closest("dialog")?.close();
      if (saved.toRoll && hasAnything(saved.toRoll)) onToRoll(saved.toRoll);
    } catch (failure) {
      if (!fresh.cancelled(failure)) setErrors(grantError(failure));
    }
  };
  const confirmRemove = async () => {
    try {
      const toRoll = await remove({ profileId, memberId: member.memberId }).unwrap();
      toast({ tone: TONES.success, title: COPY.removed(who) });
      if (hasAnything(toRoll)) onToRoll(toRoll);
    } catch {
      // Shown by the dialog.
    }
  };

  return (
    <Dialog
      triggerLabel={COPY.remove}
      title={COPY.removeTitle(who)}
      onClose={removing.reset}
      trigger={(openRemove) => (
        <Dialog
          triggerLabel={COPY.change}
          title={COPY.changeTitle(who)}
          onClose={() => {
            fresh.cancel();
            resetChange();
          }}
          trigger={(openChange) => (
            <Menu>
              <MenuTrigger asChild>
                <IconButton ref={trigger} label={COPY.actions(who)} title={COPY.actions(who)}>
                  <Ellipsis aria-hidden className="size-[var(--fw-icon-sm)]" />
                </IconButton>
              </MenuTrigger>
              <MenuContent
                align="end"
                sheetTitle={who}
                className="w-56"
                onCloseAutoFocus={(event) => {
                  const open = chosen.current;
                  if (!open) return;
                  chosen.current = null;
                  event.preventDefault();
                  // The dialog hands focus back to what held it as it opened.
                  trigger.current?.focus();
                  if (open === "remove") return openRemove();
                  resetChange();
                  openChange();
                }}
              >
                <MenuItem
                  onSelect={() => {
                    chosen.current = "change";
                  }}
                >
                  <UserCog aria-hidden className="size-[var(--fw-icon-sm)]" />
                  <RowText label={COPY.change} hint={COPY.changeHint} />
                </MenuItem>
                <MenuItem
                  danger
                  onSelect={() => {
                    chosen.current = "remove";
                  }}
                >
                  <Trash2 aria-hidden className="size-[var(--fw-icon-sm)]" />
                  <RowText label={COPY.remove} hint={COPY.removeHint} />
                </MenuItem>
              </MenuContent>
            </Menu>
          )}
        >
          <form ref={form} onSubmit={save} noValidate className="flex flex-col gap-4">
            <fieldset disabled={fresh.pending} className="flex min-w-0 flex-col gap-4">
              <GrantFields
                role={role}
                onRole={setRole}
                stores={stores}
                chosen={storeIds}
                onChosen={setStoreIds}
                storesError={errors.stores}
                disabled={fresh.pending}
              />
            </fieldset>
            {errors.form ? (
              <p role="alert" className="text-sm text-danger">
                {errors.form}
              </p>
            ) : null}
            {fresh.step ?? (
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant={BUTTON_VARIANTS.secondary}
                  onClick={() => form.current?.closest("dialog")?.close()}
                >
                  {COPY.cancel}
                </Button>
                <Button type="submit" loading={saving.isLoading}>
                  {COPY.save}
                </Button>
              </div>
            )}
          </form>
        </Dialog>
      )}
    >
      <p>{COPY.removeBody}</p>
      {removing.isError ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {failureText(removing.error, COPY.removeFailed)}
        </p>
      ) : null}
      <form method="dialog" className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="submit" variant={BUTTON_VARIANTS.secondary}>
          {COPY.keep}
        </Button>
        <Button
          type="button"
          variant={BUTTON_VARIANTS.danger}
          loading={removing.isLoading}
          onClick={() => void confirmRemove()}
        >
          {COPY.remove}
        </Button>
      </form>
    </Dialog>
  );
}
