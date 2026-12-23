"use client";

import {
  Badge,
  Button,
  buttonClasses,
  ChoiceCard,
  Form,
  FreelancerIcon,
  MerchantIcon,
  TextField,
} from "@forwend/ui-web";
import { Check } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { useCreateProfileMutation } from "@/features/profiles/api/profiles-api";
import { ProfileAvatar } from "@/features/profiles/components/profile-avatar";
import {
  NEW_PROFILE_KINDS,
  PROFILE_KIND_LABELS,
  PROFILE_KINDS,
  PROFILE_NAME_MAX,
  PROFILES_MAX,
  ROLES,
} from "@/features/profiles/constants/profile";
import { NEW_PROFILE_COPY as COPY } from "@/features/profiles/constants/profiles-copy";
import { useAppSession } from "@/features/profiles/hooks/use-app-session";
import type { NewProfileKind, ProfileKind } from "@/features/profiles/types/profile";
import { apiError } from "@/shared/api/api-error";
import { FlowBar } from "@/shared/components/step-form";
import { APP_ROUTES } from "@/shared/config/routes";
import { PHONE_ACTION } from "@/shared/constants/phone-action";

const KIND_ICONS = {
  [PROFILE_KINDS.freelancer]: FreelancerIcon,
  [PROFILE_KINDS.merchant]: MerchantIcon,
} as const;

// One idempotency key per filled-in form: a retry makes one profile.
export function NewProfileForm() {
  const { profiles, chooseProfile } = useAppSession();
  const [createProfile] = useCreateProfileMutation();
  const router = useRouter();
  const keys = useRef(new Map<string, string>());
  const [kind, setKind] = useState<NewProfileKind>(PROFILE_KINDS.freelancer);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [nameError, setNameError] = useState("");
  const [formError, setFormError] = useState("");
  // The cap counts owned profiles, not ones joined on a team.
  const owned = profiles.filter((profile) => profile.role === ROLES.owner).length;
  const full = owned >= PROFILES_MAX;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (full) return setFormError(COPY.errors.cap);
    if ([...name.trim()].length > PROFILE_NAME_MAX) return setNameError(COPY.errors.name);
    setNameError("");
    setFormError("");
    setBusy(true);
    try {
      const body = { kind, name: name.trim() };
      const values = JSON.stringify(body);
      const key = keys.current.get(values) ?? crypto.randomUUID();
      keys.current.set(values, key);
      const profile = await createProfile({ idempotencyKey: key, body }).unwrap();
      chooseProfile(profile.profileId);
      router.push(APP_ROUTES.home);
    } catch (error) {
      const message = apiError(error).message ?? "";
      if (message.includes("profiles")) setFormError(COPY.errors.cap);
      else if (message.includes("name")) setNameError(COPY.errors.name);
      else setFormError(COPY.errors.failed);
      setBusy(false);
    }
  };

  const fresh = <NewRow kind={kind} name={name.trim()} />;
  return (
    <div
      data-phone-flow
      className="grid justify-center gap-x-18 phone:justify-stretch gap-y-8 pt-2 phone:pt-0 lg:grid-cols-[minmax(0,37.5rem)_minmax(0,22.5rem)] lg:pt-6"
    >
      <Form onSubmit={submit} className="w-full max-w-[37.5rem]">
        <FlowBar title={COPY.title} cancelHref={APP_ROUTES.home} cancel={COPY.cancel} />
        <h1 className="text-[1.625rem] leading-tight font-medium tracking-tight text-ink max-sm:sr-only sm:text-[1.875rem]">
          {COPY.title}
        </h1>
        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2.5 text-sm font-medium text-ink phone:mb-4 phone:text-xl phone:font-semibold phone:tracking-tight">
            {COPY.kindLegend}
          </legend>
          <div className="grid grid-cols-2 gap-3 phone:grid-cols-1">
            {NEW_PROFILE_KINDS.map((value) => (
              <ChoiceCard
                key={value}
                type="radio"
                name="kind"
                value={value}
                checked={kind === value}
                onChange={() => setKind(value)}
                icon={KIND_ICONS[value]}
                title={PROFILE_KIND_LABELS[value]}
                hint={
                  <>
                    {COPY.kinds[value].hint}
                    <ul className="flex flex-col gap-1.5 text-xs max-sm:hidden">
                      {COPY.kinds[value].includes.map((item) => (
                        <li key={item} className="flex items-center gap-2">
                          <Check aria-hidden className="size-3.5 shrink-0 text-accent" />
                          {item}
                        </li>
                      ))}
                    </ul>
                  </>
                }
              />
            ))}
          </div>
        </fieldset>
        <TextField
          label={COPY.nameLabel}
          placeholder={COPY.kinds[kind].placeholder}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setNameError("");
          }}
          error={nameError || undefined}
        />
        <div className="phone:hidden lg:hidden">{fresh}</div>
        <p role="alert" className="text-sm text-danger empty:hidden">
          {formError || (full ? COPY.errors.cap : "")}
        </p>
        <div className="grid grid-cols-2 items-center gap-3 border-t border-line pt-4 phone:border-0 phone:pt-0 sm:flex sm:justify-between">
          <Link
            href={APP_ROUTES.home}
            className={`${buttonClasses({ variant: "ghost", size: "lg" })} order-2 justify-self-start phone:hidden sm:order-none`}
          >
            {COPY.cancel}
          </Link>
          <div className="contents sm:flex sm:items-center sm:gap-4">
            <span className="order-3 justify-self-end text-sm phone:order-first phone:col-span-2 phone:justify-self-start text-muted tabular-nums sm:order-none">
              {COPY.count(owned, PROFILES_MAX)}
            </span>
            <span data-phone-action className={`contents ${PHONE_ACTION}`}>
              <Button
                type="submit"
                size="lg"
                loading={busy}
                disabled={full}
                className="order-1 col-span-2 sm:order-none sm:min-w-40"
              >
                {COPY.create}
              </Button>
            </span>
          </div>
        </div>
      </Form>
      <aside className="hidden flex-col gap-3 pt-1.5 lg:flex">
        <p className="text-sm text-muted">{COPY.listTitle}</p>
        <ul className="flex flex-col gap-0.5 rounded-lg border border-line bg-surface p-2 shadow-sm">
          {profiles.map((profile) => (
            <li key={profile.profileId} className="flex items-center gap-3 rounded-md px-3 py-2.5">
              <ProfileAvatar kind={profile.kind} />
              <ProfileName name={profile.name} kind={profile.kind} />
            </li>
          ))}
          <li>{fresh}</li>
        </ul>
        <ul className="mt-2 flex flex-col gap-3 text-sm">
          {COPY.gets.map((point) => (
            <li key={point} className="flex items-center gap-2.5 text-ink">
              <Check aria-hidden className="size-4 shrink-0 text-accent" />
              {point}
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function NewRow({ kind, name }: { kind: ProfileKind; name: string }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-dashed border-brand-edge bg-surface-2 px-3 py-2.5">
      <ProfileAvatar kind={kind} />
      <ProfileName name={name || null} kind={kind} grow />
      <Badge tone="success">{COPY.newBadge}</Badge>
    </div>
  );
}

// The kind shows under a name only when the name is not the kind itself.
function ProfileName({
  name,
  kind,
  grow,
}: {
  name: string | null;
  kind: ProfileKind;
  grow?: boolean;
}) {
  const label = PROFILE_KIND_LABELS[kind];
  return (
    <span className={`flex min-w-0 flex-col leading-tight ${grow ? "flex-1" : ""}`}>
      <span className="truncate text-sm text-ink">{name ?? label}</span>
      {name && name !== label ? <span className="text-xs text-muted">{label}</span> : null}
    </span>
  );
}
