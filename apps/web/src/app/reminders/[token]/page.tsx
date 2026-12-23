import { TooltipProvider } from "@forwend/ui-web";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { STOP_TOKEN_PATTERN } from "@/features/invoices/constants/invoices";
import { STOP_REMINDERS_COPY } from "@/features/invoices/constants/invoices-copy";
import { PublicStoreProvider } from "@/providers/public-store-provider";
import { StopRemindersScreen } from "@/screens/stop-reminders/stop-reminders-screen";
import { NO_INDEX } from "@/shared/config/site";

// Outside the (app) group: opened from a reminder email with no account; the token is a secret link.
export const metadata: Metadata = {
  title: STOP_REMINDERS_COPY.title,
  robots: NO_INDEX,
};

export default async function StopRemindersPage({ params }: PageProps<"/reminders/[token]">) {
  const { token } = await params;
  if (!STOP_TOKEN_PATTERN.test(token)) notFound();
  return (
    <PublicStoreProvider>
      <TooltipProvider>
        <div data-app className="contents">
          <StopRemindersScreen token={token} />
        </div>
      </TooltipProvider>
    </PublicStoreProvider>
  );
}
