"use client";

import { Button, type ButtonStyleOptions, COPY_STATUS, useCopy } from "@forwend/ui-web";
import { Check, Copy, Share } from "lucide-react";
import { COPY_LINK_COPY as COPY } from "@/shared/constants/copy-value-copy";

const ICON = "size-[var(--fw-icon-sm)]";

export function CopyLink({ link, className }: { link: string; className?: string }) {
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
        {label}
      </Button>
      <span role="status" className="sr-only">
        {status === COPY_STATUS.idle ? "" : label}
      </span>
    </>
  );
}

export function ShareLink({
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
