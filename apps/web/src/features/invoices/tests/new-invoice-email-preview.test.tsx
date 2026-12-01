// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { NewInvoicePreview } from "@/features/invoices/components/new-invoice-preview";
import { newInvoicePreview } from "@/features/invoices/lib/new-invoice";

type NewInvoiceDraft = Parameters<typeof newInvoicePreview>[0];

afterEach(cleanup);

const draft = (over: Partial<NewInvoiceDraft> = {}): NewInvoiceDraft => ({
  request: false,
  testnet: false,
  issuer: {
    name: "Ada Lovelace",
    address: "12 Market Street",
    country: "PT",
    taxId: null,
    email: "ada@example.com",
  },
  typed: {
    title: "Brand guide",
    note: "",
    client: "Northwind",
    clientAddress: "",
    clientTaxId: "",
  },
  country: "",
  reference: "",
  today: "2026-12-01",
  supplyDate: null,
  dueDate: "2026-12-15",
  closes: "7 days",
  items: [],
  decimals: 6,
  money: (units: bigint) => `${units} USDC`,
  total: 5_000_000n,
  clientFee: 0n,
  due: "5.00 USDC",
  token: null,
  ...over,
});

function showEmail(preview: ReturnType<typeof newInvoicePreview>) {
  render(<NewInvoicePreview {...preview} />);
  fireEvent.click(screen.getByRole("radio", { name: "Email" }));
  return screen.getByRole("region", { name: "Preview" }).textContent ?? "";
}

it("draws the sent-invoice email as apps/backend/internal/notify writes it", () => {
  const text = showEmail(newInvoicePreview(draft()));
  // The same header file the emails load, through Next's image route.
  const src = screen.getByRole("img", { name: "Forwend" }).getAttribute("src") ?? "";
  expect(decodeURIComponent(src)).toContain("/email/header.jpg");
  for (const line of [
    "Invoice from Ada Lovelace",
    "Hi Northwind,",
    "Ada Lovelace sent you an invoice.",
    "5.00 USDC",
    "You can pay it online from a crypto wallet or an exchange. You don’t need a Forwend account.",
    "Due date15 Dec 2026",
    "You choose on the payment page",
    "View and pay",
    "Download the invoice (PDF)",
    "The Forwend team",
    "Ada Lovelace sent you this invoice through Forwend. Reply to this email to reach them.",
  ]) {
    expect(text).toContain(line);
  }
});

it("greets an unnamed client and marks a request's typed sender name as unchecked", () => {
  const text = showEmail(
    newInvoicePreview(
      draft({
        request: true,
        issuer: null,
        typed: { title: "", note: "", client: "Mara", clientAddress: "", clientTaxId: "" },
      }),
    ),
  );
  expect(text).toContain("Hi there,");
  expect(text).toContain("Mara sent you an invoice.");
  expect(text).toContain("The invoice’s creator typed this name. Forwend doesn’t check it.");
});

it("starts a testnet draft's email with the test mode line and ends the footer with Forwend", () => {
  const text = showEmail(newInvoicePreview(draft({ testnet: true })));
  expect(text).toContain("Test mode: testnet tokens have no value.");
  expect(text.trim().endsWith("Reply to this email to reach them.Forwend")).toBe(true);
});
