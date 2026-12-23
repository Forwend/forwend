import { TRANSACTION_CLASSES } from "@/features/transactions/constants/transactions";
import { typeName } from "@/features/transactions/lib/transactions";
import type { Transaction } from "@/features/transactions/types/transactions";
import { RecordLink } from "@/shared/components/record-link";
import { APP_ROUTES } from "@/shared/config/routes";

/** What a transfer was for. The app sets it; the link opens the record behind it. */
export function TransactionType({ t }: { t: Transaction }) {
  const paid = t.invoice?.invoiceId ?? t.payment?.paymentId;
  return paid ? (
    <RecordLink href={`${APP_ROUTES.payments}/${paid}`}>{typeName(t)}</RecordLink>
  ) : t.classification === TRANSACTION_CLASSES.agentPayment ? (
    <RecordLink href={APP_ROUTES.agents}>{typeName(t)}</RecordLink>
  ) : (
    <span className="text-muted">{typeName(t)}</span>
  );
}
