import type { Metadata } from "next";
import { TERMS } from "@/screens/docs/constants/legal-terms";
import { LegalScreen } from "@/screens/docs/legal-screen";
import { APP_ROUTES } from "@/shared/config/routes";

export const metadata: Metadata = {
  title: TERMS.title,
  description: TERMS.description,
  alternates: { canonical: APP_ROUTES.terms },
};

export default function TermsPage() {
  return <LegalScreen doc={TERMS} />;
}
