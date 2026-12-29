import type { z } from "zod";
import type {
  BILLING_THEN,
  FEES_PAID_BY,
  NEW_PROFILE_KINDS,
  PERMISSIONS,
  PROFILE_KINDS,
  ROLES,
} from "@/features/profiles/constants/profile";
import type { RECORD_MISSING_COPY } from "@/features/profiles/constants/profiles-copy";
import type {
  meSchema,
  profileSchema,
  recordPlaceSchema,
} from "@/features/profiles/schemas/profiles";

export type ProfileKind = (typeof PROFILE_KINDS)[keyof typeof PROFILE_KINDS];

export type NewProfileKind = (typeof NEW_PROFILE_KINDS)[number];

export type Role = (typeof ROLES)[keyof typeof ROLES];

export type FeesPaidBy = (typeof FEES_PAID_BY)[keyof typeof FEES_PAID_BY];

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export type Profile = z.infer<typeof profileSchema>;

export type Me = z.infer<typeof meSchema>;

/** The record pages, named as in their paths. */
export type RecordKind = keyof typeof RECORD_MISSING_COPY.nouns;

export type RecordPlace = z.infer<typeof recordPlaceSchema>;

export type BillingThen = Exclude<
  (typeof BILLING_THEN)[keyof typeof BILLING_THEN],
  typeof BILLING_THEN.param
>;
