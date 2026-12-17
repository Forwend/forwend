export const DOCS_SEARCH_COPY = {
  label: "Search documentation",
  trigger: "Search docs",
  placeholder: "Search guides, fields and errors",
  cancel: "Cancel",
  suggested: "Suggested",
  results: "Results",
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

/** Shown before anything is typed and when nothing matches. */
export const DOCS_SEARCH_SUGGESTIONS = [
  "start/first-test-payment",
  "start/choose-an-integration",
  "integrate/webhooks",
  "api/checkout-sessions",
] as const;
