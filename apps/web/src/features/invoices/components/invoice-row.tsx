import { StatusPill } from "@forwend/ui-web";
import { FileText } from "lucide-react";
import { InvoiceAmount } from "@/features/invoices/components/invoice-amount";
import { INVOICES_COPY } from "@/features/invoices/constants/invoices-copy";
import { canStillBePaid, invoiceNumber, invoiceStatus } from "@/features/invoices/lib/invoices";
import type { InvoiceSummary, InvoiceToken } from "@/features/invoices/types/invoices";
import { NetworkWords } from "@/shared/components/chains/network-words";
import type { PhoneRow } from "@/shared/components/data-table";
import { RowTile } from "@/shared/components/row-tile";
import { formatDueDateShort, timeOfDay } from "@/shared/lib/dates";

/** None when the client may choose the network. */
const chainOf = (inv: InvoiceSummary) => (inv.optionCount > 1 ? undefined : inv.chainId);

/** An invoice table's first cell. */
export function InvoiceName({ invoice }: { invoice: InvoiceSummary }) {
  return (
    <span className="flex min-w-0 items-center gap-3">
      <RowTile icon={FileText} chainId={chainOf(invoice)} small />
      <span className="truncate font-medium text-ink">
        {invoiceNumber(invoice.number)}
        <NetworkWords chainId={chainOf(invoice)} />
      </span>
    </span>
  );
}

export interface InvoiceRowParts {
  tokens: readonly InvoiceToken[] | null;
  detail: string | null;
  noDetail: string;
}

/** An invoice in a phone's list, laid out as a payment is; what is still owed shows its due date for the time. */
export function invoiceRow(
  inv: InvoiceSummary,
  { tokens, detail, noDetail }: InvoiceRowParts,
): PhoneRow {
  const now = new Date();
  const due = canStillBePaid(inv, invoiceStatus(inv), now) ? inv.dueDate : null;
  return {
    leading: <RowTile icon={FileText} chainId={chainOf(inv)} />,
    title: (
      <>
        {invoiceNumber(inv.number)}
        <NetworkWords chainId={chainOf(inv)} />
      </>
    ),
    time: due ? (
      <time dateTime={due}>{INVOICES_COPY.due(formatDueDateShort(due, now))}</time>
    ) : (
      <time dateTime={inv.createdAt}>{timeOfDay(inv.createdAt)}</time>
    ),
    value: <InvoiceAmount invoice={inv} tokens={tokens} nowrap className="justify-end" />,
    detail: detail ?? <span className="text-subtle">{noDetail}</span>,
    meta: <StatusPill status={invoiceStatus(inv)} />,
  };
}
