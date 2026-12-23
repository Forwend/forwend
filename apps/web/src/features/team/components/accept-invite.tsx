"use client";

import {
  BUTTON_VARIANTS,
  Button,
  buttonClasses,
  DetailList,
  DetailRow,
  Skeleton,
} from "@forwend/ui-web";
import { usePrivy } from "@privy-io/react-auth";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginEmail } from "@/features/auth/lib/privy-user";
import { useSignUpQuery } from "@/features/profiles/api/profiles-api";
import { ROLE_LABELS } from "@/features/profiles/constants/profile";
import { saveChosenProfileId } from "@/features/profiles/lib/chosen-profile";
import { useAcceptInviteMutation, useGetInvitationQuery } from "@/features/team/api/team-api";
import { TEAM_ERRORS } from "@/features/team/constants/team";
import { INVITE_COPY as COPY } from "@/features/team/constants/team-copy";
import { apiError, notFound } from "@/shared/api/api-error";
import { LoadError } from "@/shared/components/load-error";
import { PhoneActionSkeleton } from "@/shared/components/phone-action-skeleton";
import { LineSkeleton } from "@/shared/components/rows-skeleton";
import { APP_ROUTES } from "@/shared/config/routes";
import { PHONE_ACTION } from "@/shared/constants/phone-action";
import { dateTime } from "@/shared/lib/dates";

const PANEL = "fw-panel w-full max-w-md overflow-hidden phone:w-auto phone:justify-self-stretch";
const SECTION = "flex flex-col gap-3 px-4 py-5 sm:px-5";
const ACTION = "w-full sm:w-auto sm:self-start";

export interface AcceptInviteProps {
  token: string;
}

export function AcceptInvite({ token }: AcceptInviteProps) {
  const { user, logout } = usePrivy();
  const router = useRouter();
  const me = useSignUpQuery();
  const invitation = useGetInvitationQuery(token, { skip: !me.currentData });
  const [accept, accepting] = useAcceptInviteMutation();
  const email = (loginEmail(user) ?? "").toLowerCase();

  const onAccept = async () => {
    try {
      const { profileId } = await accept(token).unwrap();
      await me.refetch();
      if (user) saveChosenProfileId(user.id, profileId);
      router.push(APP_ROUTES.home);
    } catch {
      // Shown below.
    }
  };

  const gone = notFound(invitation.error) || notFound(accepting.error);
  if (gone) {
    return (
      <div className={PANEL}>
        <Heading title={COPY.goneTitle} body={COPY.goneBody} />
        <div className={`${SECTION} pt-0`}>
          <Link href={APP_ROUTES.home} className={`${buttonClasses()} ${ACTION}`}>
            {COPY.openApp}
          </Link>
        </div>
      </div>
    );
  }
  if (me.isError || invitation.isError) {
    return (
      <div className="w-full max-w-md">
        <LoadError
          message={COPY.loadFailed}
          retrying={me.isFetching || invitation.isFetching}
          onRetry={() => void (me.isError ? me.refetch() : invitation.refetch())}
        />
      </div>
    );
  }
  const invite = invitation.currentData;
  if (!invite) return <InviteSkeleton label={COPY.loading} />;
  const otherEmail =
    email !== invite.email || apiError(accepting.error).code === TEAM_ERRORS.otherEmail;
  return (
    <div className={PANEL}>
      <Heading
        title={COPY.title(invite.profileName)}
        body={COPY.body(invite.profileName, ROLE_LABELS[invite.role])}
      />
      <DetailList className="border-y border-line">
        <DetailRow term={COPY.role}>{ROLE_LABELS[invite.role]}</DetailRow>
        <DetailRow term={COPY.sentTo}>{invite.email}</DetailRow>
        {email ? <DetailRow term={COPY.signedInAs}>{email}</DetailRow> : null}
        <DetailRow term={COPY.expires}>{dateTime(invite.expiresAt)}</DetailRow>
      </DetailList>
      <div className={SECTION}>
        {otherEmail ? (
          <>
            <p role="alert" className="text-sm text-danger">
              {COPY.otherEmail(invite.email)}
            </p>
            <Button
              variant={BUTTON_VARIANTS.secondary}
              onClick={() => void logout()}
              className={ACTION}
            >
              {COPY.signOut}
            </Button>
          </>
        ) : (
          <>
            {accepting.isError ? (
              <p role="alert" className="text-sm text-danger">
                {COPY.failed}
              </p>
            ) : null}
            <div data-phone-action className={`contents ${PHONE_ACTION}`}>
              <Button
                loading={accepting.isLoading}
                onClick={() => void onAccept()}
                className={ACTION}
              >
                {COPY.accept}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Heading({ title, body }: { title: string; body: string }) {
  return (
    <div className="flex flex-col gap-2 px-4 pt-6 pb-5 phone:pb-8 phone:text-center sm:px-5">
      <h1 className="text-2xl font-semibold tracking-tight text-ink phone:text-3xl phone:text-balance">
        {title}
      </h1>
      <p className="text-sm text-muted phone:text-base phone:text-balance">{body}</p>
    </div>
  );
}

export function InviteSkeleton({ label }: { label: string }) {
  return (
    <div role="status" className={PANEL}>
      <span className="sr-only">{label}</span>
      <div
        aria-hidden
        className="flex flex-col gap-2 px-4 pt-6 pb-5 phone:items-center phone:pb-8 sm:px-5"
      >
        <LineSkeleton size="text-2xl phone:text-3xl" className="w-56" />
        <LineSkeleton size="text-sm phone:text-base" className="w-64 max-w-full" />
        <LineSkeleton size="-mt-2 sm:hidden" className="w-48" />
      </div>
      <div aria-hidden className="divide-y divide-line border-y border-line">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="flex min-h-10 items-center justify-between gap-4 px-4 sm:px-5">
            <LineSkeleton size="text-sm" className="w-20" />
            <LineSkeleton size="text-sm" className="w-36" />
          </span>
        ))}
      </div>
      <div aria-hidden className={SECTION}>
        <Skeleton className="h-10 phone:hidden sm:w-32" />
        <PhoneActionSkeleton />
      </div>
    </div>
  );
}
