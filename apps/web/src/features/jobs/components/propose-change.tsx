"use client";

import { BUTTON_VARIANTS, Button, Dialog, TextField, TONES, useToast } from "@forwend/ui-web";
import { Plus } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useProposeChangeMutation } from "@/features/jobs/api/jobs-api";
import { CHANGE_ERRORS, JOB_LIMITS } from "@/features/jobs/constants/jobs";
import { JOBS_COPY } from "@/features/jobs/constants/jobs-copy";
import { dueDays, paymentCents } from "@/features/jobs/lib/jobs";
import type { PaymentField } from "@/features/jobs/types/jobs";
import { apiError, failureText, invalidValue } from "@/shared/api/api-error";
import { usdFromCents } from "@/shared/lib/money";

const COPY = JOBS_COPY.detail;
const FORM = JOBS_COPY.form;

export interface ProposeChangeProps {
  profileId: string;
  jobId: string;
  onProposed: () => void;
  tile?: boolean; // one of the record's tiles on phones
}

// One idempotency key per filled-in form, so a double click or retry adds one change.
export function ProposeChange({ profileId, jobId, onProposed, tile }: ProposeChangeProps) {
  const [propose, { isLoading }] = useProposeChangeMutation();
  const toast = useToast();
  const keys = useRef(new Map<string, string>());
  const actions = useRef<HTMLFormElement>(null);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState("14");
  const [errors, setErrors] = useState<Partial<Record<PaymentField, string>>>({});
  const [error, setError] = useState("");

  const confirm = async () => {
    const cents = paymentCents(amount);
    const due = dueDays(days);
    const shown = {
      title: title.trim() ? undefined : FORM.errors.required,
      amount: cents === null ? FORM.errors.amount : undefined,
      dueDays: due === null ? FORM.errors.dueDays : undefined,
    };
    flushSync(() => {
      setErrors(shown);
      setError("");
    });
    document.querySelector<HTMLElement>('dialog[open] [aria-invalid="true"]')?.focus();
    if (cents === null || due === null || !title.trim()) return;
    const body = { title: title.trim(), amountUsd: usdFromCents(cents), dueDays: due };
    const values = JSON.stringify(body);
    const key = keys.current.get(values) ?? crypto.randomUUID();
    keys.current.set(values, key);
    try {
      const made = await propose({ profileId, jobId, idempotencyKey: key, body }).unwrap();
      const email = made.payments.at(-1)?.clientEmailed ? made.acceptedEmail : null;
      toast({
        tone: TONES.success,
        title: email ? COPY.proposedEmailed(body.title, email) : COPY.proposed(body.title),
      });
      onProposed();
    } catch (failure) {
      const { code } = apiError(failure);
      if (code === CHANGE_ERRORS.pending || code === CHANGE_ERRORS.finished) {
        actions.current?.closest("dialog")?.close();
        document.getElementById("job-payments")?.focus();
        toast({
          tone: TONES.warning,
          title: code === CHANGE_ERRORS.pending ? COPY.proposePending : COPY.proposeFinished,
        });
        return;
      }
      setError(
        invalidValue(failure) ? COPY.proposeInvalid : failureText(failure, COPY.proposeFailed),
      );
    }
  };

  return (
    <Dialog
      triggerLabel={COPY.propose}
      title={COPY.propose}
      trigger={(open) =>
        tile ? (
          <Button
            variant={BUTTON_VARIANTS.secondary}
            aria-label={COPY.propose}
            onClick={open}
            className="sm:hidden"
          >
            <Plus aria-hidden className="size-[var(--fw-icon-sm)]" />
            {COPY.changeShort}
          </Button>
        ) : (
          <Button size="sm" variant={BUTTON_VARIANTS.secondary} onClick={open}>
            <Plus aria-hidden className="size-[var(--fw-icon-sm)]" />
            {COPY.propose}
          </Button>
        )
      }
    >
      <p>{COPY.proposeBody}</p>
      <div className="mt-4 flex flex-col gap-4">
        <TextField
          label={COPY.proposeTitleLabel}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={JOB_LIMITS.paymentTitle}
          autoComplete="off"
          error={errors.title}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={FORM.amount}
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="0.00"
            autoComplete="off"
            error={errors.amount}
          />
          <TextField
            label={FORM.dueDays}
            value={days}
            onChange={(event) => setDays(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            error={errors.dueDays}
          />
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <form ref={actions} method="dialog" className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="submit" variant={BUTTON_VARIANTS.secondary}>
          {COPY.proposeKeep}
        </Button>
        <Button type="button" loading={isLoading} onClick={confirm}>
          {COPY.proposeConfirm}
        </Button>
      </form>
    </Dialog>
  );
}
