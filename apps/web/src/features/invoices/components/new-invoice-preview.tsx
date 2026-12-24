"use client";

import { Button, IconButton, SegmentedControl } from "@forwend/ui-web";
import { Maximize, ZoomIn, ZoomOut } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  InvoiceDocument,
  type InvoiceDocumentProps,
} from "@/features/invoices/components/invoice-document";
import { NEW_INVOICE_COPY } from "@/features/invoices/constants/invoices-copy";
import { SITE } from "@/shared/config/site";

export interface NewInvoicePreviewProps {
  document: InvoiceDocumentProps;
  payer: { name: string; amount: string; network: string };
  email: {
    subject: string;
    name: string; // the client's, for the greeting
    from: string;
    details: readonly (readonly [string, string])[];
    note: string;
    reply: boolean; // replies reach the sender
    testnet: boolean;
  };
  inSheet?: boolean;
}

const COPY = NEW_INVOICE_COPY.preview;

const VIEWS = { invoice: "invoice", payer: "payer", email: "email" } as const;
type View = (typeof VIEWS)[keyof typeof VIEWS];
// Each view's width at 100%, in CSS pixels: an A4 page, the pay page's column, the email's card.
const WIDTHS: Record<View, number> = { invoice: 794, payer: 420, email: 600 };
const A4 = 297 / 210;
const ZOOMS = [50, 75, 100, 125] as const;
const FIT = "fit";
// The canvas's padding on both sides, which a fitted page leaves free.
const GAP = 32;

/** Fit shows a whole page, or in a sheet its whole width; the levels zoom in to read it. */
export function NewInvoicePreview({
  document,
  payer,
  email,
  inSheet = false,
}: NewInvoicePreviewProps) {
  const [view, setView] = useState<View>(VIEWS.invoice);
  const [zoom, setZoom] = useState<typeof FIT | (typeof ZOOMS)[number]>(FIT);
  const canvas = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = canvas.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() =>
      setRoom({ width: element.clientWidth, height: element.clientHeight }),
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const width = WIDTHS[view];
  const fitted =
    room.width === 0
      ? 0.5
      : Math.min(
          1.25,
          (room.width - GAP) / width,
          view === VIEWS.invoice && !inSheet ? (room.height - GAP) / (width * A4) : 1,
        );
  const scale = zoom === FIT ? fitted : zoom / 100;
  const percent = Math.round(scale * 100);
  const smaller = [...ZOOMS].reverse().find((level) => level < percent);
  const larger = ZOOMS.find((level) => level > percent);
  // Read from the last drawing: a new page shows in the count one keystroke later.
  const pages = Math.max(1, canvas.current?.querySelectorAll("figure > div").length ?? 1);
  return (
    <section
      aria-label={COPY.title}
      className={`flex h-full min-h-0 flex-col overflow-hidden ${inSheet ? "gap-2" : "bg-bg"}`}
    >
      <div
        className={
          inSheet
            ? "flex flex-col gap-2"
            : "flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-line p-2"
        }
      >
        <SegmentedControl
          size="sm"
          className={inSheet ? "w-full" : undefined}
          label={COPY.show}
          value={view}
          onValueChange={setView}
          options={Object.values(VIEWS).map((value) => ({ value, label: COPY.views[value] }))}
        />
        <div className="ml-auto flex items-center gap-1">
          <IconButton
            size="sm"
            label={COPY.zoomOut}
            disabled={!smaller}
            onClick={() => smaller && setZoom(smaller)}
          >
            <ZoomOut aria-hidden className="size-[var(--fw-icon-sm)]" />
          </IconButton>
          <span className="min-w-10 text-center text-xs text-muted tabular-nums">
            {COPY.percent(percent)}
          </span>
          <IconButton
            size="sm"
            label={COPY.zoomIn}
            disabled={!larger}
            onClick={() => larger && setZoom(larger)}
          >
            <ZoomIn aria-hidden className="size-[var(--fw-icon-sm)]" />
          </IconButton>
          <Button
            size="sm"
            variant={zoom === FIT ? "secondary" : "ghost"}
            aria-pressed={zoom === FIT}
            onClick={() => setZoom(FIT)}
          >
            <Maximize aria-hidden className="size-[var(--fw-icon-sm)]" />
            {inSheet ? COPY.fitShort : COPY.fit}
          </Button>
        </div>
      </div>
      <div
        ref={canvas}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: keyboard users scroll a page zoomed past the pane
        tabIndex={0}
        className={`flex min-h-0 flex-1 overflow-auto [scrollbar-gutter:stable] overscroll-contain bg-sunken p-4 outline-none focus-visible:ring-2 focus-visible:ring-line-strong focus-visible:ring-inset ${inSheet ? "rounded-md" : ""}`}
      >
        {/* Sized by zoom, not a transform: the text stays sharp and the canvas scrolls by the real size.
            The invoice scales by its own width, and Safari would shrink its text a second time under a zoom. */}
        <div
          className="m-auto shrink-0"
          style={view === VIEWS.invoice ? { width: width * scale } : { width, zoom: scale }}
        >
          {view === VIEWS.invoice ? (
            <InvoiceDocument {...document} />
          ) : view === VIEWS.payer ? (
            <PayerPage {...payer} document={document} />
          ) : (
            <EmailPage {...email} amount={payer.amount} />
          )}
        </div>
      </div>
      {view === VIEWS.invoice && !inSheet ? (
        <p className="border-t border-line px-3 py-2 text-xs text-muted">{COPY.pages(pages)}</p>
      ) : null}
    </section>
  );
}

function PayerPage({
  name,
  amount,
  network,
  document,
}: NewInvoicePreviewProps["payer"] & { document: InvoiceDocumentProps }) {
  return (
    <div className="flex flex-col gap-5 rounded-lg border border-line bg-bg p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-10 place-items-center rounded-md border border-line bg-surface text-sm font-semibold">
          {(name || "?").charAt(0).toUpperCase()}
        </span>
        <span className="min-w-0">
          <span className="block truncate font-semibold text-ink">{name || "—"}</span>
          <span className="block text-sm text-muted">
            {document.kind} {document.number}
          </span>
        </span>
      </div>
      <div>
        <p className="text-sm text-muted">{COPY.amount}</p>
        <p className="text-3xl font-medium tracking-tight text-ink tabular-nums">{amount}</p>
        <p className="text-sm text-muted">{network}</p>
      </div>
      {document.title ? <p className="text-sm font-medium text-ink">{document.title}</p> : null}
      <div className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-4">
        <p className="text-sm text-muted">{COPY.payWith}</p>
        <p className="text-sm font-medium text-ink">{network}</p>
        <span className="grid h-12 place-items-center rounded-md bg-brand text-sm font-medium text-on-brand opacity-60">
          {COPY.showAddress}
        </span>
        <p className="text-xs text-muted">{COPY.sample}</p>
      </div>
    </div>
  );
}

/** The sent-invoice email as apps/backend/internal/notify lays it out (sent, layout.html.tmpl). */
function EmailPage({
  subject,
  name,
  from,
  details,
  note,
  reply,
  testnet,
  amount,
}: NewInvoicePreviewProps["email"] & { amount: string }) {
  const EMAIL = COPY.email;
  return (
    <div data-theme="light" className="rounded-lg bg-surface-2 p-4 text-ink sm:p-6">
      <p className="mb-3 truncate text-sm text-muted">{subject}</p>
      <div className="mx-auto max-w-[37.5rem] overflow-hidden rounded-lg border border-line bg-surface">
        <Image
          src={EMAIL.header}
          alt={EMAIL.headerAlt}
          width={1200}
          height={300}
          className="block h-auto w-full"
        />
        <div className="flex flex-col gap-4 px-6 py-7 text-base [overflow-wrap:anywhere] sm:px-10">
          {testnet ? (
            <p className="rounded-md bg-warning-soft px-3.5 py-2.5 text-sm text-warning">
              {EMAIL.testMode}
            </p>
          ) : null}
          <p>{EMAIL.hi(name)}</p>
          <p>{EMAIL.sent(from)}</p>
          <p className="-mt-2 text-3xl font-semibold tracking-tight tabular-nums">{amount}</p>
          <p>{EMAIL.payHow}</p>
          <dl className="text-sm">
            {details.map(([term, value]) => (
              <div key={term} className="flex justify-between gap-4 border-t border-line py-3">
                <dt className="text-muted">{term}</dt>
                <dd className="text-right">{value}</dd>
              </div>
            ))}
          </dl>
          {note ? <p className="rounded-md bg-surface-2 p-3 text-sm text-muted">{note}</p> : null}
          <span className="self-start rounded-md bg-surface-2 px-6 py-3.5 font-semibold text-accent">
            {EMAIL.button}
          </span>
          <span className="text-sm text-accent underline">{EMAIL.pdf}</span>
          <p className="mt-2">
            {EMAIL.best}
            <br />
            <strong>{EMAIL.team}</strong>
          </p>
        </div>
      </div>
      <div className="mx-auto mt-4 flex max-w-[37.5rem] flex-col gap-2 text-xs text-muted">
        {SITE.supportEmail ? (
          <p>
            {EMAIL.questions} <span className="text-accent underline">{SITE.supportEmail}</span>
          </p>
        ) : null}
        <p>{EMAIL.reason(from, reply)}</p>
        <p>{EMAIL.company}</p>
      </div>
    </div>
  );
}
