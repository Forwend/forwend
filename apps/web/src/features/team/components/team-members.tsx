"use client";

import {
  Badge,
  Button,
  cx,
  Skeleton,
  TABLE_HEAD_CLASSES,
  TABLE_ROW_CLASSES,
  TONES,
  useToast,
} from "@forwend/ui-web";
import { useState } from "react";
import { ROLE_LABELS, ROLES } from "@/features/profiles/constants/profile";
import { useListStoresQuery } from "@/features/stores/api/stores-api";
import { useGetTeamQuery, useRevokeInviteMutation } from "@/features/team/api/team-api";
import { InviteDialog } from "@/features/team/components/invite-dialog";
import { MemberActions } from "@/features/team/components/member-actions";
import { RollAfterRemoval } from "@/features/team/components/roll-after-removal";
import { TEAM_COPY as COPY } from "@/features/team/constants/team-copy";
import type { Invite, ToRoll } from "@/features/team/types/team";
import { failureText } from "@/shared/api/api-error";
import { LoadError } from "@/shared/components/load-error";
import { PhoneActionSkeleton } from "@/shared/components/phone-action-skeleton";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { PANEL_TITLE } from "@/shared/constants/panel";
import { dateTime } from "@/shared/lib/dates";

export interface TeamMembersProps {
  profileId: string;
}

const WIDE = "hidden @2xl:table-cell";
const NARROW = "block truncate text-xs text-muted phone:text-sm @2xl:hidden";
const ROW = cx(
  TABLE_ROW_CLASSES,
  "max-sm:[&>td:first-child]:pl-4 max-sm:[&>td:last-child]:pr-3 phone:text-base phone:[&>td]:py-2.5",
);

export function TeamMembers({ profileId }: TeamMembersProps) {
  const team = useGetTeamQuery(profileId);
  const stores = useListStoresQuery(profileId);
  const [revoke, revoking] = useRevokeInviteMutation();
  const toast = useToast();
  // Here, not in the member's row: removing them takes the row and its dialogs away.
  const [roll, setRoll] = useState<{ who: string; toRoll: ToRoll } | null>(null);
  const names = new Map((stores.currentData ?? []).map((s) => [s.storeId, s.name]));
  const reach = (ids: readonly string[]) =>
    ids.length === 0
      ? COPY.everyStore
      : ids.length > 2
        ? COPY.storeCount(ids.length)
        : ids.map((id) => names.get(id) ?? id).join(", ");
  const revokeInvite = async (invite: Invite) => {
    try {
      await revoke({ profileId, inviteId: invite.inviteId }).unwrap();
      toast({ tone: TONES.success, title: COPY.revoked(invite.email) });
    } catch (failure) {
      toast({ tone: TONES.danger, title: failureText(failure, COPY.revokeFailed) });
    }
  };

  const storesFailed = stores.isError && !stores.currentData;
  if ((team.isError && !team.currentData) || storesFailed) {
    return (
      <LoadError
        message={COPY.loadFailed}
        retrying={team.isFetching || stores.isFetching}
        onRetry={() => {
          void team.refetch();
          if (storesFailed) void stores.refetch();
        }}
      />
    );
  }
  const loaded = team.currentData && stores.currentData ? team.currentData : null;
  const storeList = stores.currentData ?? [];
  return (
    <>
      <section aria-labelledby="team-members" className="fw-panel @container">
        <div className="fw-panel-head justify-between">
          <h2 id="team-members" className="text-base font-semibold text-ink">
            {COPY.members}
          </h2>
          {loaded ? (
            <InviteDialog profileId={profileId} stores={storeList} />
          ) : (
            <>
              <Skeleton className="h-8 w-20 phone:hidden" />
              <PhoneActionSkeleton />
            </>
          )}
        </div>
        {!loaded ? (
          <RowsSkeleton />
        ) : (
          <table className="w-full table-fixed text-sm">
            <thead className="hidden @2xl:table-header-group">
              <tr className={TABLE_HEAD_CLASSES}>
                <th scope="col">{COPY.columns.member}</th>
                <th scope="col" className="w-[30%]">
                  {COPY.columns.stores}
                </th>
                <th scope="col" className="w-28">
                  {COPY.columns.role}
                </th>
                <th scope="col" className="w-14">
                  <span className="sr-only">{COPY.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loaded.members.map((member) => {
                const who = member.email ?? COPY.noEmail;
                return (
                  <tr key={member.memberId} className={ROW}>
                    <td>
                      <span
                        className={cx(
                          "block truncate font-medium phone:whitespace-normal phone:wrap-anywhere",
                          member.email ? "text-ink" : "text-muted",
                        )}
                      >
                        {who}
                      </span>
                      <span className={NARROW}>
                        <span className="mr-2 hidden phone:inline">{ROLE_LABELS[member.role]}</span>
                        {reach(member.stores)}
                      </span>
                    </td>
                    <td className={cx(WIDE, "truncate text-muted")}>{reach(member.stores)}</td>
                    <td className="w-28 @max-2xl:text-right phone:hidden">
                      <Badge tone={member.role === ROLES.owner ? TONES.info : TONES.neutral}>
                        {ROLE_LABELS[member.role]}
                      </Badge>
                    </td>
                    <td className="w-14 phone:pl-0!">
                      {/* Not text-right: the row's dialogs live in this cell and would inherit it. */}
                      <div className="flex justify-end">
                        {member.role === ROLES.owner ? null : (
                          <MemberActions
                            profileId={profileId}
                            member={member}
                            who={who}
                            stores={storeList}
                            onToRoll={(toRoll) => setRoll({ who, toRoll })}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <section aria-labelledby="team-invites" className="fw-panel @container">
        <h2 id="team-invites" className={PANEL_TITLE}>
          {COPY.invites}
        </h2>
        {!loaded ? (
          <RowsSkeleton />
        ) : loaded.invites.length === 0 ? (
          <p className="px-4 py-3.5 text-sm text-muted phone:py-1 phone:text-base sm:px-5">
            {COPY.noInvites}
          </p>
        ) : (
          <table className="w-full table-fixed text-sm">
            <thead className="hidden @2xl:table-header-group">
              <tr className={TABLE_HEAD_CLASSES}>
                <th scope="col">{COPY.columns.email}</th>
                <th scope="col" className="w-[24%]">
                  {COPY.columns.stores}
                </th>
                <th scope="col" className="w-[24%]">
                  {COPY.columns.expires}
                </th>
                <th scope="col" className="w-28">
                  {COPY.columns.role}
                </th>
                <th scope="col" className="w-24">
                  <span className="sr-only">{COPY.columns.actions}</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loaded.invites.map((invite) => (
                <tr key={invite.inviteId} className={ROW}>
                  <td>
                    <span className="block truncate font-medium text-ink phone:whitespace-normal phone:wrap-anywhere">
                      {invite.email}
                    </span>
                    <span className={NARROW}>
                      {ROLE_LABELS[invite.role]}
                      <span className="ml-2"> {reach(invite.stores)}</span>
                    </span>
                    <span className={NARROW}>{COPY.expires(dateTime(invite.expiresAt))}</span>
                  </td>
                  <td className={cx(WIDE, "truncate text-muted")}>{reach(invite.stores)}</td>
                  <td className={cx(WIDE, "truncate text-muted tabular-nums")}>
                    {dateTime(invite.expiresAt)}
                  </td>
                  <td className={WIDE}>
                    <Badge>{ROLE_LABELS[invite.role]}</Badge>
                  </td>
                  <td className="w-24 text-right phone:pr-4!">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={COPY.revokeLabel(invite.email)}
                      loading={
                        revoking.isLoading && revoking.originalArgs?.inviteId === invite.inviteId
                      }
                      onClick={() => void revokeInvite(invite)}
                    >
                      {COPY.revoke}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <RollAfterRemoval roll={roll} onClose={() => setRoll(null)} />
    </>
  );
}

function RowsSkeleton() {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {[0, 1].map((i) => (
        <li key={i} className="flex h-14 items-center gap-6 px-4 phone:h-16.5 sm:px-5">
          <span>
            <LineSkeleton size="text-sm phone:text-base" className="w-48" />
            <LineSkeleton size="text-xs phone:text-sm @2xl:hidden" className="w-32" />
          </span>
          <Skeleton className="hidden h-4 w-28 @2xl:block" />
          <Skeleton className="ml-auto h-6 w-20 phone:h-2.5 phone:w-5" />
        </li>
      ))}
    </ul>
  );
}
