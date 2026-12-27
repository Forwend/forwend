"use client";

import {
  AmountField,
  Badge,
  DatePicker,
  SegmentedControl,
  SelectField,
  SwitchCard,
  TextField,
  TONES,
  useToast,
} from "@forwend/ui-web";
import { CalendarDays, Power, Repeat } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FeeSummary } from "@/features/invoices/components/fee-summary";
import { useSaveLinkMutation } from "@/features/links/api/links-api";
import { LinkPreview } from "@/features/links/components/link-preview";
import {
  AMOUNT_KINDS,
  LINK_ADDRESS_FIXED_CODE,
  LINK_ADDRESS_TAKEN_CODE,
  LINK_FIELDS,
  LINK_LIMITS,
  LINK_SETUP_REQUIRED_CODE,
  LINK_SLUG_PATTERN,
} from "@/features/links/constants/links";
import { LINKS_COPY as COPY } from "@/features/links/constants/links-copy";
import { endsAtOf, linkAddress, slugOf } from "@/features/links/lib/links";
import type {
  AmountKind,
  LinkBody,
  LinkField,
  Link as PaymentLink,
} from "@/features/links/types/links";
import { DeveloperModeBadge } from "@/features/profiles/components/developer-mode-badge";
import { FEES_PAID_BY } from "@/features/profiles/constants/profile";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import type { FeesPaidBy } from "@/features/profiles/types/profile";
import type { Store } from "@/features/stores/types/stores";
import { apiError, failureText, namedField } from "@/shared/api/api-error";
import { CopyValue } from "@/shared/components/copy-value";
import { FieldGroup } from "@/shared/components/field-group";
import { StepForm } from "@/shared/components/step-form";
import { APP_ROUTES } from "@/shared/config/routes";
import { LEAST_USD_CENTS, USD_PATTERN } from "@/shared/constants/money";
import { MONEY_COPY } from "@/shared/constants/money-copy";
import { useFormSteps } from "@/shared/hooks/use-form-steps";
import { amountText, parseTokenAmount, usdCents } from "@/shared/lib/money";

export interface LinkFormProps {
  profileId: string;
  link?: PaymentLink;
  stores: readonly Store[];
  feesPaidBy?: FeesPaidBy;
}

const STEPS = { link: "link", amount: "amount", limits: "limits" } as const;
const FIELD_STEPS: Record<LinkField, string> = {
  title: STEPS.link,
  slug: STEPS.link,
  amountUsd: STEPS.amount,
  minUsd: STEPS.amount,
  maxUsd: STEPS.amount,
  maxPayments: STEPS.limits,
};

// A link's price is USD, which the stablecoins hold with 6 decimals (USDC, OUSD); the quote is in their units.
const PRICE_DECIMALS = 6;

// A row of the limits panel without a switch draws its mark as SwitchCard does.
const ROW_ICON_CLASSES =
  "grid size-9 shrink-0 place-items-center rounded-md bg-surface-2 text-muted [&_svg]:size-[var(--fw-icon-md)]";

// A new link's id is made once, so a retried save after an error makes one link.
export function LinkForm({
  profileId,
  link,
  stores,
  feesPaidBy = FEES_PAID_BY.owner,
}: LinkFormProps) {
  const [save] = useSaveLinkMutation();
  const { livemode } = useAppSession().profile;
  const toast = useToast();
  const router = useRouter();
  const linkId = useRef(link?.linkId ?? crypto.randomUUID());
  const [kind, setKind] = useState<AmountKind>(
    link && !link.amountUsd ? AMOUNT_KINDS.open : AMOUNT_KINDS.fixed,
  );
  const [store, setStore] = useState(link?.storeId ?? stores[0]?.storeId ?? "");
  const [endsAt, setEndsAt] = useState<string | null>(link?.endsAt ?? null);
  const [active, setActive] = useState(link?.active ?? true);
  const [clientPays, setClientPays] = useState(
    (link?.feesPaidBy ?? feesPaidBy) === FEES_PAID_BY.client,
  );
  const [reusable, setReusable] = useState(link?.maxPayments !== 1);
  const [errors, setErrors] = useState<Partial<Record<LinkField, string>>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const [typed, setTyped] = useState(() => ({
    title: link?.title ?? "",
    amountUsd: link?.amountUsd ?? "",
    minUsd: link?.minUsd ?? "",
    maxUsd: link?.maxUsd ?? "",
    maxPayments: link?.maxPayments && link.maxPayments !== 1 ? String(link.maxPayments) : "",
  }));
  const readTyped = (event: FormEvent<HTMLFormElement>) => {
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    setTyped({
      title: text("title"),
      amountUsd: text("amountUsd"),
      minUsd: text("minUsd"),
      maxUsd: text("maxUsd"),
      maxPayments: text("maxPayments"),
    });
  };
  const flow = useFormSteps([
    { id: STEPS.link, label: COPY.linkGroup },
    { id: STEPS.amount, label: COPY.amountGroup },
    { id: STEPS.limits, label: COPY.limitsGroup },
  ]);

  const read = (form: HTMLFormElement): LinkBody => {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const usd = (name: string) => text(name) || null;
    const cap = text("maxPayments");
    const slug = slugOf(text("slug"));
    return {
      title: text("title"),
      ...(slug ? { slug } : {}),
      ...(store ? { storeId: store } : {}),
      amountUsd: kind === AMOUNT_KINDS.fixed ? usd("amountUsd") : null,
      minUsd: kind === AMOUNT_KINDS.open ? usd("minUsd") : null,
      maxUsd: kind === AMOUNT_KINDS.open ? usd("maxUsd") : null,
      endsAt,
      maxPayments: !reusable ? 1 : cap ? Number(cap) : null,
      active,
      feesPaidBy: clientPays ? FEES_PAID_BY.client : FEES_PAID_BY.owner,
    };
  };
  const problems = (form: HTMLFormElement) => {
    const body = read(form);
    const cap = String(new FormData(form).get("maxPayments") ?? "").trim();
    const shown: Partial<Record<LinkField, string>> = {};
    if (!body.title) shown.title = COPY.errors.required;
    if (body.slug && !LINK_SLUG_PATTERN.test(body.slug)) shown.slug = COPY.errors.slug;
    if (kind === AMOUNT_KINDS.fixed && !body.amountUsd) shown.amountUsd = COPY.errors.amount;
    for (const field of ["amountUsd", "minUsd", "maxUsd"] as const) {
      const value = body[field];
      if (value !== null && (!USD_PATTERN.test(value) || usdCents(value) < LEAST_USD_CENTS))
        shown[field] = COPY.errors.amount;
    }
    if (body.minUsd && body.maxUsd && !shown.minUsd && Number(body.minUsd) > Number(body.maxUsd))
      shown.maxUsd = COPY.errors.range;
    // Off, the limit field stays mounted (it slides shut), and its value doesn't count.
    if (
      reusable &&
      cap &&
      (!/^\d+$/.test(cap) || Number(cap) < 1 || Number(cap) > LINK_LIMITS.maxPayments)
    )
      shown.maxPayments = COPY.errors.maxPayments;
    return shown;
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const body = read(form);
    const shown = problems(form);
    flushSync(() => {
      setErrors(shown);
      setFormError("");
    });
    if (Object.keys(shown).length > 0) return flow.focusError(form);
    setBusy(true);
    try {
      await save({ profileId, linkId: linkId.current, body }).unwrap();
      toast({ tone: TONES.success, title: COPY.saved(body.title) });
      router.push(link ? APP_ROUTES.links : `${APP_ROUTES.links}/${linkId.current}`);
    } catch (error) {
      const taken = apiError(error).code === LINK_ADDRESS_TAKEN_CODE;
      const field = taken ? "slug" : namedField(error, LINK_FIELDS);
      if (field) {
        flushSync(() =>
          setErrors({ [field]: taken ? COPY.errors.slugTaken : COPY.errors.invalid[field] }),
        );
        flow.focusError(form);
      } else if (apiError(error).code === LINK_ADDRESS_FIXED_CODE) {
        setFormError(COPY.errors.slugFixed);
      } else if (apiError(error).code === LINK_SETUP_REQUIRED_CODE) {
        setFormError(COPY.errors.notReady);
      } else setFormError(failureText(error, COPY.errors.failed));
      setBusy(false);
    }
  };

  return (
    <StepForm
      title={link?.title ?? COPY.newTitle}
      status={
        !link ? (
          <DeveloperModeBadge />
        ) : link.livemode ? null : (
          <Badge tone={TONES.warning}>{COPY.testMode}</Badge>
        )
      }
      label={COPY.stepsLabel}
      flow={flow}
      editing={Boolean(link)}
      cancelHref={APP_ROUTES.links}
      copy={COPY}
      busy={busy}
      onContinue={(form) => {
        const here = Object.fromEntries(
          Object.entries(problems(form)).filter(
            ([field]) => FIELD_STEPS[field as LinkField] === flow.at,
          ),
        );
        flushSync(() => setErrors(here));
        if (Object.keys(here).length === 0) return true;
        flow.focusError(form);
        return false;
      }}
      onSubmit={submit}
      onInput={readTyped}
      error={formError}
      preview={
        <LinkPreview
          typed={typed}
          kind={kind}
          store={stores.find((s) => s.storeId === store)}
          endsAt={endsAt}
          reusable={reusable}
          active={active}
        />
      }
    >
      <div data-step={STEPS.link} className={flow.shows(STEPS.link)}>
        <FieldGroup title={COPY.linkGroup}>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              label={COPY.linkTitle}
              name="title"
              autoComplete="off"
              defaultValue={link?.title}
              maxLength={LINK_LIMITS.title}
              error={errors.title}
            />
            {stores.length > 0 ? (
              <SelectField
                label={COPY.store}
                value={store}
                disabled={!!link}
                onValueChange={setStore}
                options={stores.map((s) => ({ value: s.storeId, label: s.name }))}
              />
            ) : null}
          </div>
          {link ? (
            <CopyValue
              label={COPY.address}
              // The app renders only in the browser, after sign-in.
              value={linkAddress(window.location.origin, link.slug)}
              hint={COPY.addressHint}
              copyLabel={COPY.copyLabel}
            />
          ) : (
            <TextField
              label={COPY.addressOptional}
              name="slug"
              start={linkAddress(window.location.host, "")}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              hint={livemode ? COPY.addressNewHint : COPY.addressTestHint}
              error={errors.slug}
              inputClassName="lowercase"
            />
          )}
        </FieldGroup>
      </div>
      <div data-step={STEPS.amount} className={flow.shows(STEPS.amount)}>
        <FieldGroup title={COPY.amountGroup}>
          <SegmentedControl
            label={COPY.amountKind}
            options={[
              { value: AMOUNT_KINDS.fixed, label: COPY.fixedKind },
              { value: AMOUNT_KINDS.open, label: COPY.openKind },
            ]}
            value={kind}
            onValueChange={setKind}
            className="w-full"
          />
          {kind === AMOUNT_KINDS.fixed ? (
            <AmountField
              label={COPY.amount}
              unit={MONEY_COPY.usd}
              name="amountUsd"
              placeholder="0.00"
              defaultValue={link?.amountUsd ?? ""}
              hint={COPY.usdHint}
              error={errors.amountUsd}
            />
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="grid gap-5 sm:grid-cols-2">
                <AmountField
                  label={COPY.min}
                  unit={MONEY_COPY.usd}
                  aria-describedby="link-usd-hint"
                  name="minUsd"
                  placeholder="0.00"
                  defaultValue={link?.minUsd ?? ""}
                  error={errors.minUsd}
                />
                <AmountField
                  label={COPY.max}
                  unit={MONEY_COPY.usd}
                  aria-describedby="link-usd-hint"
                  name="maxUsd"
                  placeholder="0.00"
                  defaultValue={link?.maxUsd ?? ""}
                  error={errors.maxUsd}
                />
              </div>
              <p id="link-usd-hint" className="text-sm text-muted">
                {COPY.usdHint}
              </p>
            </div>
          )}
          <FeeSummary
            profileId={profileId}
            storeId={store || undefined}
            any
            chainId={0}
            token=""
            units={(() => {
              const units = parseTokenAmount(
                kind === AMOUNT_KINDS.fixed ? typed.amountUsd : typed.minUsd || "1",
                PRICE_DECIMALS,
              );
              return typeof units === "string" ? 0n : units;
            })()}
            decimals={PRICE_DECIMALS}
            clientPays={clientPays}
            onClientPays={setClientPays}
            money={(units) =>
              amountText(units, { decimals: PRICE_DECIMALS, symbol: MONEY_COPY.usd })
            }
            feeOnly={kind === AMOUNT_KINDS.open}
          />
        </FieldGroup>
      </div>
      <div data-step={STEPS.limits} className={flow.shows(STEPS.limits)}>
        <FieldGroup title={COPY.limitsGroup}>
          {/* One panel, one row per limit: a switch or the date at each row's end. */}
          <div className="divide-y divide-line rounded-lg border border-line bg-surface">
            <SwitchCard
              flush
              icon={<Repeat />}
              title={COPY.reusable}
              description={reusable ? COPY.reusableOn : COPY.reusableOff}
              checked={reusable}
              onCheckedChange={setReusable}
            >
              <TextField
                label={COPY.maxPayments}
                name="maxPayments"
                inputMode="numeric"
                autoComplete="off"
                placeholder={COPY.unlimited}
                defaultValue={typed.maxPayments}
                hint={COPY.maxPaymentsHint}
                error={errors.maxPayments}
                inline
              />
            </SwitchCard>
            <div className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span aria-hidden className={ROW_ICON_CLASSES}>
                <CalendarDays />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink">{COPY.endsOnRow}</p>
                <p className="text-sm text-muted">{COPY.endsOnHint}</p>
              </div>
              <DatePicker
                label={COPY.endsOn}
                hideLabel
                value={endsAt?.slice(0, 10) ?? null}
                onChange={(day) => setEndsAt(day ? endsAtOf(day) : null)}
                clearLabel={COPY.clearDate}
                className="w-full sm:w-56"
              />
            </div>
            <SwitchCard
              flush
              icon={<Power />}
              title={COPY.active}
              description={active ? COPY.activeOn : COPY.activeOff}
              checked={active}
              onCheckedChange={setActive}
            />
          </div>
        </FieldGroup>
      </div>
    </StepForm>
  );
}
