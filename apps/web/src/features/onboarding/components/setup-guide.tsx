"use client";

import { Button, buttonClasses } from "@forwend/ui-web";
import { usePrivy } from "@privy-io/react-auth";
import { skipToken } from "@reduxjs/toolkit/query";
import { ChevronUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { useAddPasskey } from "@/features/auth/hooks/use-add-passkey";
import { addPasskeyError } from "@/features/auth/lib/passkeys";
import { passkeyIds } from "@/features/auth/lib/privy-user";
import { useGetRecentInvoicesQuery } from "@/features/invoices/api/invoices-api";
import { CHECKLIST_STEPS } from "@/features/onboarding/constants/onboarding";
import { CHECKLIST_COPY as COPY } from "@/features/onboarding/constants/onboarding-copy";
import {
  checklistSteps,
  readDismissal,
  saveDismissal,
  visibleSteps,
} from "@/features/onboarding/lib/onboarding";
import type { ChecklistDismissal, ChecklistStepId } from "@/features/onboarding/types/onboarding";
import { useGetBillingDetailsQuery } from "@/features/profiles/api/profiles-api";
import { PROFILE_KINDS } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import type { ProfileKind } from "@/features/profiles/types/profile";
import { useGetTransactionsQuery } from "@/features/transactions/api/transactions-api";
import { TRANSACTIONS_PAGE_SIZE } from "@/features/transactions/constants/transactions";
import { LIVE_QUERY } from "@/shared/config/refresh";
import { APP_ROUTES } from "@/shared/config/routes";

type StepAction = { href: string } | { onClick: () => void; busy?: boolean };

function stepCopy(id: ChecklistStepId, kind: ProfileKind) {
  if (id === CHECKLIST_STEPS.firstInvoice || id === CHECKLIST_STEPS.firstPaid) {
    return COPY.steps[id][kind === PROFILE_KINDS.freelancer ? kind : PROFILE_KINDS.personal];
  }
  return COPY.steps[id];
}

export function SetupGuide() {
  const { profile, openReceive, openRequest } = useAppSession();
  const { profileId, kind, livemode } = profile;
  const { user } = usePrivy();
  const linkPasskey = useAddPasskey();
  const [dismissal, setDismissal] = useState<ChecklistDismissal>(() =>
    readDismissal(profileId, livemode),
  );
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const freelancer = kind === PROFILE_KINDS.freelancer;
  const open = Boolean(profileId) && !dismissal.closed && kind !== PROFILE_KINDS.merchant;
  const billing = useGetBillingDetailsQuery(open && freelancer ? profileId : skipToken);
  const invoices = useGetRecentInvoicesQuery(open ? { profileId } : skipToken, LIVE_QUERY);
  const transactions = useGetTransactionsQuery(
    open ? { profileId, limit: TRANSACTIONS_PAGE_SIZE } : skipToken,
    LIVE_QUERY,
  );

  const loaded =
    open &&
    Boolean(user) &&
    Boolean(invoices.currentData) &&
    Boolean(transactions.currentData) &&
    (!freelancer || billing.currentData !== undefined);
  const steps =
    loaded && user
      ? checklistSteps(kind, {
          passkeyLinked: passkeyIds(user).length > 0,
          hasBillingDetails: Boolean(billing.currentData),
          invoices: invoices.currentData?.items ?? [],
          transactions: transactions.currentData?.items ?? [],
        })
      : null;
  const shown = steps && visibleSteps(steps, dismissal);
  const next = shown?.find((step) => !step.done);
  const finished = loaded && (!shown || !next);

  // Persist completion once every step is done or skipped so this profile stops polling.
  useEffect(() => {
    if (!finished) return;
    const closed: ChecklistDismissal = { ...dismissal, closed: true };
    setDismissal(closed);
    saveDismissal(profileId, closed, livemode);
  }, [finished, dismissal, profileId, livemode]);

  if (!loaded || !shown || !next) return null;
  const done = shown.filter((step) => step.done).length;

  const dismiss = (change: ChecklistDismissal) => {
    setDismissal(change);
    saveDismissal(profileId, change, livemode);
  };
  const addPasskey = async () => {
    setError("");
    setLinking(true);
    try {
      await linkPasskey();
    } catch (e) {
      setError(addPasskeyError(e, COPY.passkeyFailed));
    } finally {
      setLinking(false);
    }
  };
  const text = stepCopy(next.id, kind);
  const action: StepAction =
    next.id === CHECKLIST_STEPS.passkey
      ? { onClick: () => void addPasskey(), busy: linking }
      : next.id === CHECKLIST_STEPS.billingDetails
        ? { href: APP_ROUTES.billingDetails }
        : next.id === CHECKLIST_STEPS.firstInvoice
          ? freelancer
            ? { href: APP_ROUTES.newInvoice }
            : { onClick: openRequest }
          : next.id === CHECKLIST_STEPS.firstPaid
            ? { href: APP_ROUTES.invoices }
            : { onClick: openReceive };

  return (
    <section aria-labelledby="setup-guide" className="rounded-lg border border-line bg-surface">
      <h2 id="setup-guide">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={() => setExpanded((value) => !value)}
          className="flex w-full items-center gap-2 rounded-lg px-3 pt-2.5 pb-1.5 text-left outline-none focus-visible:outline-2 focus-visible:outline-focus"
        >
          <span className="text-sm font-medium text-ink">{COPY.title}</span>
          <span className="text-xs text-muted tabular-nums">
            {COPY.progress(done, shown.length)}
          </span>
          <ChevronUp
            aria-hidden
            className={`ml-auto size-3.5 text-muted transition-transform duration-[var(--fw-duration-base)] ease-out motion-reduce:transition-none ${expanded ? "" : "rotate-180"}`}
          />
        </button>
      </h2>
      <ol aria-hidden className="flex gap-1 px-3 pb-2.5">
        {shown.map((step) => (
          <li
            key={step.id}
            className={`h-1 flex-1 rounded-pill ${step.done ? "bg-ink" : step === next ? "bg-accent" : "bg-line"}`}
          />
        ))}
      </ol>
      <div
        id={panelId}
        inert={!expanded}
        className={`grid transition-[grid-template-rows] duration-[var(--fw-duration-base)] ease-out motion-reduce:transition-none ${expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="border-t border-line px-3 pt-3 pb-3">
            <p className="text-sm font-medium text-ink">{text.title}</p>
            <p className="mt-0.5 text-xs text-muted">{text.hint}</p>
            <div className="mt-3 flex items-center gap-1">
              {"href" in action ? (
                <Link
                  href={action.href}
                  className={buttonClasses({ variant: "secondary", size: "sm" })}
                >
                  {text.action}
                </Link>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={action.busy}
                  onClick={action.onClick}
                >
                  {text.action}
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                aria-label={COPY.skipStep(text.title)}
                onClick={() => dismiss({ ...dismissal, skipped: [...dismissal.skipped, next.id] })}
              >
                {COPY.skip}
              </Button>
            </div>
            {error ? (
              <p role="alert" className="mt-2 text-xs text-danger">
                {error}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
