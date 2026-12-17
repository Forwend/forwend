import type { Metadata } from "next";
import { PRIVACY } from "@/screens/legal/constants/privacy";
import { LegalScreen } from "@/screens/legal/legal-screen";
import { APP_ROUTES } from "@/shared/config/routes";

export const metadata: Metadata = {
  title: PRIVACY.title,
  description: PRIVACY.description,
  alternates: { canonical: APP_ROUTES.privacy },
};

export default function PrivacyPage() {
  return <LegalScreen doc={PRIVACY} />;
}
