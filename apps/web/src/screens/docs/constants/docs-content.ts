import type { DocsArticle } from "../types/docs";
import { API_PAGES } from "./docs-api";
import { GUIDE_PAGES } from "./docs-guides";
import { PAYMENT_PAGES } from "./docs-payments";
import { REFERENCE_PAGES } from "./docs-reference";

export const DOCS = {
  title: "Documentation",
  heading: "Build your payment flow.",
  description:
    "Guides and API references for stablecoin invoices, payment links and checkout. Try a test payment in Developer mode first.",
} as const;

export const DOCS_GROUPS = [
  "Start here",
  "Collect payments",
  "Payments",
  "Integrate",
  "API reference",
  "Reference",
  "Updates",
] as const;
export const DOCS_PAGES: readonly DocsArticle[] = [
  ...GUIDE_PAGES,
  ...PAYMENT_PAGES,
  ...API_PAGES,
  ...REFERENCE_PAGES,
];

export { LEGACY_DOCS_ANCHORS } from "./docs-legacy-anchors";
