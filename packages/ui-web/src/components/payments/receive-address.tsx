"use client";

import { Check, Copy } from "lucide-react";
import { COPY_STATUS, useCopy } from "../../hooks/use-copy";
import { cx } from "../../lib/cx";
import { Button } from "../buttons/button";
import { IconButton } from "../buttons/icon-button";
import { TruncatedAddress } from "./address/truncated-address";

export interface ReceiveAddressProps {
  address: string;
  label?: string;
  footClassName?: string; // where a phone page fixes Copy at its foot; a sheet keeps it under the address
}

// Phones show it short: a tap shows all of it, and Copy always takes all of it. 25.2 = 42 chars at 0.6em; 21px spare for Chromium's rounding.
const START = 6;
const END = 4;
export function ReceiveAddress({
  address,
  label = "Receive address",
  footClassName,
}: ReceiveAddressProps) {
  const [status, copy] = useCopy(address);
  const text =
    status === COPY_STATUS.copied
      ? "Address copied"
      : status === COPY_STATUS.failed
        ? "Copy failed: select the address"
        : "Copy address";
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 rounded-md border border-field bg-surface px-3 pt-1 pb-3 phone:flex phone:flex-col phone:items-stretch phone:gap-2 phone:border-0 phone:bg-transparent phone:p-0 phone:text-center">
      <p className="text-xs text-muted phone:text-base">{label}</p>
      <IconButton label={text} title={text} onClick={copy} className="phone:hidden">
        {status === COPY_STATUS.copied ? (
          <Check aria-hidden className="size-[var(--fw-icon-sm)] text-success" />
        ) : (
          <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
        )}
      </IconButton>
      <div className="@container col-span-2 min-w-0">
        <p
          data-address
          className="font-mono text-[length:clamp(0.625rem,calc((100cqi_-_21px)/25.2),1rem)] leading-6 break-all text-muted select-all phone:hidden"
        >
          {/* Adjacent spans: the text, a selection and Copy stay exactly the address. */}
          <span className="font-medium text-ink">{address.slice(0, START)}</span>
          <span>{address.slice(START, address.length - END)}</span>
          <span className="font-medium text-ink">{address.slice(address.length - END)}</span>
        </p>
        <span className="hidden phone:block">
          <TruncatedAddress
            mono={false}
            address={address}
            className="min-h-11 px-2 text-xl font-medium text-ink tabular-nums"
          />
        </span>
      </div>
      <div
        data-phone-action={footClassName ? "" : undefined}
        className={cx("mt-3 hidden w-full phone:flex", footClassName)}
      >
        <Button size="lg" onClick={() => void copy()} className="w-full">
          {status === COPY_STATUS.copied ? (
            <Check aria-hidden className="size-[var(--fw-icon-sm)]" />
          ) : (
            <Copy aria-hidden className="size-[var(--fw-icon-sm)]" />
          )}
          {text}
        </Button>
      </div>
      <p role="status" className="sr-only">
        {status === COPY_STATUS.idle ? "" : text}
      </p>
    </div>
  );
}
