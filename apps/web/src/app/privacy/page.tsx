import type { Metadata } from "next";
import { PRIVACY } from "@/screens/docs/constants/legal-privacy";
import { LegalScreen } from "@/screens/docs/legal-screen";
import { APP_ROUTES } from "@/shared/config/routes";

export const metadata: Metadata = {
  title: PRIVACY.title,
  description: PRIVACY.description,
  alternates: { canonical: APP_ROUTES.privacy },
};

export default function PrivacyPage() {
  return <LegalScreen doc={PRIVACY} />;
}
