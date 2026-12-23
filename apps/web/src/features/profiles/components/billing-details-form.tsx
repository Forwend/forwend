"use client";

import {
  Button,
  buttonClasses,
  ComboboxField,
  Form,
  TextAreaField,
  TextField,
  TONES,
  useToast,
} from "@forwend/ui-web";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { useSaveBillingDetailsMutation } from "@/features/profiles/api/profiles-api";
import { BILLING_FIELDS, BILLING_LIMITS } from "@/features/profiles/constants/billing-details";
import { BILLING_DETAILS_COPY as COPY } from "@/features/profiles/constants/profiles-copy";
import { billingErrors } from "@/features/profiles/lib/billing-details";
import type { BillingDetailsBody } from "@/features/profiles/types/billing-details";
import { namedField } from "@/shared/api/api-error";
import { FieldGroup } from "@/shared/components/field-group";
import { PHONE_ACTION } from "@/shared/constants/phone-action";
import { countryOptions } from "@/shared/lib/countries";

type Field = keyof BillingDetailsBody;

const COUNTRY_ID = "billing-country";

export interface BillingDetailsFormProps {
  profileId: string;
  saved: BillingDetailsBody | null;
  next: string;
  business: boolean;
}

export function BillingDetailsForm({ profileId, saved, next, business }: BillingDetailsFormProps) {
  const [save] = useSaveBillingDetailsMutation();
  const toast = useToast();
  const router = useRouter();
  const countries = useMemo(countryOptions, []);
  const [country, setCountry] = useState(saved?.country ?? "");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const value = (name: Field) => String(new FormData(form).get(name) ?? "").trim();
    const body: BillingDetailsBody = {
      name: value("name"),
      address: value("address"),
      country,
      taxId: value("taxId") || null,
      email: value("email"),
    };
    const shown = billingErrors(body);
    flushSync(() => {
      setErrors(shown);
      setFormError("");
    });
    if (Object.keys(shown).length > 0) {
      form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      return;
    }
    setBusy(true);
    try {
      await save({ profileId, body }).unwrap();
      toast({ tone: TONES.success, title: COPY.saved });
      router.push(next);
    } catch (error) {
      const field = namedField(error, BILLING_FIELDS);
      if (field) {
        flushSync(() => setErrors({ [field]: COPY.errors.invalid[field] }));
        form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      } else setFormError(COPY.errors.failed);
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={submit}>
      <FieldGroup title={COPY.contactGroup}>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label={business ? COPY.businessName : COPY.name}
            name="name"
            autoComplete={business ? "organization" : "name"}
            defaultValue={saved?.name}
            maxLength={BILLING_LIMITS.name}
            error={errors.name}
          />
          <TextField
            label={COPY.email}
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={saved?.email}
            maxLength={BILLING_LIMITS.email}
            error={errors.email}
          />
        </div>
      </FieldGroup>
      <FieldGroup title={COPY.addressGroup}>
        <TextAreaField
          label={COPY.address}
          name="address"
          autoComplete="street-address"
          defaultValue={saved?.address}
          maxLength={BILLING_LIMITS.address}
          error={errors.address}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <ComboboxField
            id={COUNTRY_ID}
            label={COPY.country}
            placeholder={COPY.countryPlaceholder}
            searchLabel={COPY.searchCountries}
            options={countries}
            value={country}
            onValueChange={(value) => {
              setCountry(value);
              setErrors((current) => ({ ...current, country: undefined }));
            }}
            error={errors.country}
          />
          <TextField
            label={COPY.taxId}
            name="taxId"
            defaultValue={saved?.taxId ?? ""}
            maxLength={BILLING_LIMITS.taxId}
            error={errors.taxId}
          />
        </div>
      </FieldGroup>
      <div
        data-phone-action
        className={`flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3 ${PHONE_ACTION}`}
      >
        <Button type="submit" loading={busy}>
          {COPY.save}
        </Button>
        <Link href={next} className={`${buttonClasses({ variant: "ghost" })} phone:hidden`}>
          {COPY.cancel}
        </Link>
      </div>
      <p role="alert" className="min-h-5 text-sm text-danger">
        {formError}
      </p>
    </Form>
  );
}
