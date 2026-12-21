import { docsPath } from "@/shared/config/docs-routes";

export const DOCS_SEARCH_COPY = {
  label: "Search documentation",
  trigger: "Search docs",
  placeholder: "Search guides, fields and errors",
  cancel: "Cancel",
  suggested: "Suggested",
  results: "Results",
  loading: "Loading search…",
  loadFailed: "Could not load search.",
  retry: "Try again",
  noResults: (query: string) => `No results for “${query}”`,
  noResultsHint: "Try a field name, an event or an error code.",
  count: (count: number) => `${count} ${count === 1 ? "result" : "results"}`,
  move: "to move",
  open: "to open",
  close: "to close",
  macShortcut: "⌘K",
  shortcut: "Ctrl K",
} as const;

export const DOCS_SEARCH_LIMITS = {
  pages: 5,
  sectionsPerPage: 3,
  /** Shorter words match only at the start of a prose word: inside words or in code they match almost anything. */
  looseFrom: 3,
  snippet: 110,
  /** How much text a snippet keeps before its match. */
  snippetLead: 32,
} as const;

/** Shown before anything is typed and when nothing matches; kept small so the docs corpus loads on demand. */
export const DOCS_SEARCH_SUGGESTIONS = [
  {
    href: docsPath("start/first-test-payment"),
    title: "Your first test payment",
    description:
      "Create a hosted checkout, pay with test tokens, and verify the result on your server.",
    group: "Start here",
  },
  {
    href: docsPath("start/choose-an-integration"),
    title: "Choose an integration",
    description: "Start with the way you collect payments. Add code only when you need it.",
    group: "Start here",
  },
  {
    href: docsPath("integrate/webhooks"),
    title: "Webhooks and verification",
    description:
      "Receive signed payment events. Check the current payment status before you fulfill an order.",
    group: "Integrate",
  },
  {
    href: docsPath("api/checkout-sessions"),
    title: "Checkout sessions",
    description: "One server-created purchase attempt, scoped to a store and mode.",
    group: "API reference",
  },
] as const;
