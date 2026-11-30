export const COMMAND_COPY = {
  title: "Search",
  placeholder: "Search pages, profiles, transactions",
  pages: "Pages",
  actions: "Actions",
  profiles: "Profiles",
  noResults: "Nothing found.",
  searching: "Searching transactions…",
  switchTo: "Switch to",
  hint: "to open",
  darkOn: "Turn on dark mode",
  darkOff: "Turn off dark mode",
  transfer: (counterparty: string, network: string) => `${counterparty} on ${network}`,
} as const;
