import type { z } from "zod";
import type { AMOUNT_KINDS, LINK_STATES } from "@/features/links/constants/links";
import type {
  linkBodySchema,
  linkPayArgSchema,
  linkPaySchema,
  linkRowSchema,
  linkSchema,
  linksPageSchema,
  publicLinkSchema,
} from "@/features/links/schemas/links";

export type Link = z.infer<typeof linkSchema>;

export type LinkRow = z.infer<typeof linkRowSchema>;

export type LinksPage = z.infer<typeof linksPageSchema>;

export type LinkBody = z.infer<typeof linkBodySchema>;

export type PublicLink = z.infer<typeof publicLinkSchema>;

export type LinkPay = z.infer<typeof linkPaySchema>;

export type LinkPayArg = z.infer<typeof linkPayArgSchema>;

export type LinkState = (typeof LINK_STATES)[keyof typeof LINK_STATES];

export type AmountKind = (typeof AMOUNT_KINDS)[keyof typeof AMOUNT_KINDS];

export type LinkField = "title" | "slug" | "amountUsd" | "minUsd" | "maxUsd" | "maxPayments";
