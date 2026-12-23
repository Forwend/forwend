"use client";

import {
  BUTTON_VARIANTS,
  Button,
  type ButtonStyleOptions,
  COPY_STATUS,
  cx,
  IconButton,
  iconButtonClasses,
  QrCode,
  RowButton,
  rowButtonClasses,
  Sheet,
  useCopy,
} from "@forwend/ui-web";
import { Check, ChevronRight, Copy, ExternalLink, QrCode as QrIcon, Share } from "lucide-react";
import { useState } from "react";
import { PHONE_ACTION_BAR } from "@/features/invoices/constants/invoice-detail";
import { INVOICE_COPY as COPY } from "@/features/invoices/constants/invoices-copy";
import { payLinkUrl } from "@/features/invoices/lib/invoices";

const ICON = "size-[var(--fw-icon-sm)]";
const ROW_ICON = "size-[var(--fw-icon-md)] shrink-0 text-muted";

export interface InvoicePayLinkProps {
  payToken: string;
}

// The page never prints the link: it is long, and the QR, Copy link and Share carry it.
const OUTLINED = "border border-line bg-surface text-ink hover:bg-surface-2";

/** In the page header from large screens; on phones, tiles under the figure. */
export function InvoicePayLinkActions({ payToken }: InvoicePayLinkProps) {
  const link = payLinkUrl(payToken);
  const [qr, setQr] = useState(false);
  return (
    <>
      <IconButton
        label={COPY.showQr}
        size="md"
        aria-haspopup="dialog"
        title={COPY.showQr}
        onClick={() => setQr(true)}
        className={OUTLINED}
      >
        <QrIcon aria-hidden className={ICON} />
        <span className="sm:hidden">{COPY.qrShort}</span>
      </IconButton>
      <a
        href={`${link}?preview=1`}
        target="_blank"
        rel="noopener noreferrer"
        title={COPY.openPayPage}
        className={cx(iconButtonClasses("md"), OUTLINED)}
      >
        <ExternalLink aria-hidden className={ICON} />
        <span className="sm:hidden">{COPY.payPageShort}</span>
        <span className="sr-only">
          <span className="max-sm:hidden">{COPY.openPayPage}</span> {COPY.inNewTab}
        </span>
      </a>
      <CopyLink link={link} className="phone:order-first" />
      <QrSheet link={link} open={qr} onOpenChange={setQr} />
    </>
  );
}

/** Tablets: rows under the amount panel, with Copy link and Share in the bottom bar. */
export function InvoicePayLinkPhone({ payToken }: InvoicePayLinkProps) {
  const link = payLinkUrl(payToken);
  const [qr, setQr] = useState(false);
  return (
    <div className="col-span-full flex flex-col gap-2 phone:hidden lg:hidden">
      <ul className="fw-panel flex flex-col p-1.5">
        <li>
          <RowButton aria-haspopup="dialog" onClick={() => setQr(true)}>
            <QrIcon aria-hidden className={ROW_ICON} />
            <span className="min-w-0 flex-1">{COPY.showQr}</span>
            <ChevronRight aria-hidden className={`${ICON} shrink-0 text-muted`} />
          </RowButton>
        </li>
        <li>
          <a
            href={`${link}?preview=1`}
            target="_blank"
            rel="noopener noreferrer"
            className={rowButtonClasses()}
          >
            <ExternalLink aria-hidden className={ROW_ICON} />
            <span className="min-w-0 flex-1">
              {COPY.openPayPage}
              <span className="sr-only"> {COPY.inNewTab}</span>
            </span>
          </a>
        </li>
      </ul>
      <div className={PHONE_ACTION_BAR}>
        <CopyLink link={link} className="h-11 flex-1" />
        <ShareLink link={link} variant={BUTTON_VARIANTS.secondary} className="h-11" />
      </div>
      <QrSheet link={link} open={qr} onOpenChange={setQr} />
    </div>
  );
}

function QrSheet({
  link,
  open,
  onOpenChange,
}: {
  link: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={COPY.sendTitle}>
      <QrCode value={link} label={COPY.qrLabel} className="mx-auto w-full max-w-64" />
    </Sheet>
  );
}

function CopyLink({ link, className }: { link: string; className?: string }) {
  const [status, copy] = useCopy(link);
  const label =
    status === COPY_STATUS.copied
      ? COPY.copied
      : status === COPY_STATUS.failed
        ? COPY.copyFailed
        : COPY.copy;
  return (
    <>
      <Button onClick={() => void copy()} className={className}>
        {status === COPY_STATUS.copied ? (
          <Check aria-hidden className={ICON} />
        ) : (
          <Copy aria-hidden className={ICON} />
        )}
        {status === COPY_STATUS.copied ? (
          <>
            <span className="sm:hidden">{COPY.copiedShort}</span>
            <span className="max-sm:hidden">{label}</span>
          </>
        ) : (
          label
        )}
      </Button>
      <span role="status" className="sr-only">
        {status === COPY_STATUS.idle ? "" : label}
      </span>
    </>
  );
}

function ShareLink({
  link,
  ...style
}: { link: string } & ButtonStyleOptions & { className?: string }) {
  if (typeof navigator.share !== "function") return null;
  return (
    <Button
      {...style}
      // Closing the share sheet without sharing rejects too; there is nothing to report.
      onClick={() => void navigator.share({ url: link }).catch(() => {})}
    >
      <Share aria-hidden className={ICON} />
      {COPY.share}
    </Button>
  );
}
