import { APP_ROUTES } from "@/shared/config/routes";

// Titles and links only: the navigation runs in the browser, and the page text stays on the server.
export const LEGAL_LINKS = {
  terms: { href: APP_ROUTES.terms, title: "Terms of Service" },
  privacy: { href: APP_ROUTES.privacy, title: "Privacy Policy" },
} as const;

export const LEGAL_PAGES = Object.values(LEGAL_LINKS);
